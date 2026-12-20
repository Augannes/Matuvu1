# MATUVU

Application **locale** de gestion pour MATUVU : achat international pour le compte de clients en Haïti, logistique, entreposage, boutique et distribution. Version 1.0.0.

- **Site public** : services, tarifs avec simulateur, demande de devis, suivi de colis, boutique avec réservation, contact, FAQ et pages légales.
- **Espace client** : demandes, devis (accepter ou refuser), commandes, déclaration de paiement, colis, réservations, documents, réclamations et profil.
- **Back-office** : clients, demandes, devis avec calcul automatique, commandes, paiements, fonds clients séparés des recettes, dépenses, rapports PDF, Excel et CSV, colis, livraisons, réclamations, stock, caisse, réservations, documents, notifications, utilisateurs, rôles, paramètres, sauvegardes et journal d'audit.
- **Trois langues** : français, créole haïtien et anglais. Mode sombre dans l'administration.
- **Fonctionnement 100 % hors ligne**. Les données restent sur l'ordinateur (`%LOCALAPPDATA%\MATUVU`).

## Démarrer

Version exécutable : extraire `MATUVU-Windows-x64-v1.0.0.zip`, puis, dans l'invite de commandes :

```
cd /d "%USERPROFILE%\Documents\MATUVU"
MATUVU.exe
```

Depuis les sources, sous Windows, avec Python 3.13 et Node.js 22 installés :

```
INSTALL_DEV.bat
START_MATUVU.bat
```

Depuis les sources, sous Linux ou macOS :

```
python3 -m venv .venv && .venv/bin/pip install -r backend/requirements-dev.txt
(cd frontend && npm ci && npm run build)
.venv/bin/python launcher.py
```

Ouvrir ensuite `http://127.0.0.1:8080`. L'assistant de configuration crée le compte administrateur : il n'y a aucun mot de passe par défaut.

## Scripts

| Script | Rôle |
|---|---|
| `INSTALL_DEV.bat` | Environnement Python, dépendances, compilation de l'interface |
| `RUN_DEV.bat` | Développement : API sur le port 8080 et Vite sur le port 5173 |
| `RUN_TESTS.bat` | Traductions, pytest et Vitest (`RUN_TESTS.bat e2e` ajoute Playwright) |
| `BUILD_WINDOWS.bat` | Tests, PyInstaller, vérification, ZIP de distribution |
| `START_MATUVU.bat` / `BACKUP_MATUVU.bat` | Lancement et sauvegarde (inclus dans le paquet Windows) |

## Documentation

- [Guide d'installation](docs/GUIDE_INSTALLATION.md)
- [Guide d'utilisation](docs/GUIDE_UTILISATEUR.md) (version PDF : `docs/GUIDE_UTILISATEUR.pdf`)
- [Documentation technique](docs/DOCUMENTATION_TECHNIQUE.md)
- [Rapport de tests](docs/RAPPORT_DE_TESTS.md)
- [Limitations et coûts](docs/LIMITATIONS_ET_COUTS.md)
- Conventions pour les contributeurs : [AGENTS.md](AGENTS.md)

## Version de test en ligne (GitHub Pages)

Le répertoire [`github-pages/`](github-pages/README.md) construit une version de démonstration qui fonctionne entièrement dans le navigateur : le vrai backend tourne en WebAssembly (Pyodide), avec des données fictives stockées dans le navigateur du visiteur. Elle se publie par le workflow `pages.yml` (Actions › « GitHub Pages (version de test) » › Run workflow), après avoir activé GitHub Pages (Source : GitHub Actions). Sur un dépôt privé, GitHub Pages exige un forfait GitHub payant.

## État de la version 1.0.0

`MATUVU.exe` est compilé et testé sous Windows par le workflow GitHub Actions `build-windows.yml` : pytest, Vitest, `--check`, `--backup`, puis 15 tests navigateur contre l'exécutable. Le ZIP `MATUVU-Windows-x64-v1.0.0.zip` se télécharge dans l'onglet **Actions**, artefact `MATUVU-v1.0.0-windows`. Il reste à le tester sur un PC Windows sans outils de développement (voir le rapport de tests).
