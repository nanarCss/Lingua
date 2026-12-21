# Lingua

Lingua — apprendre en explorant.

## Architecture modulaire (Docker + Rust Axum + Front ES Modules)

- `frontend/` : application web légère en ES modules natifs + Three.js vendoring local (`frontend/vendor/three/` sans CDN externe, `frontend/assets/concept-art.png` extrait du HTML).
- `data/languages/` : packs linguistiques génériques au format JSON (`pt.json`, `es.json`, `en.json`, `ja.json`, `fr.json`, `it.json`).
- `backend/src/main.rs` : serveur Rust (`Axum`) avec :
  - **Accès contrôlé (Admin + Invitations + Approbation)** :
    - Au premier démarrage sans administrateur, un **code d’invitation ADMIN à usage unique** est généré et affiché dans les logs Docker (`docker compose logs lingua`).
    - L’administrateur dispose d’un onglet **Admin** pour générer/révoquer des **codes d’invitation à usage unique** (avec expiration) et **valider / désactiver / supprimer** les comptes en attente.
    - Sans code d’invitation, les inscriptions passent en statut `pending` (en attente de validation admin). Définir `LINGUA_PENDING_SIGNUPS=false` pour exiger strictement un code d’invitation.
  - **Sécurité** : Argon2id (`spawn_blocking`), temps constant anti-énumération, cookies `HttpOnly; SameSite=Lax`, rate-limiting IP + identifiant, protection CSRF, CSP stricte (`default-src 'self'`), Docker non-root (`appuser`) + `read_only: true`.

### Lancement sur NAS / Docker

```bash
git clone -b feat/rust-docker-modular https://github.com/nanarCss/Lingua.git
cd Lingua
docker compose up --build -d
docker compose logs lingua
```

1. Récupère le **code d’invitation ADMIN** affiché dans `docker compose logs lingua`.
2. Ouvre `http://192.168.1.149:2626` (ou ton domaine HTTPS via Nginx Proxy Manager), clique sur **Créer un compte** et entre ce code pour créer ton compte administrateur.
3. En production derrière Nginx Proxy Manager en HTTPS, active `LINGUA_COOKIE_SECURE=true` et `LINGUA_TRUST_PROXY=true`.
