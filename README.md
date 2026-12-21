# Lingua

Lingua — apprendre en explorant.

## Architecture modulaire (Docker + Rust Axum + Front ES Modules)

- `frontend/` : application web légère en ES modules natifs + Three.js vendoring local (`frontend/vendor/three/` sans CDN externe, `frontend/assets/concept-art.png` extrait du HTML).
- `data/languages/` : packs linguistiques génériques au format JSON (`pt.json`, `es.json`, `en.json`, `ja.json`, `fr.json`, `it.json`).
- `backend/src/main.rs` : serveur Rust (`Axum`) avec :
  - Authentification par identifiant / mot de passe : hachage **Argon2id** exécuté via `tokio::task::spawn_blocking`, vérification temps constant contre l’énumération, cookies de session `HttpOnly; SameSite=Lax`, rate-limiting IP + identifiant sur `/api/auth/login` et `/api/auth/register`.
  - Protection CSRF (`Origin` / `Sec-Fetch-Site`), limite de taille stricte (`4 Ko` auth, `128 Ko` progression), CSP stricte (`default-src 'self'`), isolation par utilisateur dans `/var/lib/lingua/store.json` (`chmod 600`).
  - Conteneur Docker durci : utilisateur non-root (`appuser`), système de fichiers racine en lecture seule (`read_only: true`), `cap_drop: [ALL]`, `no-new-privileges:true`, exposé sur `127.0.0.1:8080`.

### Lancement avec Docker

```bash
docker compose up --build
```

L'application écoute sur `http://127.0.0.1:8080`.
En production derrière un reverse proxy HTTPS (Caddy, Nginx, Traefik), définir :
- `LINGUA_COOKIE_SECURE=true`
- `LINGUA_TRUST_PROXY=true`
- `LINGUA_ALLOWED_ORIGIN=https://ton-domaine.exemple` (si nécessaire)
