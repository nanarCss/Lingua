# Lingua

Lingua — apprendre en explorant.

## Architecture modulaire (Docker + Rust Axum + Front ES Modules)

- `frontend/` : application web légère en ES modules natifs + Three.js (`frontend/assets/concept-art.png` extrait du HTML).
- `data/languages/` : packs linguistiques génériques au format JSON (`pt.json`, `es.json`, `en.json`, `ja.json`, `fr.json`, `it.json`).
- `backend/src/main.rs` : serveur Rust (`Axum`) servant les fichiers statiques, les packs de langues (`/api/languages/:code`) et la sauvegarde (`/api/progress`).

### Lancement avec Docker

```bash
docker compose up --build
```

L'application est ensuite accessible sur `http://localhost:8080`.
