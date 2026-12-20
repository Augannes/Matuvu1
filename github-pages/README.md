# MATUVU — version de test en ligne (GitHub Pages)

Ce répertoire construit une **version de démonstration de MATUVU qui fonctionne entièrement dans le navigateur**,
hébergeable sur GitHub Pages (hébergement de fichiers statiques, sans serveur).

Ce n'est **pas** une réécriture : le vrai backend MATUVU (FastAPI, SQLAlchemy, SQLite, ReportLab, openpyxl) tourne
dans le navigateur grâce à [Pyodide](https://pyodide.org) (Python compilé en WebAssembly). L'interface est la même
que celle de l'application Windows. Les règles métier, calculs, documents PDF et exports Excel sont donc identiques.

## Ce qu'il faut savoir avant de la partager

| Point | Détail |
|---|---|
| Données | **Fictives** (données de démonstration) et stockées **uniquement dans le navigateur du visiteur** (IndexedDB). Rien n'est envoyé à un serveur ; chaque visiteur a sa propre copie. |
| Comptes | Administration : `admin@demo.matuvu` — Client : `client@demo.matuvu` — Mot de passe : `demo-matuvu-2026`. Ces identifiants sont **publics** (affichés sur le site) et ne protègent que des données fictives locales. Ne jamais saisir de vraies données dans cette version. |
| Paiements | Simulés / enregistrés manuellement, comme dans l'application. Aucune transaction réelle n'est possible. |
| E-mail, WhatsApp, taux automatique | Non disponibles (pas de serveur). Les notifications restent dans l'historique. |
| Premier chargement | ≈ 25 Mo téléchargés (Python + paquets), puis mis en cache par le navigateur. Démarrage : ~10 s au premier affichage, plus rapide ensuite selon la machine. |
| Onglets | Un seul onglet actif à la fois : en ouvrir un second met le premier en pause (bouton « Reprendre ici »), pour éviter que deux copies de la base s'écrasent. |
| Réinitialisation | Bouton « Réinitialiser les données » dans l'encadré « Version de test » (efface la base du navigateur et recharge les données de démonstration). |
| Navigateurs | Testé automatiquement avec Chromium (Chrome/Edge). Firefox et Safari récents devraient fonctionner (Service Worker, WebAssembly, IndexedDB) mais **n'ont pas été testés**. La navigation privée de certains navigateurs bloque les Service Workers. |
| Référencement | Les pages portent `noindex` (pas d'indexation par les moteurs de recherche). |
| Version de bureau | Cette version ne remplace pas `MATUVU.exe` : pas de sauvegardes sur disque, données perdues si le visiteur vide son navigateur. |

## Publier sur GitHub Pages

> **Coût** : GitHub Pages est gratuit pour un dépôt **public**. Pour un dépôt **privé** (comme `Augannes/Matuvu1`
> aujourd'hui), GitHub Pages exige un forfait payant (GitHub Pro, Team ou Enterprise). Le site publié est de toute façon
> **visible publiquement** par toute personne qui a l'adresse, même si le dépôt est privé (sauf GitHub Enterprise Cloud
> avec contrôle d'accès).

1. Dans le dépôt : **Settings → Pages → Build and deployment → Source : « GitHub Actions »**.
2. **Actions → « GitHub Pages (version de test) » → Run workflow** (branche `main`).
   Le workflow construit le site, le teste dans Chromium puis le déploie.
3. L'adresse s'affiche dans le résumé du workflow, par exemple `https://augannes.github.io/Matuvu1/`.

À chaque `push` sur `main` qui touche l'interface, le backend ou ce répertoire, le workflow reconstruit et reteste le site
**sans le déployer** ; le déploiement se fait seulement par « Run workflow ».

## Construire et tester sur son poste

Prérequis : Python 3.13, Node.js 22, `npm ci` déjà fait dans `frontend/`, et la distribution Pyodide 0.29.0
(`pyodide-0.29.0.tar.bz2` des [releases Pyodide](https://github.com/pyodide/pyodide/releases/tag/0.29.0), extraite).

```bash
python github-pages/build.py --pyodide CHEMIN/pyodide --base /Matuvu1/
```

Le site est produit dans `github-pages/dist/` (ignoré par git). `--base` doit correspondre au chemin du site :
`/<nom-du-dépôt>/` pour GitHub Pages, `/` pour un domaine dédié.

Sites publiés : https://augannes.github.io/Matuvu1/ (ce dépôt, workflow `pages.yml`) et
https://augannes.github.io/matuvu2/ (dépôt public `Augannes/matuvu2`, qui ne contient que le site construit avec
`--base /matuvu2/` ; mise à jour décrite dans son README).

Test navigateur (sert `dist/` comme GitHub Pages, y compris le `404.html` pour les liens profonds ;
`--url https://augannes.github.io/Matuvu1/` teste le site publié à la place) :

```bash
cd tests/e2e && npm install && npx playwright install chromium
NODE_PATH="$PWD/node_modules" node ../../github-pages/tests/pages-e2e.js --base /Matuvu1/
```

Le test couvre : démarrage, lien profond, connexion administrateur et client, création d'un client, persistance après
rechargement, devis → commande → paiement → facture PDF, ouverture d'un fichier dans un nouvel onglet, passage de
relais entre onglets, réinitialisation, et l'absence de toute requête vers un autre site.

## Fonctionnement

```
Navigateur
├── index.html / 404.html ── interface MATUVU (React, la même que l'application)
│     └── web/loader.js ─── démarre le reste, affiche l'encadré « Version de test »
├── sw.js (Service Worker) ─ intercepte les appels /api/… de l'interface
│     └─(MessageChannel)→ page → web/worker.js (Web Worker)
│                                 └── Pyodide : web/bridge.py → backend MATUVU (FastAPI, appel ASGI direct)
│                                       └── SQLite dans /data, enregistré dans IndexedDB
```

- `src/bridge.py` : configure le backend (dossier de données `/data/matuvu`, journal SQLite compatible avec le système
  de fichiers du navigateur), crée l'environnement de démonstration au premier lancement, et transforme chaque requête
  en appel ASGI.
- `src/worker.js` : charge Pyodide, les paquets et le code MATUVU ; garde les cookies de session (comme le ferait le
  navigateur) ; toute modification est écrite dans IndexedDB **avant** que la réponse soit rendue.
- `src/sw.js` : relaie les requêtes `/api/…` vers l'onglet qui fait tourner le backend.
- `src/loader.js` : enregistre le Service Worker, démarre le worker, gère le verrou d'onglet et l'encadré.
- `build.py` : construit l'interface avec le bon chemin de base, copie uniquement les paquets Pyodide nécessaires,
  télécharge les paquets Python purs manquants (versions figées) et empaquette le backend. Aucun fichier n'est chargé
  depuis un CDN tiers : tout est servi par le site.

Versions figées : Pyodide 0.29.0 (Python 3.13, FastAPI 0.116, Pydantic 2.10, SQLAlchemy 2.0.39, Pillow 11.3) et
ReportLab 4.4.10 (la 5.x exige Pillow 13). La suite pytest du backend passe aussi avec ces versions.
