use argon2::{
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use axum::{
    extract::{ConnectInfo, DefaultBodyLimit, Path, Query, State},
    http::{header, HeaderMap, HeaderName, HeaderValue, Method, Request, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{delete, get, post},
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
    process::Stdio,
    sync::Arc,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tokio::{io::AsyncWriteExt, process::Command, sync::RwLock};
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
const MAX_ADMIN_BODY_BYTES: usize = 4 * 1024;
const MAX_PENDING_USERS: usize = 100;
const MAX_ACTIVE_INVITES: usize = 200;
const MAX_TTS_TEXT_CHARS: usize = 240;
const MAX_TTS_CACHE_ITEMS: usize = 512;
const EDGE_TTS_BIN: &str = "/opt/tts-venv/bin/edge-tts";
const EDGE_TTS_VOICE_JA: &str = "ja-JP-NanamiNeural";
const EDGE_TTS_TIMEOUT_SECS: u64 = 10;
const OPEN_JTALK_DIC: &str = "/var/lib/mecab/dic/open-jtalk/naist-jdic";
const OPEN_JTALK_VOICE: &str = "/usr/share/open-jtalk/tohoku-f01-neutral.htsvoice";

const ROLE_ADMIN: &str = "admin";
const ROLE_USER: &str = "user";
const STATUS_ACTIVE: &str = "active";
const STATUS_PENDING: &str = "pending";
const STATUS_DISABLED: &str = "disabled";

// 32 unambiguous characters (no I, O, 0, 1): 256 % 32 == 0, so no modulo bias.
const INVITE_ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

fn default_role() -> String {
    ROLE_USER.to_string()
}

fn default_status() -> String {
    STATUS_ACTIVE.to_string()
}

#[derive(Clone, Serialize, Deserialize)]
struct UserRecord {
    id: String,
    username: String,
    password_hash: String,
    created_at: u64,
    #[serde(default = "default_role")]
    role: String,
    #[serde(default = "default_status")]
    status: String,
}

#[derive(Clone, Serialize, Deserialize)]
struct SessionRecord {
    user_id: String,
    expires_at: u64,
}

#[derive(Clone, Serialize, Deserialize)]
struct InviteRecord {
    code: String,
    role: String,
    created_by: Option<String>, // None = bootstrap admin code
    created_at: u64,
    expires_at: Option<u64>,
    used_by: Option<String>,
    used_at: Option<u64>,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct PersistentStore {
    users: HashMap<String, UserRecord>,       // key: lowercase username
    sessions: HashMap<String, SessionRecord>, // key: session token
    progress: HashMap<String, Value>,         // key: user_id
    invites: HashMap<String, InviteRecord>,   // key: normalized invite code
}

struct AppState {
    manifest: Value,
    rewards: Value,
    packs: HashMap<String, Value>,
    store_file: PathBuf,
    cookie_secure: bool,
    trust_proxy: bool,
    pending_signups: bool,
    allowed_origin: Option<String>,
    dummy_hash: String,
    store: RwLock<PersistentStore>,
    login_failures_pair: RwLock<HashMap<String, Vec<u64>>>,
    login_failures_ip: RwLock<HashMap<String, Vec<u64>>>,
    register_attempts_ip: RwLock<HashMap<String, Vec<u64>>>,
    tts_cache: RwLock<HashMap<String, (&'static str, Vec<u8>)>>,
}

#[derive(Deserialize)]
struct TtsQuery {
    lang: String,
    text: String,
    #[serde(default)]
    slow: bool,
}

#[derive(Deserialize)]
struct LoginPayload {
    username: String,
    password: String,
}

#[derive(Deserialize)]
struct RegisterPayload {
    username: String,
    password: String,
    #[serde(default)]
    invite_code: Option<String>,
}

#[derive(Deserialize)]
struct ChangePasswordPayload {
    current_password: String,
    new_password: String,
}

#[derive(Deserialize)]
struct StatusPayload {
    status: String,
}

#[derive(Deserialize)]
struct RolePayload {
    role: String,
}

#[derive(Deserialize)]
struct InviteCreatePayload {
    #[serde(default)]
    expires_in_days: Option<u32>,
    #[serde(default)]
    role: Option<String>,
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

fn generate_invite_code() -> String {
    let mut buf = [0u8; 12];
    rand::thread_rng().fill_bytes(&mut buf);
    let raw: String = buf
        .iter()
        .map(|b| INVITE_ALPHABET[(*b as usize) % INVITE_ALPHABET.len()] as char)
        .collect();
    format!("{}-{}-{}", &raw[0..4], &raw[4..8], &raw[8..12])
}

fn normalize_invite(code: &str) -> String {
    code.chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_uppercase())
        .collect()
}

fn invite_is_usable(inv: &InviteRecord, now: u64) -> bool {
    inv.used_by.is_none() && inv.expires_at.map(|e| e > now).unwrap_or(true)
}

fn valid_username(name: &str) -> bool {
    let len = name.len();
    (3..=32).contains(&len)
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

fn api_error(status: StatusCode, msg: &str) -> Response {
    (status, Json(json!({ "error": msg }))).into_response()
}

fn unauthorized() -> Response {
    api_error(StatusCode::UNAUTHORIZED, "Authentification requise.")
}

fn user_json(u: &UserRecord) -> Value {
    json!({
        "id": u.id,
        "username": u.username,
        "role": u.role,
        "status": u.status,
    })
}

fn invite_json(inv: &InviteRecord, store: &PersistentStore, now: u64) -> Value {
    let used_by_username = inv
        .used_by
        .as_ref()
        .and_then(|uid| store.users.values().find(|u| &u.id == uid))
        .map(|u| u.username.clone());
    json!({
        "code": inv.code,
        "role": inv.role,
        "created_at": inv.created_at,
        "expires_at": inv.expires_at,
        "used": inv.used_by.is_some(),
        "used_by": used_by_username,
        "used_at": inv.used_at,
        "expired": inv.used_by.is_none() && inv.expires_at.map(|e| e <= now).unwrap_or(false),
    })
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

fn session_cookie_headers(st: &AppState, token: &str, max_age: u64) -> HeaderMap {
    let mut out = HeaderMap::new();
    out.insert(
        header::SET_COOKIE,
        HeaderValue::from_str(&build_session_cookie(token, max_age, st.cookie_secure)).unwrap(),
    );
    out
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

/// Returns the logged-in user only if the session is valid AND the account is active.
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
        .find(|u| u.id == sess.user_id && u.status == STATUS_ACTIVE)
        .cloned()
}

async fn require_admin(headers: &HeaderMap, st: &AppState) -> Result<UserRecord, Response> {
    match current_user(headers, st).await {
        Some(u) if u.role == ROLE_ADMIN => Ok(u),
        Some(_) => Err(api_error(
            StatusCode::FORBIDDEN,
            "Accès réservé aux administrateurs.",
        )),
        None => Err(unauthorized()),
    }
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
                return api_error(StatusCode::FORBIDDEN, "Requête cross-site refusée.");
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
                return api_error(StatusCode::FORBIDDEN, "Origine de requête non autorisée.");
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
    h.insert(HeaderNameExt::COOP, HeaderValue::from_static("same-origin"));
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
    Json(payload): Json<RegisterPayload>,
) -> Response {
    let ip = client_ip(&headers, addr, st.trust_proxy);
    let now = now_secs();
    {
        let mut regs = st.register_attempts_ip.write().await;
        if is_rate_limited(&mut regs, &ip, now, REGISTER_RATE_WINDOW_SECS, REGISTER_MAX_PER_IP) {
            return api_error(
                StatusCode::TOO_MANY_REQUESTS,
                "Trop de tentatives d’inscription depuis cette adresse. Réessaie plus tard.",
            );
        }
        record_rate_hit(&mut regs, &ip, now, REGISTER_RATE_WINDOW_SECS);
    }

    let username = payload.username.trim().to_string();
    if !valid_username(&username) {
        return api_error(
            StatusCode::BAD_REQUEST,
            "Nom d’utilisateur invalide (3–32 caractères alphanumériques, _ ou -).",
        );
    }
    if payload.password.len() < 8 || payload.password.len() > 128 {
        return api_error(
            StatusCode::BAD_REQUEST,
            "Le mot de passe doit contenir entre 8 et 128 caractères.",
        );
    }

    let invite_key = payload
        .invite_code
        .as_deref()
        .map(normalize_invite)
        .filter(|k| !k.is_empty());
    let key = username.to_lowercase();

    // Cheap pre-checks before running the expensive Argon2id hash.
    {
        let store = st.store.read().await;
        if store.users.contains_key(&key) {
            return api_error(StatusCode::CONFLICT, "Ce nom d’utilisateur est déjà pris.");
        }
        match &invite_key {
            Some(k) => {
                let usable = store
                    .invites
                    .get(k)
                    .map(|inv| invite_is_usable(inv, now))
                    .unwrap_or(false);
                if !usable {
                    return api_error(
                        StatusCode::BAD_REQUEST,
                        "Code d’invitation invalide, expiré ou déjà utilisé.",
                    );
                }
            }
            None => {
                if !st.pending_signups {
                    return api_error(
                        StatusCode::FORBIDDEN,
                        "Un code d’invitation est requis pour créer un compte.",
                    );
                }
                let pending = store
                    .users
                    .values()
                    .filter(|u| u.status == STATUS_PENDING)
                    .count();
                if pending >= MAX_PENDING_USERS {
                    return api_error(
                        StatusCode::SERVICE_UNAVAILABLE,
                        "Trop de demandes en attente. Réessaie plus tard.",
                    );
                }
            }
        }
    }

    let password_plain = payload.password;
    let password_hash =
        match tokio::task::spawn_blocking(move || hash_password_blocking(password_plain)).await {
            Ok(Ok(h)) => h,
            _ => {
                return api_error(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "Erreur interne lors du hachage.",
                )
            }
        };

    let mut user = UserRecord {
        id: random_hex(16),
        username: username.clone(),
        password_hash,
        created_at: now,
        role: ROLE_USER.to_string(),
        status: STATUS_PENDING.to_string(),
    };

    let mut store = st.store.write().await;
    if store.users.contains_key(&key) {
        return api_error(StatusCode::CONFLICT, "Ce nom d’utilisateur est déjà pris.");
    }
    if let Some(k) = &invite_key {
        let Some(inv) = store.invites.get_mut(k) else {
            return api_error(
                StatusCode::BAD_REQUEST,
                "Code d’invitation invalide, expiré ou déjà utilisé.",
            );
        };
        if !invite_is_usable(inv, now) {
            return api_error(
                StatusCode::BAD_REQUEST,
                "Code d’invitation invalide, expiré ou déjà utilisé.",
            );
        }
        inv.used_by = Some(user.id.clone());
        inv.used_at = Some(now);
        user.role = if inv.role == ROLE_ADMIN {
            ROLE_ADMIN.to_string()
        } else {
            ROLE_USER.to_string()
        };
        user.status = STATUS_ACTIVE.to_string();
    }
    store.users.insert(key, user.clone());

    if user.status == STATUS_ACTIVE {
        let token = random_hex(32);
        prune_sessions(&mut store, &user.id, now);
        store.sessions.insert(
            token.clone(),
            SessionRecord {
                user_id: user.id.clone(),
                expires_at: now + SESSION_TTL_SECS,
            },
        );
        if persist_store(&st, &store).await.is_err() {
            return api_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Sauvegarde utilisateur impossible.",
            );
        }
        drop(store);
        let out_headers = session_cookie_headers(&st, &token, SESSION_TTL_SECS);
        return (StatusCode::CREATED, out_headers, Json(user_json(&user))).into_response();
    }

    if persist_store(&st, &store).await.is_err() {
        return api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Sauvegarde utilisateur impossible.",
        );
    }
    (
        StatusCode::ACCEPTED,
        Json(json!({
            "status": STATUS_PENDING,
            "message": "Demande envoyée. Un administrateur doit valider ton compte avant ta première connexion.",
        })),
    )
        .into_response()
}

async fn login(
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    State(st): State<Arc<AppState>>,
    Json(payload): Json<LoginPayload>,
) -> Response {
    let key = payload.username.trim().to_lowercase();
    let ip = client_ip(&headers, addr, st.trust_proxy);
    let pair_key = format!("{ip}|{key}");
    let now = now_secs();

    {
        let mut ip_map = st.login_failures_ip.write().await;
        if is_rate_limited(&mut ip_map, &ip, now, LOGIN_RATE_WINDOW_SECS, LOGIN_MAX_FAILS_IP) {
            return api_error(
                StatusCode::TOO_MANY_REQUESTS,
                "Trop de tentatives. Réessaie dans quelques minutes.",
            );
        }
    }
    {
        let mut pair_map = st.login_failures_pair.write().await;
        if is_rate_limited(
            &mut pair_map,
            &pair_key,
            now,
            LOGIN_RATE_WINDOW_SECS,
            LOGIN_MAX_FAILS_IP_USER,
        ) {
            return api_error(
                StatusCode::TOO_MANY_REQUESTS,
                "Trop de tentatives. Réessaie dans quelques minutes.",
            );
        }
    }

    let maybe_user = {
        let store = st.store.read().await;
        store.users.get(&key).cloned()
    };

    // Always run Argon2id (against a dummy hash if the user is unknown) to avoid
    // revealing which usernames exist through response timing.
    let candidate_hash = maybe_user
        .as_ref()
        .map(|u| u.password_hash.clone())
        .unwrap_or_else(|| st.dummy_hash.clone());
    let password_plain = payload.password;
    let hash_matches = tokio::task::spawn_blocking(move || {
        verify_password_blocking(password_plain, candidate_hash)
    })
    .await
    .unwrap_or(false);

    let Some(user) = maybe_user.filter(|_| hash_matches) else {
        {
            let mut ip_map = st.login_failures_ip.write().await;
            record_rate_hit(&mut ip_map, &ip, now, LOGIN_RATE_WINDOW_SECS);
        }
        {
            let mut pair_map = st.login_failures_pair.write().await;
            record_rate_hit(&mut pair_map, &pair_key, now, LOGIN_RATE_WINDOW_SECS);
        }
        return api_error(
            StatusCode::UNAUTHORIZED,
            "Identifiant ou mot de passe incorrect.",
        );
    };

    {
        let mut pair_map = st.login_failures_pair.write().await;
        pair_map.remove(&pair_key);
    }

    // Account state is only revealed once the password has been verified.
    if user.status == STATUS_PENDING {
        return api_error(
            StatusCode::FORBIDDEN,
            "Ton compte est en attente de validation par un administrateur.",
        );
    }
    if user.status != STATUS_ACTIVE {
        return api_error(
            StatusCode::FORBIDDEN,
            "Ce compte a été désactivé par un administrateur.",
        );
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

    let out_headers = session_cookie_headers(&st, &token, SESSION_TTL_SECS);
    (StatusCode::OK, out_headers, Json(user_json(&user))).into_response()
}

async fn logout(headers: HeaderMap, State(st): State<Arc<AppState>>) -> Response {
    if let Some(token) = extract_cookie(&headers, SESSION_COOKIE) {
        let mut store = st.store.write().await;
        store.sessions.remove(&token);
        let _ = persist_store(&st, &store).await;
    }
    let out_headers = session_cookie_headers(&st, "", 0);
    (StatusCode::OK, out_headers, Json(json!({ "ok": true }))).into_response()
}

async fn auth_me(headers: HeaderMap, State(st): State<Arc<AppState>>) -> Response {
    match current_user(&headers, &st).await {
        Some(user) => (StatusCode::OK, Json(user_json(&user))).into_response(),
        None => unauthorized(),
    }
}

async fn change_password(
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    State(st): State<Arc<AppState>>,
    Json(payload): Json<ChangePasswordPayload>,
) -> Response {
    let Some(user) = current_user(&headers, &st).await else {
        return unauthorized();
    };
    if payload.new_password.len() < 8 || payload.new_password.len() > 128 {
        return api_error(
            StatusCode::BAD_REQUEST,
            "Le nouveau mot de passe doit contenir entre 8 et 128 caractères.",
        );
    }
    if payload.new_password == payload.current_password {
        return api_error(
            StatusCode::BAD_REQUEST,
            "Le nouveau mot de passe doit être différent de l’actuel.",
        );
    }

    let ip = client_ip(&headers, addr, st.trust_proxy);
    let user_key = user.username.to_lowercase();
    let pair_key = format!("{ip}|{user_key}");
    let now = now_secs();

    {
        let mut pair_map = st.login_failures_pair.write().await;
        if is_rate_limited(
            &mut pair_map,
            &pair_key,
            now,
            LOGIN_RATE_WINDOW_SECS,
            LOGIN_MAX_FAILS_IP_USER,
        ) {
            return api_error(
                StatusCode::TOO_MANY_REQUESTS,
                "Trop de tentatives. Réessaie dans quelques minutes.",
            );
        }
    }

    let current_plain = payload.current_password;
    let existing_hash = user.password_hash.clone();
    let valid = tokio::task::spawn_blocking(move || {
        verify_password_blocking(current_plain, existing_hash)
    })
    .await
    .unwrap_or(false);

    if !valid {
        let mut pair_map = st.login_failures_pair.write().await;
        record_rate_hit(&mut pair_map, &pair_key, now, LOGIN_RATE_WINDOW_SECS);
        return api_error(StatusCode::UNAUTHORIZED, "Mot de passe actuel incorrect.");
    }

    {
        let mut pair_map = st.login_failures_pair.write().await;
        pair_map.remove(&pair_key);
    }

    let new_plain = payload.new_password;
    let new_hash =
        match tokio::task::spawn_blocking(move || hash_password_blocking(new_plain)).await {
            Ok(Ok(h)) => h,
            _ => {
                return api_error(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "Erreur interne lors du hachage.",
                )
            }
        };

    let new_token = random_hex(32);
    {
        let mut store = st.store.write().await;
        let Some(rec) = store.users.get_mut(&user_key) else {
            return unauthorized();
        };
        rec.password_hash = new_hash;
        store.sessions.retain(|_, s| s.user_id != user.id);
        store.sessions.insert(
            new_token.clone(),
            SessionRecord {
                user_id: user.id.clone(),
                expires_at: now + SESSION_TTL_SECS,
            },
        );
        if persist_store(&st, &store).await.is_err() {
            return api_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Impossible d’enregistrer le nouveau mot de passe.",
            );
        }
    }

    let out_headers = session_cookie_headers(&st, &new_token, SESSION_TTL_SECS);
    (
        StatusCode::OK,
        out_headers,
        Json(json!({
            "ok": true,
            "message": "Mot de passe mis à jour. Les autres sessions ont été déconnectées."
        })),
    )
        .into_response()
}

// ---------------------------------------------------------------------------
// Admin endpoints
// ---------------------------------------------------------------------------

async fn admin_list_users(headers: HeaderMap, State(st): State<Arc<AppState>>) -> Response {
    if let Err(r) = require_admin(&headers, &st).await {
        return r;
    }
    let store = st.store.read().await;
    let mut users: Vec<&UserRecord> = store.users.values().collect();
    users.sort_by_key(|u| u.created_at);
    let list: Vec<Value> = users
        .iter()
        .map(|u| {
            json!({
                "id": u.id,
                "username": u.username,
                "role": u.role,
                "status": u.status,
                "created_at": u.created_at,
            })
        })
        .collect();
    Json(json!(list)).into_response()
}

async fn admin_set_user_status(
    headers: HeaderMap,
    Path(id): Path<String>,
    State(st): State<Arc<AppState>>,
    Json(payload): Json<StatusPayload>,
) -> Response {
    let admin = match require_admin(&headers, &st).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    if payload.status != STATUS_ACTIVE && payload.status != STATUS_DISABLED {
        return api_error(StatusCode::BAD_REQUEST, "Statut invalide.");
    }
    if admin.id == id {
        return api_error(
            StatusCode::BAD_REQUEST,
            "Tu ne peux pas modifier ton propre compte administrateur.",
        );
    }
    let mut store = st.store.write().await;
    let Some(user) = store.users.values_mut().find(|u| u.id == id) else {
        return api_error(StatusCode::NOT_FOUND, "Utilisateur introuvable.");
    };
    user.status = payload.status.clone();
    let out = user_json(user);
    if payload.status == STATUS_DISABLED {
        store.sessions.retain(|_, s| s.user_id != id);
    }
    if persist_store(&st, &store).await.is_err() {
        return api_error(StatusCode::INTERNAL_SERVER_ERROR, "Sauvegarde impossible.");
    }
    Json(out).into_response()
}

async fn admin_set_user_role(
    headers: HeaderMap,
    Path(id): Path<String>,
    State(st): State<Arc<AppState>>,
    Json(payload): Json<RolePayload>,
) -> Response {
    let admin = match require_admin(&headers, &st).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    if payload.role != ROLE_ADMIN && payload.role != ROLE_USER {
        return api_error(StatusCode::BAD_REQUEST, "Rôle invalide.");
    }
    if admin.id == id {
        return api_error(
            StatusCode::BAD_REQUEST,
            "Tu ne peux pas modifier ton propre rôle.",
        );
    }
    let mut store = st.store.write().await;
    let Some(user) = store.users.values_mut().find(|u| u.id == id) else {
        return api_error(StatusCode::NOT_FOUND, "Utilisateur introuvable.");
    };
    user.role = payload.role.clone();
    let out = user_json(user);
    if persist_store(&st, &store).await.is_err() {
        return api_error(StatusCode::INTERNAL_SERVER_ERROR, "Sauvegarde impossible.");
    }
    Json(out).into_response()
}

async fn admin_delete_user(
    headers: HeaderMap,
    Path(id): Path<String>,
    State(st): State<Arc<AppState>>,
) -> Response {
    let admin = match require_admin(&headers, &st).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    if admin.id == id {
        return api_error(
            StatusCode::BAD_REQUEST,
            "Tu ne peux pas supprimer ton propre compte administrateur.",
        );
    }
    let mut store = st.store.write().await;
    let Some(key) = store
        .users
        .iter()
        .find(|(_, u)| u.id == id)
        .map(|(k, _)| k.clone())
    else {
        return api_error(StatusCode::NOT_FOUND, "Utilisateur introuvable.");
    };
    store.users.remove(&key);
    store.sessions.retain(|_, s| s.user_id != id);
    store.progress.remove(&id);
    if persist_store(&st, &store).await.is_err() {
        return api_error(StatusCode::INTERNAL_SERVER_ERROR, "Sauvegarde impossible.");
    }
    Json(json!({ "deleted": true })).into_response()
}

async fn admin_list_invites(headers: HeaderMap, State(st): State<Arc<AppState>>) -> Response {
    if let Err(r) = require_admin(&headers, &st).await {
        return r;
    }
    let now = now_secs();
    let store = st.store.read().await;
    let mut invites: Vec<&InviteRecord> = store.invites.values().collect();
    invites.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    let list: Vec<Value> = invites
        .iter()
        .map(|inv| invite_json(inv, &store, now))
        .collect();
    Json(json!(list)).into_response()
}

async fn admin_create_invite(
    headers: HeaderMap,
    State(st): State<Arc<AppState>>,
    Json(payload): Json<InviteCreatePayload>,
) -> Response {
    let admin = match require_admin(&headers, &st).await {
        Ok(a) => a,
        Err(r) => return r,
    };
    let days = payload.expires_in_days.unwrap_or(7).clamp(1, 90) as u64;
    let role = match payload.role.as_deref() {
        None | Some("user") => ROLE_USER,
        Some("admin") => ROLE_ADMIN,
        Some(_) => return api_error(StatusCode::BAD_REQUEST, "Rôle invalide."),
    };
    let now = now_secs();
    let mut store = st.store.write().await;
    // Drop expired, unused codes so the list stays clean.
    store
        .invites
        .retain(|_, inv| inv.used_by.is_some() || inv.expires_at.map(|e| e > now).unwrap_or(true));
    let active = store
        .invites
        .values()
        .filter(|inv| invite_is_usable(inv, now))
        .count();
    if active >= MAX_ACTIVE_INVITES {
        return api_error(
            StatusCode::TOO_MANY_REQUESTS,
            "Trop d’invitations actives. Révoque-en avant d’en créer d’autres.",
        );
    }
    let code = generate_invite_code();
    let inv = InviteRecord {
        code: code.clone(),
        role: role.to_string(),
        created_by: Some(admin.id.clone()),
        created_at: now,
        expires_at: Some(now + days * 86_400),
        used_by: None,
        used_at: None,
    };
    store.invites.insert(normalize_invite(&code), inv.clone());
    if persist_store(&st, &store).await.is_err() {
        return api_error(StatusCode::INTERNAL_SERVER_ERROR, "Sauvegarde impossible.");
    }
    let out = invite_json(&inv, &store, now);
    (StatusCode::CREATED, Json(out)).into_response()
}

async fn admin_delete_invite(
    headers: HeaderMap,
    Path(code): Path<String>,
    State(st): State<Arc<AppState>>,
) -> Response {
    if let Err(r) = require_admin(&headers, &st).await {
        return r;
    }
    let key = normalize_invite(&code);
    let mut store = st.store.write().await;
    if store.invites.remove(&key).is_none() {
        return api_error(StatusCode::NOT_FOUND, "Code introuvable.");
    }
    if persist_store(&st, &store).await.is_err() {
        return api_error(StatusCode::INTERNAL_SERVER_ERROR, "Sauvegarde impossible.");
    }
    Json(json!({ "deleted": true })).into_response()
}

// ---------------------------------------------------------------------------
// Content & progress
// ---------------------------------------------------------------------------

async fn list_languages(State(st): State<Arc<AppState>>) -> Json<Value> {
    Json(st.manifest.clone())
}

async fn get_language(
    headers: HeaderMap,
    Path(code): Path<String>,
    State(st): State<Arc<AppState>>,
) -> Response {
    if current_user(&headers, &st).await.is_none() {
        return unauthorized();
    }
    match st.packs.get(&code) {
        Some(pack) => (StatusCode::OK, Json(pack.clone())).into_response(),
        None => api_error(StatusCode::NOT_FOUND, "Language pack not found"),
    }
}

async fn get_rewards(State(st): State<Arc<AppState>>) -> Json<Value> {
    Json(st.rewards.clone())
}

fn tts_audio_response(
    content_type: &'static str,
    cache_control: &'static str,
    engine: &'static str,
    bytes: Vec<u8>,
) -> Response {
    (
        [
            (header::CONTENT_TYPE, content_type),
            (header::CACHE_CONTROL, cache_control),
            (HeaderName::from_static("x-tts-engine"), engine),
        ],
        bytes,
    )
        .into_response()
}

async fn synthesize_with_edge_tts(text: &str, slow: bool) -> Option<Vec<u8>> {
    let rate_arg = if slow { "--rate=-25%" } else { "--rate=+0%" };
    let mut cmd = Command::new(EDGE_TTS_BIN);
    cmd.arg("--voice")
        .arg(EDGE_TTS_VOICE_JA)
        .arg(rate_arg)
        .arg("--no-progress")
        .arg("--file")
        .arg("-")
        .arg("--write-media")
        .arg("-")
        .env("HOME", "/tmp")
        .env("TMPDIR", "/tmp")
        .env("LANG", "C.UTF-8")
        .env("LC_ALL", "C.UTF-8")
        .env("PYTHONUTF8", "1")
        .env("PYTHONIOENCODING", "utf-8")
        .env("PYTHONDONTWRITEBYTECODE", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("edge-tts spawn failed: {e}");
            return None;
        }
    };
    if let Some(mut stdin) = child.stdin.take() {
        if stdin.write_all(text.as_bytes()).await.is_err() {
            return None;
        }
        let _ = stdin.shutdown().await;
    }

    let output = match tokio::time::timeout(
        Duration::from_secs(EDGE_TTS_TIMEOUT_SECS),
        child.wait_with_output(),
    )
    .await
    {
        Ok(Ok(o)) => o,
        Ok(Err(e)) => {
            eprintln!("edge-tts wait failed: {e}");
            return None;
        }
        Err(_) => {
            eprintln!("edge-tts timed out after {EDGE_TTS_TIMEOUT_SECS}s");
            return None;
        }
    };

    if output.status.success() && !output.stdout.is_empty() {
        Some(output.stdout)
    } else {
        let err = String::from_utf8_lossy(&output.stderr);
        eprintln!(
            "edge-tts failed (status={}): {}",
            output.status,
            err.trim()
        );
        None
    }
}

async fn synthesize_with_open_jtalk(text: &str, slow: bool) -> Option<Vec<u8>> {
    let rate = if slow { "0.70" } else { "0.95" };
    let out_path = PathBuf::from(format!("/tmp/lingua_tts_{}.wav", random_hex(12)));
    let mut cmd = Command::new("open_jtalk");
    cmd.arg("-x")
        .arg(OPEN_JTALK_DIC)
        .arg("-m")
        .arg(OPEN_JTALK_VOICE)
        .arg("-r")
        .arg(rate)
        .arg("-g")
        .arg("-4.0")
        .arg("-ow")
        .arg(&out_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .kill_on_drop(true);

    let mut child = cmd.spawn().ok()?;
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(text.as_bytes()).await;
        let _ = stdin.shutdown().await;
    }

    let output = match child.wait_with_output().await {
        Ok(o) => o,
        Err(_) => {
            let _ = tokio::fs::remove_file(&out_path).await;
            return None;
        }
    };

    let wav_res = tokio::fs::read(&out_path).await;
    let _ = tokio::fs::remove_file(&out_path).await;

    wav_res
        .ok()
        .filter(|b| output.status.success() && !b.is_empty())
}

async fn synthesize_tts(
    headers: HeaderMap,
    Query(q): Query<TtsQuery>,
    State(st): State<Arc<AppState>>,
) -> Response {
    if current_user(&headers, &st).await.is_none() {
        return unauthorized();
    }
    if !q.lang.eq_ignore_ascii_case("ja") && !q.lang.eq_ignore_ascii_case("ja-jp") {
        return api_error(StatusCode::BAD_REQUEST, "Langue TTS non prise en charge.");
    }
    let clean_text: String = q
        .text
        .chars()
        .filter(|c| !c.is_control())
        .collect::<String>()
        .trim()
        .to_string();
    if clean_text.is_empty() || clean_text.chars().count() > MAX_TTS_TEXT_CHARS {
        return api_error(StatusCode::BAD_REQUEST, "Texte TTS invalide ou trop long.");
    }

    let cache_key = format!("{}|{clean_text}", if q.slow { "slow" } else { "norm" });
    {
        let cache = st.tts_cache.read().await;
        if let Some((ct, bytes)) = cache.get(&cache_key) {
            return tts_audio_response(ct, "private, max-age=86400", "edge-tts", bytes.clone());
        }
    }

    if let Some(mp3_bytes) = synthesize_with_edge_tts(&clean_text, q.slow).await {
        {
            let mut cache = st.tts_cache.write().await;
            if cache.len() >= MAX_TTS_CACHE_ITEMS {
                cache.clear();
            }
            cache.insert(cache_key, ("audio/mpeg", mp3_bytes.clone()));
        }
        return tts_audio_response("audio/mpeg", "private, max-age=86400", "edge-tts", mp3_bytes);
    }

    if let Some(wav_bytes) = synthesize_with_open_jtalk(&clean_text, q.slow).await {
        return tts_audio_response("audio/wav", "no-store", "open-jtalk", wav_bytes);
    }

    api_error(
        StatusCode::SERVICE_UNAVAILABLE,
        "Synthèse vocale japonaise indisponible sur ce serveur.",
    )
}

async fn get_progress(headers: HeaderMap, State(st): State<Arc<AppState>>) -> Response {
    let Some(user) = current_user(&headers, &st).await else {
        return unauthorized();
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
) -> Response {
    let Some(user) = current_user(&headers, &st).await else {
        return unauthorized();
    };
    if !payload.is_object() {
        return api_error(StatusCode::BAD_REQUEST, "Format de progression invalide.");
    }
    let Ok(serialized) = serde_json::to_vec(&payload) else {
        return api_error(StatusCode::BAD_REQUEST, "Progression illisible.");
    };
    if serialized.len() > MAX_PROGRESS_BYTES {
        return api_error(StatusCode::PAYLOAD_TOO_LARGE, "Progression trop volumineuse.");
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

fn env_flag(name: &str, default: bool) -> bool {
    env::var(name)
        .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
        .unwrap_or(default)
}

#[tokio::main]
async fn main() {
    let data_dir = PathBuf::from(env::var("LINGUA_DATA_DIR").unwrap_or_else(|_| "data".into()));
    let frontend_dir =
        PathBuf::from(env::var("LINGUA_FRONTEND_DIR").unwrap_or_else(|_| "frontend".into()));
    let store_file = PathBuf::from(
        env::var("LINGUA_STATE_FILE").unwrap_or_else(|_| "/var/lib/lingua/store.json".into()),
    );
    let cookie_secure = env_flag("LINGUA_COOKIE_SECURE", false);
    let trust_proxy = env_flag("LINGUA_TRUST_PROXY", false);
    let pending_signups = env_flag("LINGUA_PENDING_SIGNUPS", true);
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
        serde_json::from_str(&raw).unwrap_or_else(|e| {
            panic!(
                "Store file {} is corrupted ({e}); refusing to start to avoid data loss.",
                store_file.display()
            )
        })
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
        pending_signups,
        allowed_origin,
        dummy_hash,
        store: RwLock::new(initial_store),
        login_failures_pair: RwLock::new(HashMap::new()),
        login_failures_ip: RwLock::new(HashMap::new()),
        register_attempts_ip: RwLock::new(HashMap::new()),
        tts_cache: RwLock::new(HashMap::new()),
    });

    // Bootstrap: while no active admin exists, keep a one-time admin invite code
    // available and print it to the container logs.
    {
        let mut store = state.store.write().await;
        let has_admin = store
            .users
            .values()
            .any(|u| u.role == ROLE_ADMIN && u.status == STATUS_ACTIVE);
        if !has_admin {
            let existing = store
                .invites
                .values()
                .find(|i| i.role == ROLE_ADMIN && i.created_by.is_none() && i.used_by.is_none())
                .map(|i| i.code.clone());
            let code = match existing {
                Some(c) => c,
                None => {
                    let c = generate_invite_code();
                    store.invites.insert(
                        normalize_invite(&c),
                        InviteRecord {
                            code: c.clone(),
                            role: ROLE_ADMIN.to_string(),
                            created_by: None,
                            created_at: now_secs(),
                            expires_at: None,
                            used_by: None,
                            used_at: None,
                        },
                    );
                    c
                }
            };
            if persist_store(&state, &store).await.is_err() {
                eprintln!("WARNING: could not persist bootstrap admin invite code.");
            }
            println!("============================================================");
            println!(" Lingua : aucun administrateur n'existe encore.");
            println!(" Code d'invitation ADMIN (usage unique) : {code}");
            println!(" Crée ton compte via « Créer un compte » avec ce code.");
            println!("============================================================");
        }
    }

    let index_file = frontend_dir.join("index.html");
    let static_service = ServeDir::new(&frontend_dir).not_found_service(ServeFile::new(index_file));

    let auth_routes = Router::new()
        .route("/api/auth/register", post(register))
        .route("/api/auth/login", post(login))
        .route("/api/auth/logout", post(logout))
        .route("/api/auth/me", get(auth_me))
        .route("/api/auth/change-password", post(change_password))
        .layer(DefaultBodyLimit::max(MAX_AUTH_BODY_BYTES));

    let admin_routes = Router::new()
        .route("/api/admin/users", get(admin_list_users))
        .route("/api/admin/users/:id", delete(admin_delete_user))
        .route("/api/admin/users/:id/status", post(admin_set_user_status))
        .route("/api/admin/users/:id/role", post(admin_set_user_role))
        .route(
            "/api/admin/invites",
            get(admin_list_invites).post(admin_create_invite),
        )
        .route("/api/admin/invites/:code", delete(admin_delete_invite))
        .layer(DefaultBodyLimit::max(MAX_ADMIN_BODY_BYTES));

    let progress_routes = Router::new()
        .route("/api/progress", get(get_progress).post(save_progress))
        .layer(DefaultBodyLimit::max(MAX_PROGRESS_BYTES));

    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/languages", get(list_languages))
        .route("/api/languages/:code", get(get_language))
        .route("/api/rewards", get(get_rewards))
        .route("/api/tts", get(synthesize_tts))
        .merge(auth_routes)
        .merge(admin_routes)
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
