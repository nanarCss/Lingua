use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    env,
    net::SocketAddr,
    path::PathBuf,
    sync::Arc,
};
use tokio::sync::RwLock;
use tower_http::{
    compression::CompressionLayer,
    services::{ServeDir, ServeFile},
};

struct AppState {
    manifest: Value,
    rewards: Value,
    packs: HashMap<String, Value>,
    state_file: PathBuf,
    progress: RwLock<Value>,
}

async fn health(State(st): State<Arc<AppState>>) -> Json<Value> {
    Json(json!({
        "status": "ok",
        "languages": st.packs.len(),
    }))
}

async fn list_languages(State(st): State<Arc<AppState>>) -> Json<Value> {
    Json(st.manifest.clone())
}

async fn get_language(
    Path(code): Path<String>,
    State(st): State<Arc<AppState>>,
) -> impl IntoResponse {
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

async fn get_progress(State(st): State<Arc<AppState>>) -> Json<Value> {
    let guard = st.progress.read().await;
    Json(guard.clone())
}

async fn save_progress(
    State(st): State<Arc<AppState>>,
    Json(payload): Json<Value>,
) -> impl IntoResponse {
    {
        let mut guard = st.progress.write().await;
        *guard = payload.clone();
    }
    if let Some(parent) = st.state_file.parent() {
        let _ = tokio::fs::create_dir_all(parent).await;
    }
    let tmp = st.state_file.with_extension("json.tmp");
    match serde_json::to_vec_pretty(&payload) {
        Ok(bytes) => {
            if tokio::fs::write(&tmp, bytes).await.is_ok()
                && tokio::fs::rename(&tmp, &st.state_file).await.is_ok()
            {
                (StatusCode::OK, Json(json!({ "saved": true }))).into_response()
            } else {
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(json!({ "saved": false })),
                )
                    .into_response()
            }
        }
        Err(_) => (StatusCode::BAD_REQUEST, Json(json!({ "saved": false }))).into_response(),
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
    let state_file = PathBuf::from(
        env::var("LINGUA_STATE_FILE").unwrap_or_else(|_| "/var/lib/lingua/progress.json".into()),
    );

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

    let initial_progress = if state_file.exists() {
        load_json(&state_file)
    } else {
        json!({})
    };

    let state = Arc::new(AppState {
        manifest,
        rewards,
        packs,
        state_file,
        progress: RwLock::new(initial_progress),
    });

    let index_file = frontend_dir.join("index.html");
    let static_service = ServeDir::new(&frontend_dir).not_found_service(ServeFile::new(index_file));

    let app = Router::new()
        .route("/api/health", get(health))
        .route("/api/languages", get(list_languages))
        .route("/api/languages/:code", get(get_language))
        .route("/api/rewards", get(get_rewards))
        .route("/api/progress", get(get_progress).post(save_progress))
        .nest_service("/data", ServeDir::new(&data_dir))
        .fallback_service(static_service)
        .layer(CompressionLayer::new())
        .with_state(state);

    let port: u16 = env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8080);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    println!("Lingua Rust server listening on http://{addr}");
    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    axum::serve(listener, app).await.unwrap();
}
