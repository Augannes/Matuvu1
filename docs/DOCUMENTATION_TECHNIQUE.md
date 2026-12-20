# MATUVU — Documentation technique

Ce document permet à un développeur de reprendre le projet. Version 1.0.0.

## 1. Vue d'ensemble

MATUVU est une application web **locale** : un seul processus Python (`MATUVU.exe`) sert à la fois l'API REST et l'interface compilée. Le serveur écoute sur `http://127.0.0.1:8080` et le navigateur de l'utilisateur sert de client.

```
Navigateur ──HTTP local──► Uvicorn / FastAPI ──► services métier ──► SQLAlchemy ──► SQLite (WAL)
                               │                     │
                               │                     ├─► ReportLab (PDF) / openpyxl (Excel) / csv
                               └─ fichiers statiques └─► fichiers : uploads/, documents/, backups/
                                  (frontend/dist)
```

Les technologies retenues sont libres et sans frais de licence :

- **Backend** : FastAPI, Uvicorn, SQLAlchemy 2, Alembic, Pydantic 2, argon2-cffi, ReportLab, openpyxl.
- **Frontend** : React 19, TypeScript, Vite, Tailwind CSS 4, des composants maison de style shadcn (`components/ui.tsx`), Lucide, i18next et Recharts.
- **Tests** : pytest, Vitest avec Testing Library, et Playwright.
- **Distribution** : PyInstaller en mode dossier (onedir).

## 2. Arborescence

```
MATUVU/
├── launcher.py              point d'entrée de MATUVU.exe (options, bannière, verrou, port, navigateur)
├── MATUVU.spec              définition PyInstaller
├── backend/
│   ├── app/
│   │   ├── config.py        chemins (bundle / données), réglages locaux, mode portable
│   │   ├── main.py          create_app() : middlewares sécurité, routes, SPA
│   │   ├── version.py       version unique
│   │   ├── database/        moteur, sessions, migrations automatiques
│   │   ├── models/          core.py (système), commerce.py (ventes/logistique), finance.py
│   │   ├── schemas/         entrées Pydantic (extra="forbid")
│   │   ├── repositories/    CRUD générique, pagination, tri, sérialisation
│   │   ├── security/        mots de passe, sessions, CSRF, permissions
│   │   ├── services/        règles métier (pricing, orders, logistics, stock, backups…)
│   │   └── api/             routes : public, auth, client_space, admin_*
│   ├── migrations/          Alembic (env.py, versions/0001_initial.py)
│   ├── requirements.txt     dépendances d'exécution (versions figées)
│   └── requirements-dev.txt + tests et compilation
├── frontend/
│   ├── src/                 main.tsx (routes), layouts/, pages/{public,client,admin}/, lib/, components/
│   └── tests/               tests Vitest
├── resources/               polices, icône, traductions fr/ht/en (partagées front + back)
├── tests/backend/           tests pytest (API, règles métier, lanceur)
├── tests/e2e/               tests Playwright de bout en bout (sources ou MATUVU.exe)
├── tools/                   check_translations.py, build_guide.py, package_release.py
├── packaging/               README.txt de distribution, version_info.txt (ressource Windows)
├── docs/                    guides, rapport de tests, résultats bruts
├── .github/workflows/       build-windows.yml (compilation + tests sur Windows propre)
└── *.bat                    INSTALL_DEV, RUN_DEV, RUN_TESTS, BUILD_WINDOWS, START_MATUVU, BACKUP_MATUVU
```

## 3. Données et emplacement

Les données sont toujours séparées de l'exécutable. **Rien n'est jamais écrit dans `_internal/`** (le dossier temporaire PyInstaller).

| Mode | Racine des données |
|---|---|
| Standard (Windows) | `%LOCALAPPDATA%\MATUVU` |
| `--portable` | `MATUVU_DATA\` à côté de `MATUVU.exe` |
| `--data-dir X` | `X` |
| `--demo` | `<racine>\demo` (base séparée) |
| Variable `MATUVU_HOME` | prioritaire (tests, développement) |

Sous-dossiers : `data/matuvu.db`, `backups/`, `uploads/`, `documents/`, `exports/`, `logs/matuvu.log`, `config/settings.json`.

`settings.json` ne contient que des réglages techniques locaux, comme le port. Les paramètres métier sont stockés dans la table `settings` et sont donc sauvegardés avec la base.

### Conventions de stockage

- Montants : **entiers en centimes** (HTG ou USD), jamais de flottants.
- Taux de change : HTG par unité × 10 000. Par exemple, `1 305 000` correspond à 130,50.
- Poids : livres × 100.
- Commission : points de base, par exemple `1 000` pour 10 %.
- Dates et heures : UTC naïf en base, sérialisées en ISO avec le suffixe `Z`. Le navigateur les affiche à l'heure locale.
- Numérotation : `PRÉFIXE-AAAA-NNNNN`, via la table `counters`, dans la même transaction que l'objet. Préfixes :
  - DEM (demandes), DEV (devis), CMD (commandes), PAY (paiements), COL (colis) ;
  - LIV (livraisons), REC (réclamations), RES (réservations) ;
  - VTE (ventes boutique) ;
  - FND (fonds), RCT (recettes) et DEP (dépenses).
  - Les documents PDF reprennent le numéro de l'objet : par exemple `FAC-CMD-2026-00001-…` pour une facture.
- Clients : code `CLI-00001`.
- Données de démonstration : colonne `is_demo` sur toutes les tables métier. La suppression filtre sur cette colonne.

### Tables (32)

- **Système** : `settings`, `counters`, `roles`, `users`, `user_sessions`, `audit_logs`, `uploads`, `documents`, `notifications`, `contact_messages`, `exchange_rates`.
- **Ventes et logistique** : `clients`, `suppliers`, `forwarders`, `requests`, `quotes`, `quote_lines`, `orders`, `parcels`, `tracking_events`, `deliveries`, `claims`, `claim_messages`.
- **Finances et boutique** : `payments`, `client_fund_entries`, `revenues`, `expenses`, `products`, `stock_movements`, `sales`, `sale_lines`, `reservations`.

Des contraintes `CHECK` protègent les montants et quantités (quantité ≥ 0, réservé ≤ stock…). Les clés étrangères sont actives (`PRAGMA foreign_keys=ON`).

## 4. Règles métier (plan d'affaires)

Toutes les règles de calcul sont dans `services/pricing.py`, en fonctions pures testées dans `tests/backend/test_pricing.py`.

- **Marchandise** : Σ quantité × prix unitaire, convertie en HTG au taux du devis, arrondie au demi supérieur.
- **Commission** : `round(base × bp / 10 000) + fixe`, où `base` = marchandise + frais de port vendeur + taxe vendeur.
  - Particulier : 10 %.
  - Entrepreneur : 7 % + 1 000 HTG.
  - Institution : 6 % + 1 500 HTG.
  - Ces valeurs sont paramétrables dans Paramètres › Tarifs.
- **Transport** : `ceil(poids total en lb) × 650 HTG`.
- **Autres frais** :
  - livraison à domicile : 500 HTG ;
  - manutention : paramétrable ;
  - douane : saisie, et comptée dans les fonds clients.
- **Remise** : elle réduit uniquement la part « services ». Elle est refusée si elle dépasse cette part.
- **Fonds clients et recettes** : séparation stricte. Fonds clients = marchandise + frais vendeur + douane. Services = commission + transport + manutention + livraison − remise.
- **Paiement** :
  - Il couvre **d'abord** les fonds clients, puis les recettes (`allocate_payment`).
  - La part « recettes » est ventilée au prorata entre commission, transport, manutention et livraison.
  - Un paiement supérieur au reste dû est refusé.
- **Achat** :
  - Il n'est possible que sur une commande **entièrement payée**.
  - Il crée un décaissement des fonds clients et ne peut pas dépasser le solde disponible.
- **Statuts** :
  - Commande : pending_payment → paid → purchased → shipped → in_transit → arrived → ready → delivered → closed (ou cancelled).
  - Colis : expected → at_forwarder → in_transit → customs → arrived → ready → delivered.
- **Délais** : devis valable 48 h, réservation 48 h (expiration automatique), réclamation avec réponse sous 72 h, entreposage gratuit 7 jours.
- **Paiements saisis par l'équipe** : ils sont confirmés immédiatement, car l'argent est réputé reçu et vérifié.
- **Paiements déclarés par un client** : ils sont « en attente » jusqu'à confirmation.
- **Paiements simulés** : ils ne sont possibles qu'en mode intégrations « démo ». Ils sont marqués `is_simulated` et `is_demo` et ne sont jamais présentés comme réels.

## 5. Sécurité

- **Mots de passe** : Argon2id (argon2-cffi), 8 caractères minimum, rehachage automatique si les paramètres évoluent. Aucun compte par défaut : l'administrateur est créé par l'assistant (`/api/setup`, utilisable une seule fois, code 409 ensuite).
- **Sessions** : jeton aléatoire stocké **haché** côté serveur, dans `user_sessions`, et cookie `matuvu_session` HttpOnly avec SameSite=Lax.
- **CSRF** :
  - Le cookie `matuvu_csrf` est lisible par le frontend, qui renvoie sa valeur dans l'en-tête `X-CSRF-Token`.
  - Cet en-tête est vérifié sur toute écriture authentifiée.
  - L'en-tête `Origin`, s'il est présent, doit correspondre à l'hôte.
- **Verrouillage** : 5 échecs entraînent un blocage de 15 minutes (code 423).
- **Permissions** :
  - Les permissions sont de la forme `module.read` / `module.write`, plus `reports.export`, `roles.write` et `backups.restore`.
  - Il y a 6 rôles système, modifiables dans Système › Permissions.
  - Les contrôles se font côté serveur (`require_perm`). Côté client, ils servent seulement à masquer les éléments.
- **Espace client** : toutes les requêtes sont filtrées sur le client du compte connecté ; une tentative d'accès à la commande d'un autre client renvoie 404.
- **Téléversements** :
  - Le type est contrôlé par le **contenu** (octets magiques) : PNG, JPEG, WebP, PDF.
  - Taille maximale : 10 Mo. Le fichier est renommé aléatoirement et stocké hors du dossier web.
- **En-têtes** : CSP stricte (`default-src 'self'`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, et `Cache-Control: no-store` sur l'API.
- **Journal d'audit** : `audit_logs`, avec la catégorie, l'action, l'utilisateur, l'IP et les détails. Il enregistre les connexions, les échecs de connexion, les modifications, les paiements, les exports, les sauvegardes et les restaurations.
- **Réseau** : écoute sur `127.0.0.1` uniquement. `--host` permet de changer l'interface, avec un avertissement affiché. Aucun droit administrateur n'est requis.

## 6. Intégrations externes

Le réglage se trouve dans Paramètres › Intégrations et propose trois modes :

- **local** (par défaut) : aucune connexion sortante. Le taux de change se saisit à la main et les notifications partent dans une boîte d'envoi manuelle.
- **démo** : paiements simulés autorisés, clairement marqués comme tels.
- **connecté** : seule la récupération du taux de change depuis une URL HTTPS configurée est implémentée (`services/external.py`, délai de 10 s, chemin JSON paramétrable).

**Aucune API de paiement (MonCash, NatCash, carte) ni WhatsApp Business n'est intégrée.** Aucune API n'a été inventée. Les notifications génèrent des liens `wa.me` et `mailto:` que l'opérateur ouvre lui-même.

## 7. API

Toutes les routes sont préfixées par `/api`. Le schéma OpenAPI est disponible sur `/api/openapi.json`. Les réponses d'erreur ont la forme `{"detail": "<code>", "params": {...}}`. Les codes sont traduits dans `resources/translations/*.json`, sous la clé `errors.<code>`.

- **Public** :
  - `GET health`, `meta`, `logo`, `products`, `products/{id}`, `files/{id}`, `tracking/{code}` ;
  - `POST setup`, `estimate`, `requests`, `uploads`, `reservations`, `contact`.
- **Authentification** : `POST auth/login`, `auth/logout`, `auth/register`, `auth/password` ; `GET auth/me`.
- **Client** (`/api/client`) :
  - `dashboard`, `requests`, `quotes` (avec `accept`, `reject` et `pdf`), `orders` (avec `invoice`), `payments`, `uploads`, `parcels`, `funds` ;
  - `reservations` (avec `cancel`), `documents`, `claims` (avec `messages`) et `profile`.
- **Administration** (`/api/admin`) :
  - CRUD génériques : `clients`, `suppliers`, `forwarders`, `expenses` et `revenues` (sans suppression pour les recettes) ;
  - ventes : `requests` et `quotes` (avec `preview`, `send`, `accept`, `reject`, `pdf`) ;
  - commandes : `orders` (avec `purchase`, `status`, `invoice`) ;
  - paiements et fonds : `payments` (avec `confirm`, `reject`, `receipt`) et `funds` (avec `balances`) ;
  - logistique : `parcels` (avec `status`, `receive`, `label`), `deliveries` (avec `complete`, `note`) et `claims` (avec `messages`, `status`) ;
  - boutique : `products` (avec `stock`), `stock-movements`, `sales` (avec `receipt`) et `reservations` (avec `status`) ;
  - divers : `messages`, `uploads`, `files`, `documents`, `notifications`, `users` et `roles` ;
  - paramètres : `settings/*` (company, pricing, integrations, backup, logo, rates, demo) ;
  - rapports et exports : `reports/financial` (avec `export?fmt=pdf|xlsx|csv`) et `exports/{entité}?fmt=xlsx|csv` ;
  - système : `backups` (avec `verify`, `download`, `import`, `restore`), `audit`, `dashboard` et `lookup/clients`.

Les listes sont paginées sous la forme `{"items": [...], "total", "page", "page_size"}` et acceptent les paramètres `q`, `sort=-champ`, `page` et `page_size` (500 au maximum).

## 8. Migrations, sauvegardes et restauration

- **Migrations** : Alembic, exécuté automatiquement au démarrage (`database/migrate.upgrade`). Si la base existe et n'est pas à jour, une **sauvegarde « pre-migration »** est créée d'abord. Pour ajouter une migration :

  ```
  .venv\Scripts\alembic -c backend\migrations\alembic.ini revision -m "description"
  ```

  Écrivez ensuite `upgrade()` et `downgrade()`. N'utilisez pas `--autogenerate` sans relire le résultat.
- **Sauvegardes** :
  - Ce sont des fichiers ZIP contenant `database/matuvu.db`, les dossiers `uploads/` et `documents/`, et `manifest.json` (version, révision du schéma, SHA-256 de chaque fichier).
  - La base est copiée avec l'API de sauvegarde SQLite, donc de façon cohérente même pendant l'utilisation.
  - Une sauvegarde automatique est faite chaque jour (vérification toutes les heures). La rétention (14 par défaut) s'applique aux sauvegardes automatiques (« auto », « pre-migration », « pre-restore ») ; les sauvegardes manuelles et importées ne sont jamais supprimées automatiquement.
- **Vérification** :
  - structure de l'archive ;
  - refus des chemins dangereux (`..`, chemins absolus) ;
  - sommes SHA-256 ;
  - `PRAGMA integrity_check`.
- **Restauration** :
  1. Saisie obligatoire de « RESTAURER ».
  2. Vérification de l'archive.
  3. Sauvegarde « pre-restore ».
  4. Mode maintenance (l'API répond 503).
  5. Remplacement atomique de la base et des fichiers.
  6. Migration éventuelle.

## 9. Lanceur (`launcher.py`)

- Les options sont décrites dans `--help` et dans le guide utilisateur.
- **Instance unique** : un verrou exclusif du système d'exploitation est posé sur `data/matuvu.lock` (`msvcrt` sous Windows, `fcntl` ailleurs). Il est libéré même en cas de plantage. Une seconde instance réutilise l'URL de `instance.json` et rouvre le navigateur.
- **Port** : 8080 par défaut, ou le premier port libre parmi les 20 suivants.
- **Arrêt** : Ctrl+C (SIGINT) arrête Uvicorn proprement, puis la sauvegarde automatique et le moteur de base de données, avant de libérer le verrou.

## 10. Développement

Prérequis : Python 3.12 ou 3.13 et Node.js 20 ou 22.

```
INSTALL_DEV.bat      venv + dépendances + build de l'interface
RUN_DEV.bat          API :8080 + Vite :5173 avec rechargement à chaud (données dans dev-data\)
RUN_TESTS.bat        traductions + pytest + Vitest   (RUN_TESTS.bat e2e : + Playwright)
BUILD_WINDOWS.bat    tests + build + PyInstaller + vérification + ZIP de distribution
```

Équivalents Linux et macOS :

```
python3 -m venv .venv && .venv/bin/pip install -r backend/requirements-dev.txt
(cd frontend && npm ci && npm run build)
.venv/bin/python launcher.py
.venv/bin/python -m pytest && (cd frontend && npx vitest run) && node tests/e2e/e2e.js
```

### Traductions

- Le texte affiché passe toujours par `t("clé")`.
- Ajoutez chaque clé dans **les trois** fichiers `resources/translations/{fr,ht,en}.json`.
- `tools/check_translations.py` vérifie l'identité des clés et des variables `{{x}}`, ainsi que la présence de toutes les clés utilisées dans le code. Ce contrôle est exécuté par pytest.

Les PDF sont générés en français uniquement (`LABELS_FR` dans `services/documents.py`).

## 11. Compilation Windows

La compilation de `MATUVU.exe` doit se faire **sous Windows**, car PyInstaller ne fait pas de compilation croisée. Deux voies sont possibles :

1. **Poste Windows** : `INSTALL_DEV.bat`, puis `BUILD_WINDOWS.bat`. Le résultat est dans `dist\MATUVU\` et `release\MATUVU-Windows-x64-v1.0.0.zip`.
2. **GitHub Actions** : `.github/workflows/build-windows.yml`, sur un runner `windows-latest` neuf à chaque exécution. Cette image contient Python et Node.js, mais `MATUVU.exe` n'utilise que le Python qu'il embarque. Le workflow :
   - installe les dépendances ;
   - lance pytest et Vitest ;
   - compile avec PyInstaller ;
   - teste `MATUVU.exe --version`, `--check` et `--backup` ;
   - lance les tests Playwright **contre `MATUVU.exe`** ;
   - publie les deux ZIP comme artefacts, et dans une Release GitHub pour un tag `v*`.

`tools/package_release.py` refuse de créer l'archive si la sortie contient une base de données, un journal, un `.env`, un dossier de données ou d'autres fichiers interdits. Il contrôle aussi la signature `MZ` de l'exécutable.

La signature numérique (Authenticode) n'est pas configurée : elle nécessite un certificat payant (voir `LIMITATIONS_ET_COUTS.md`).

## 12. Version de test GitHub Pages

`github-pages/` produit un site statique où le backend Python tourne dans le navigateur (Pyodide 0.29.0, WebAssembly), sans duplication de logique métier. Un Service Worker intercepte les appels `/api/…` et les relaie à un Web Worker qui appelle l'application FastAPI directement en ASGI ; la base SQLite vit dans IndexedDB. Détails, limites, construction et publication : [`github-pages/README.md`](../github-pages/README.md).

Conséquences pour le frontend : le chemin de base est configurable (`MATUVU_BASE` à la compilation, `/` par défaut) ; un lien que le navigateur ouvre lui-même (nouvel onglet) vers l'API doit passer par `apiHref()` (`frontend/src/lib/api.ts`).

## 13. Préparation de la version Internet

L'architecture permet une mise en ligne sans réécriture :

- **Frontend et backend séparés** : l'interface ne parle qu'à l'API JSON, et peut être servie par un CDN ou par Nginx.
- **API documentée** : OpenAPI, avec des codes d'erreur stables.
- **Couche d'accès aux données indépendante** : SQLAlchemy et Alembic, sans SQL propre à SQLite dans les services. Les pragmas SQLite sont isolés dans `database/session.py`, et `build_engine` gère déjà une URL non SQLite.
- **PostgreSQL** :
  1. Ajouter `psycopg[binary]`.
  2. Faire lire l'URL dans la configuration, par exemple `MATUVU_DATABASE_URL`, dans `Paths.db_url`.
  3. Exécuter `alembic upgrade head` sur la base vide.
  4. Migrer les données (script d'export et import par table, dans l'ordre des clés étrangères).
  5. Remplacer `services/backups.py`, qui copie un fichier SQLite, par `pg_dump` et `pg_restore`, ou par une sauvegarde gérée par l'hébergeur.
  6. Remplacer `integrity_check` par une requête simple.

  Les colonnes JSON fonctionnent telles quelles (type JSON générique), et la numérotation par la table `counters` est transactionnelle.
- **Configuration par environnement** : la variable `MATUVU_HOME` existe déjà. Prévoir aussi `MATUVU_DATABASE_URL`, `MATUVU_ALLOWED_ORIGINS` et l'activation du cookie `Secure` derrière HTTPS (dans `api/auth._set_cookies`).
- **Accès simultanés** : les sessions sont déjà en base et les numéros sont générés en transaction. Avec PostgreSQL, Uvicorn peut fonctionner avec plusieurs workers. Le verrou d'instance unique (`launcher.py`) est propre à la version locale.
- **Paiements** : le point d'entrée unique est `orders.record_payment` / `confirm_payment`. Un fournisseur de paiement pourra créer un paiement « pending » et le confirmer par webhook signé, sans modifier la répartition entre fonds clients et recettes.
- **WhatsApp Business** : les notifications passent déjà par la table `notifications` (boîte d'envoi). Il suffira d'ajouter un expéditeur qui consomme la file `pending`.
- **Sauvegarde distante** : un ZIP vérifiable est déjà produit. Il reste à ajouter une copie chiffrée vers un stockage objet.
- **Exposition** : ne **jamais** ouvrir le serveur local sur Internet. La version en ligne doit tourner sur un serveur dédié, derrière HTTPS et un reverse proxy.
