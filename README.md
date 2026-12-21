# Lingua

Lingua — apprendre en explorant.

## Architecture modulaire (Docker + Rust Axum + Front ES Modules)

- `frontend/` : application web légère en ES modules natifs + Three.js (`frontend/assets/concept-art.png` extrait du HTML).
- `data/languages/` : packs linguistiques génériques au format JSON (`pt.json`, `es.json`, `en.json`, `ja.json`, `fr.json`, `it.json`).
- `backend/src/main.rs` : serveur Rust (`Axum`) avec :
  - Authentification par identifiant / mot de passe (hachage **Argon2id**, cookies de session `HttpOnly; SameSite=Lax`, limitation des tentatives échouées).
  - Isolation de la progression par utilisateur (`/var/lib/lingua/store.json`).
  - API JSON (`/api/auth/*`, `/api/languages/:code`, `/api/progress`) et service des fichiers statiques `frontend/`.

### Lancement avec Docker

```bash
docker compose up --build
```

L'application est ensuite accessible sur `http://localhost:8080`.
(En production derrière un reverse proxy HTTPS, définir `LINGUA_COOKIE_SECURE=true`.)
