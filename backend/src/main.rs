use argon2::{
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use axum::{
    extract::{ConnectInfo, DefaultBodyLimit, Path, State},
    http::{header, HeaderMap, HeaderValue, Method, Request, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    env,
    net::SocketAddr,
    path::PathBuf,
    sync::Arc,
    time::{SystemTime, UNIX_EPOCH},
};
use tokio::sync::RwLock;
use tower_http::{
    compression::CompressionLayer,
    services::{ServeDir, ServeFile},
};

const SESSION_COOKIE: &str = "lingua_session";
const SESSION_TTL_SECS: u64 = 7 * 24 * 3600;
const MAX_SESSIONS_PER_USER: usize = 10;
const LOGIN_RATE_WINDOW_SECS: u64 = 300;
const LOGIN_MAX_FAILS_IP_USER: usize = 8;
const LOGIN_MAX_FAILS_IP: usize = 20;
const REGISTER_RATE_WINDOW_SECS: u64 = 600;
const REGISTER_MAX_PER_IP: usize = 5;
const MAX_RATE_BUCKETS: usize = 10_000;
const MAX_PROGRESS_BYTES: usize = 128 * 1024;
const MAX_AUTH_BODY_BYTES: usize = 4 * 1024;

#[derive(Clone, Serialize, Deserialize)]
struct UserRecord {
    id: String,
    username: String,
    password_hash: String,
    created_at: u64,
}

#[derive(Clone, Serialize, Deserialize)]
struct SessionRecord {
    user_id: String,
    expires_at: u64,
}

#[derive(Default, Serialize, Deserialize)]
struct PersistentStore {
    users: HashMap<String, UserRecord>,       // key: lowercase username
    sessions: HashMap<String, SessionRecord>, // key: session token
    progress: HashMap<String, Value>,         // key: user_id
}

struct AppState {
    manifest: Value,
    rewards: Value,
    packs: HashMap<String, Value>,
    store_file: PathBuf,
    cookie_secure: bool,
    trust_proxy: bool,
    allowed_origin: Option<String>,
    dummy_hash: String,
    store: RwLock<PersistentStore>,
    login_failures_pair: RwLock<HashMap<String, Vec<u64>>>,
    login_failures_ip: RwLock<HashMap<String, Vec<u64>>>,
    register_attempts_ip: RwLock<HashMap<String, Vec<u64>>>,
}

#[derive(Deserialize)]
struct AuthPayload {
    username: String,
    password: String,
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn random_hex(bytes_len: usize) -> String {
    let mut buf = vec![0u8; bytes_len];
    rand::thread_rng().fill_bytes(&mut buf);
    buf.iter().map(|b| format!("{b:02x}")).collect()
}

fn valid_username(name: &str) -> bool {
    let len = name.len();
    (3..=32).contains(&len)
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

fn client_ip(headers: &HeaderMap, addr: SocketAddr, trust_proxy: bool) -> String {
    if trust_proxy {
        if let Some(xff) = headers.get("x-forwarded-for").and_then(|v| v.to_str().ok()) {
            if let Some(first) = xff.split(',').next().map(str::trim).filter(|s| !s.is_empty()) {
                return first.to_string();
            }
        }
    }
    addr.ip().to_string()
}

fn is_rate_limited(
    map: &mut HashMap<String, Vec<u64>>,
    key: &str,
    now: u64,
    window: u64,
    max_hits: usize,
) -> bool {
    if map.len() > MAX_RATE_BUCKETS {
        map.retain(|_, list| {
            list.retain(|&ts| now.saturating_sub(ts) < window);
            !list.is_empty()
        });
    }
    let list = map.entry(key.to_string()).or_default();
    list.retain(|&ts| now.saturating_sub(ts) < window);
    list.len() >= max_hits
}

fn record_rate_hit(map: &mut HashMap<String, Vec<u64>>, key: &str, now: u64, window: u64) {
    if map.len() > MAX_RATE_BUCKETS {
        map.retain(|_, list| {
            list.retain(|&ts| now.saturating_sub(ts) < window);
            !list.is_empty()
        });
    }
    let list = map.entry(key.to_string()).or_default();
    list.retain(|&ts| now.saturating_sub(ts) < window);
    list.push(now);
}

fn extract_cookie(headers: &HeaderMap, cookie_name: &str) -> Option<String> {
    let raw = headers.get(header::COOKIE)?.to_str().ok()?;
    for part in raw.split(';') {
        let trimmed = part.trim();
        if let Some((k, v)) = trimmed.split_once('=') {
            if k.trim() == cookie_name && !v.trim().is_empty() {
                return Some(v.trim().to_string());
            }
        }
    }
    None
}

fn build_session_cookie(token: &str, max_age: u64, secure: bool) -> String {
    let sec = if secure { "; Secure" } else { "" };
    format!("{SESSION_COOKIE}={token}; HttpOnly; SameSite=Lax; Path=/; Max-Age={max_age}{sec}")
}

fn hash_password_blocking(password: String) -> Result<String, ()> {
    let mut salt_bytes = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut salt_bytes);
    let salt = SaltString::encode_b64(&salt_bytes).map_err(|_| ())?;
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|_| ())
}

fn verify_password_blocking(password: String, hash: String) -> bool {
    PasswordHash::new(&hash)
        .map(|parsed| {
            Argon2::default()
                .verify_password(password.as_bytes(), &parsed)
                .is_ok()
        })
        .unwrap_or(false)
}

fn prune_sessions(store: &mut PersistentStore, user_id: &str, now: u64) {
    store.sessions.retain(|_, s| s.expires_at > now);
    let mut user_tokens: Vec<(String, u64)> = store
        .sessions
        .iter()
        .filter(|(_, s)| s.user_id == user_id)
        .map(|(tok, s)| (tok.clone(), s.expires_at))
        .collect();
    if user_tokens.len() >= MAX_SESSIONS_PER_USER {
        user_tokens.sort_by_key(|(_, exp)| *exp);
        let to_remove = user_tokens.len() + 1 - MAX_SESSIONS_PER_USER;
        for (tok, _) in user_tokens.into_iter().take(to_remove) {
            store.sessions.remove(&tok);
        }
    }
}

async fn persist_store(st: &AppState, store: &PersistentStore) -> Result<(), ()> {
    if let Some(parent) = st.store_file.parent() {
        tokio::fs::create_dir_all(parent).await.map_err(|_| ())?;
    }
    let tmp = st.store_file.with_extension("json.tmp");
    let bytes = serde_json::to_vec(store).map_err(|_| ())?;
    tokio::fs::write(&tmp, bytes).await.map_err(|_| ())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = tokio::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600)).await;
    }
    tokio::fs::rename(&tmp, &st.store_file)
        .await
        .map_err(|_| ())?;
    Ok(())
}

async fn current_user(headers: &HeaderMap, st: &AppState) -> Option<UserRecord> {
    let token = extract_cookie(headers, SESSION_COOKIE)?;
    let now = now_secs();
    let store = st.store.read().await;
    let sess = store.sessions.get(&token)?;
    if sess.expires_at <= now {
        return None;
    }
    store
        .users
        .values()
        .find(|u| u.id == sess.user_id)
        .cloned()
}

async fn csrf_guard(
    State(st): State<Arc<AppState>>,
    req: Request<axum::body::Body>,
    next: Next,
) -> Response {
    if matches!(
        *req.method(),
        Method::POST | Method::PUT | Method::PATCH | Method::DELETE
    ) {
        let headers = req.headers();
        if let Some(sfs) = headers.get("sec-fetch-site").and_then(|v| v.to_str().ok()) {
            if sfs.eq_ignore_ascii_case("cross-site") {
                return (
                    StatusCode::FORBIDDEN,
                    Json(json!({ "error": "Requête cross-site refusée." })),
                )
                    .into_response();
            }
        }
        if let Some(origin) = headers.get(header::ORIGIN).and_then(|v| v.to_str().ok()) {
            let allowed = st.allowed_origin.as_deref() == Some(origin)
                || headers
                    .get(header::HOST)
                    .and_then(|h| h.to_str().ok())
                    .map(|host| {
                        let origin_host = origin
                            .strip_prefix("https://")
                            .or_else(|| origin.strip_prefix("http://"))
                            .unwrap_or("");
                        origin_host.eq_ignore_ascii_case(host)
                    })
                    .unwrap_or(false);
            if !allowed {
                return (
                    StatusCode::FORBIDDEN,
                    Json(json!({ "error": "Origine de requête non autorisée." })),
                )
                    .into_response();
            }
        }
    }
    next.run(req).await
}

async fn security_headers(req: Request<axum::body::Body>, next: Next) -> Response {
    let mut res = next.run(req).await;
    let h = res.headers_mut();
    h.insert(
        header::CONTENT_SECURITY_POLICY,
        HeaderValue::from_static(
            "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
        ),
    );
    h.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    h.insert(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
    h.insert(
        header::REFERRER_POLICY,
        HeaderValue::from_static("strict-origin-when-cross-origin"),
    );
    h.insert(
        HeaderNameExt::PERMISSIONS_POLICY,
        HeaderValue::from_static("camera=(), geolocation=(), microphone=(self)"),
    );
    h.insert(
        HeaderNameExt::COOP,
        HeaderValue::from_static("same-origin"),
    );
    res
}

struct HeaderNameExt;
impl HeaderNameExt {
    const PERMISSIONS_POLICY: header::HeaderName =
        header::HeaderName::from_static("permissions-policy");
    const COOP: header::HeaderName =
        header::HeaderName::from_static("cross-origin-opener-policy");
}

async fn health(State(st): State<Arc<AppState>>) -> Json<Value> {
    Json(json!({
        "status": "ok",
        "languages": st.packs.len(),
    }))
}

async fn register(
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    State(st): State<Arc<AppState>>,
    Json(payload): Json<AuthPayload>,
) -> impl IntoResponse {
    let ip = client_ip(&headers, addr, st.trust_proxy);
    let now = now_secs();
    {
        let mut regs = st.register_attempts_ip.write().await;
        if is_rate_limited(&mut regs, &ip, now, REGISTER_RATE_WINDOW_SECS, REGISTER_MAX_PER_IP) {
            return (
                StatusCode::TOO_MANY_REQUESTS,
                Json(json!({ "error": "Trop de créations de compte depuis cette adresse. Réessaie plus tard." })),
            )
                .into_response();
        }
        record_rate_hit(&mut regs, &ip, now, REGISTER_RATE_WINDOW_SECS);
    }

    let username = payload.username.trim().to_string();
    if !valid_username(&username) {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Nom d’utilisateur invalide (3–32 caractères alphanumériques, _ ou -)." })),
        )
            .into_response();
    }
    if payload.password.len() < 8 || payload.password.len() > 128 {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Le mot de passe doit contenir entre 8 et 128 caractères." })),
        )
            .into_response();
    }

    let key = username.to_lowercase();
    {
        let store = st.store.read().await;
        if store.users.contains_key(&key) {
            return (
                StatusCode::CONFLICT,
                Json(json!({ "error": "Ce nom d’utilisateur est déjà pris." })),
            )
                .into_response();
        }
    }

    let password_plain = payload.password;
    let password_hash = match tokio::task::spawn_blocking(move || hash_password_blocking(password_plain)).await {
        Ok(Ok(h)) => h,
        _ => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": "Erreur interne lors du hachage." })),
            )
                .into_response();
        }
    };

    let user = UserRecord {
        id: random_hex(16),
        username: username.clone(),
        password_hash,
        created_at: now,
    };
    let token = random_hex(32);

    {
        let mut store = st.store.write().await;
        if store.users.contains_key(&key) {
            return (
                StatusCode::CONFLICT,
                Json(json!({ "error": "Ce nom d’utilisateur est déjà pris." })),
            )
                .into_response();
        }
        prune_sessions(&mut store, &user.id, now);
        store.users.insert(key, user.clone());
        store.sessions.insert(
            token.clone(),
            SessionRecord {
                user_id: user.id.clone(),
                expires_at: now + SESSION_TTL_SECS,
            },
        );
        if persist_store(&st, &store).await.is_err() {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": "Sauvegarde utilisateur impossible." })),
            )
                .into_response();
        }
    }

    let mut out_headers = HeaderMap::new();
    out_headers.insert(
        header::SET_COOKIE,
        HeaderValue::from_str(&build_session_cookie(&token, SESSION_TTL_SECS, st.cookie_secure))
            .unwrap(),
    );
    (
        StatusCode::CREATED,
        out_headers,
        Json(json!({ "id": user.id, "username": user.username })),
    )
        .into_response()
}

async fn login(
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    State(st): State<Arc<AppState>>,
    Json(payload): Json<AuthPayload>,
) -> impl IntoResponse {
    let key = payload.username.trim().to_lowercase();
    let ip = client_ip(&headers, addr, st.trust_proxy);
    let pair_key = format!("{ip}|{key}");
    let now = now_secs();

    {
        let mut ip_map = st.login_failures_ip.write().await;
        if is_rate_limited(&mut ip_map, &ip, now, LOGIN_RATE_WINDOW_SECS, LOGIN_MAX_FAILS_IP) {
            return (
                StatusCode::TOO_MANY_REQUESTS,
                Json(json!({ "error": "Trop de tentatives. Réessaie dans quelques minutes." })),
            )
                .into_response();
        }
    }
    {
        let mut pair_map = st.login_failures_pair.write().await;
        if is_rate_limited(&mut pair_map, &pair_key, now, LOGIN_RATE_WINDOW_SECS, LOGIN_MAX_FAILS_IP_USER) {
            return (
                StatusCode::TOO_MANY_REQUESTS,
                Json(json!({ "error": "Trop de tentatives. Réessaie dans quelques minutes." })),
            )
                .into_response();
        }
    }

    let maybe_user = {
        let store = st.store.read().await;
        store.users.get(&key).cloned()
    };

    let candidate_hash = maybe_user
        .as_ref()
        .map(|u| u.password_hash.clone())
        .unwrap_or_else(|| st.dummy_hash.clone());
    let password_plain = payload.password;
    let hash_matches = tokio::task::spawn_blocking(move || verify_password_blocking(password_plain, candidate_hash))
        .await
        .unwrap_or(false);

    let valid = maybe_user.is_some() && hash_matches;
    if !valid {
        {
            let mut ip_map = st.login_failures_ip.write().await;
            record_rate_hit(&mut ip_map, &ip, now, LOGIN_RATE_WINDOW_SECS);
        }
        {
            let mut pair_map = st.login_failures_pair.write().await;
            record_rate_hit(&mut pair_map, &pair_key, now, LOGIN_RATE_WINDOW_SECS);
        }
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": "Identifiant ou mot de passe incorrect." })),
        )
            .into_response();
    }

    let user = maybe_user.unwrap();
    {
        let mut pair_map = st.login_failures_pair.write().await;
        pair_map.remove(&pair_key);
    }

    let token = random_hex(32);
    {
        let mut store = st.store.write().await;
        prune_sessions(&mut store, &user.id, now);
        store.sessions.insert(
            token.clone(),
            SessionRecord {
                user_id: user.id.clone(),
                expires_at: now + SESSION_TTL_SECS,
            },
        );
        let _ = persist_store(&st, &store).await;
    }

    let mut out_headers = HeaderMap::new();
    out_headers.insert(
        header::SET_COOKIE,
        HeaderValue::from_str(&build_session_cookie(&token, SESSION_TTL_SECS, st.cookie_secure))
            .unwrap(),
    );
    (
        StatusCode::OK,
        out_headers,
        Json(json!({ "id": user.id, "username": user.username })),
    )
        .into_response()
}

async fn logout(headers: HeaderMap, State(st): State<Arc<AppState>>) -> impl IntoResponse {
    if let Some(token) = extract_cookie(&headers, SESSION_COOKIE) {
        let mut store = st.store.write().await;
        store.sessions.remove(&token);
        let _ = persist_store(&st, &store).await;
    }
    let mut out_headers = HeaderMap::new();
    out_headers.insert(
        header::SET_COOKIE,
        HeaderValue::from_str(&build_session_cookie("", 0, st.cookie_secure)).unwrap(),
    );
    (StatusCode::OK, out_headers, Json(json!({ "ok": true })))
}

async fn auth_me(headers: HeaderMap, State(st): State<Arc<AppState>>) -> impl IntoResponse {
    match current_user(&headers, &st).await {
        Some(user) => (
            StatusCode::OK,
            Json(json!({ "id": user.id, "username": user.username })),
        )
            .into_response(),
        None => (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": "Authentification requise." })),
        )
            .into_response(),
    }
}

async fn list_languages(State(st): State<Arc<AppState>>) -> Json<Value> {
    Json(st.manifest.clone())
}

async fn get_language(
    headers: HeaderMap,
    Path(code): Path<String>,
    State(st): State<Arc<AppState>>,
) -> impl IntoResponse {
    if current_user(&headers, &st).await.is_none() {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": "Authentification requise." })),
        )
            .into_response();
    }
    match st.packs.get(&code) {
        Some(pack) => (StatusCode::OK, Json(pack.clone())).into_response(),
        None => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Language pack not found" })),
        )
            .into_response(),
    }
}

async fn get_rewards(State(st): State<Arc<AppState>>) -> Json<Value> {
    Json(st.rewards.clone())
}

async fn get_progress(headers: HeaderMap, State(st): State<Arc<AppState>>) -> impl IntoResponse {
    let Some(user) = current_user(&headers, &st).await else {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": "Authentification requise." })),
        )
            .into_response();
    };
    let store = st.store.read().await;
    let data = store
        .progress
        .get(&user.id)
        .cloned()
        .unwrap_or_else(|| json!(null));
    (StatusCode::OK, Json(data)).into_response()
}

async fn save_progress(
    headers: HeaderMap,
    State(st): State<Arc<AppState>>,
    Json(payload): Json<Value>,
) -> impl IntoResponse {
    let Some(user) = current_user(&headers, &st).await else {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": "Authentification requise." })),
        )
            .into_response();
    };
    if !payload.is_object() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Format de progression invalide." })),
        )
            .into_response();
    }
    let Ok(serialized) = serde_json::to_vec(&payload) else {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Progression illisible." })),
        )
            .into_response();
    };
    if serialized.len() > MAX_PROGRESS_BYTES {
        return (
            StatusCode::PAYLOAD_TOO_LARGE,
            Json(json!({ "error": "Progression trop volumineuse." })),
        )
            .into_response();
    }

    let mut store = st.store.write().await;
    store.progress.insert(user.id, payload);
    match persist_store(&st, &store).await {
        Ok(()) => (StatusCode::OK, Json(json!({ "saved": true }))).into_response(),
        Err(_) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "saved": false })),
        )
            .into_response(),
    }
}

fn load_json(path: &PathBuf) -> Value {
    let raw = std::fs::read_to_string(path)
        .unwrap_or_else(|e| panic!("Failed to read {}: {}", path.display(), e));
    serde_json::from_str(&raw)
        .unwrap_or_else(|e| panic!("Invalid JSON in {}: {}", path.display(), e))
}

#[tokio::main]
async fn main() {
    let data_dir = PathBuf::from(env::var("LINGUA_DATA_DIR").unwrap_or_else(|_| "data".into()));
    let frontend_dir =
        PathBuf::from(env::var("LINGUA_FRONTEND_DIR").unwrap_or_else(|_| "frontend".into()));
    let store_file = PathBuf::from(
        env::var("LINGUA_STATE_FILE").unwrap_or_else(|_| "/var/lib/lingua/store.json".into()),
    );
    let cookie_secure = env::var("LINGUA_COOKIE_SECURE")
        .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
        .unwrap_or(false);
    let trust_proxy = env::var("LINGUA_TRUST_PROXY")
        .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
        .unwrap_or(false);
    let allowed_origin = env::var("LINGUA_ALLOWED_ORIGIN")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let manifest = load_json(&data_dir.join("languages").join("index.json"));
    let rewards = load_json(&data_dir.join("rewards.json"));

    let mut packs = HashMap::new();
    if let Some(items) = manifest.as_array() {
        for item in items {
            if let Some(code) = item.get("code").and_then(|v| v.as_str()) {
                let pack_path = data_dir.join("languages").join(format!("{code}.json"));
                if pack_path.exists() {
                    packs.insert(code.to_string(), load_json(&pack_path));
                }
            }
        }
    }

    let initial_store: PersistentStore = if store_file.exists() {
        let raw = std::fs::read_to_string(&store_file).unwrap_or_default();
        serde_json::from_str(&raw).unwrap_or_default()
    } else {
        PersistentStore::default()
    };

    let dummy_hash = hash_password_blocking(random_hex(32))
        .expect("Failed to generate startup dummy Argon2id hash");

    let state = Arc::new(AppState {
        manifest,
        rewards,
        packs,
        store_file,
        cookie_secure,
        trust_proxy,
        allowed_origin,
        dummy_hash,
        store: RwLock::new(initial_store),
        login_failures_pair: RwLock::new(HashMap::new()),
        login_failures_ip: RwLock::new(HashMap::new()),
        register_attempts_ip: RwLock::new(HashMap::new()),
    });

    let index_file = frontend_dir.join("index.html");
    let static_service = ServeDir::new(&frontend_dir).not_found_service(ServeFile::new(index_file));

    let auth_routes = Router::new()
        .route("/api/auth/register", post(register))
        .route("/api/auth/login", post(login))
        .route("/api/auth/logout", post(logout))
        .route("/api/auth/me", get(auth_me))
        .layer(DefaultBodyLimit::max(MAX_AUTH_BODY_BYTES));

    let progress_routes = Router::new()
        .route("/api/progress", get(get_progress).post(save_progress))
        .layer(DefaultBodyLimit::max(MAX_PROGRESS_BYTES));

    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/languages", get(list_languages))
        .route("/api/languages/:code", get(get_language))
        .route("/api/rewards", get(get_rewards))
        .merge(auth_routes)
        .merge(progress_routes)
        .fallback_service(static_service)
        .layer(middleware::from_fn_with_state(state.clone(), csrf_guard))
        .layer(middleware::from_fn(security_headers))
        .layer(CompressionLayer::new())
        .with_state(state);

    let port: u16 = env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8080);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    println!("Lingua Rust server listening on http://{addr}");
    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await
    .unwrap();
}
