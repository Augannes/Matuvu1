# MATUVU 1.0.0 — Rapport de tests

Les tests ont été exécutés le 19/12/2026 dans un conteneur Linux (Ubuntu 24.04) avec Python 3.13, Node.js 22 et Chromium (Playwright). Les sorties brutes sont dans `docs/test-results/`.

## Synthèse

| Suite | Résultat |
|---|---|
| Backend — pytest (`tests/backend`) | **55 réussis**, 0 échec |
| Frontend — Vitest (`frontend/tests`) | **17 réussis**, 0 échec |
| Bout en bout — Playwright, sur les sources (`tests/e2e`) | **15 réussis**, 0 échec |
| Bout en bout — Playwright, sur l'exécutable PyInstaller **Linux** | **15 réussis**, 0 échec |
| Cohérence des traductions FR / HT / EN | OK |
| Compilation de `MATUVU.exe` (Windows, GitHub Actions `windows-latest`) | **Réussie** — [exécution du 20/12/2026](https://github.com/Augannes/Matuvu1/actions/runs/50574605916) |
| Backend (pytest) sous Windows | **54 réussis**, 1 ignoré (test Ctrl+C propre à Linux/macOS) |
| Bout en bout — Playwright, **contre `MATUVU.exe`** sous Windows | **15 réussis**, 0 échec |
| Test sur Windows **sans Python ni Node.js** | **Non exécuté** (voir « Tests non exécutés ») |
| Version de test GitHub Pages — Playwright, Chromium (`github-pages/tests/pages-e2e.js`, 20/12/2026) | **11 réussis**, 0 échec |
| Même test **contre le site publié** https://augannes.github.io/Matuvu1/ (20/12/2026) | **11 réussis**, 0 échec |

## Tests fonctionnels demandés

| Fonction | Résultat | Couverture |
|---|---|---|
| Création d'un compte | Réussi | e2e « client registers… », pytest `test_client_cannot_reach_admin…` |
| Connexion | Réussi | pytest `test_lockout…`, `test_data_persists_after_restart`, e2e |
| Création d'un client | Réussi | e2e « admin creates a client », pytest `conftest.new_client` |
| Soumission d'une demande | Réussi | e2e « public quote request… », pytest `test_public_forms_store_data` |
| Calcul automatique d'un devis | Réussi | pytest `test_pricing.py` (17 cas), e2e (8 477,50 HTG) |
| Validation du devis | Réussi | pytest `test_full_order_flow`, `test_reject_and_delete_quote`, e2e |
| Enregistrement d'un paiement | Réussi | pytest (paiement partiel, dépassement refusé, répartition fonds/recettes), e2e |
| Création d'une commande | Réussi | pytest `make_order`, e2e |
| Mise à jour du suivi | Réussi | pytest (statuts commande et colis, suivi public sans donnée personnelle) |
| Réception d'un colis | Réussi | pytest `test_full_order_flow` (poids réel, état, étagère, étiquette) |
| Réservation d'un produit | Réussi | pytest `test_public_reservation…`, `test_cancelled_reservation…` ; navigateur (RES-2026-00002) |
| Gestion du stock | Réussi | pytest `test_stock_movements_and_limits`, `test_sale_decrements_stock…` |
| Enregistrement d'une recette | Réussi | pytest `test_expenses_revenues_report_and_exports`, recettes automatiques |
| Enregistrement d'une dépense | Réussi | idem |
| Gestion des fonds clients | Réussi | pytest (soldes, achat refusé si fonds insuffisants, mouvement manuel) |
| Génération d'une facture | Réussi | pytest (PDF valide), e2e (facture téléchargée), contrôle visuel |
| Export Excel | Réussi | pytest (rapport + 6 entités, fichier relu par openpyxl) |
| Export CSV | Réussi | pytest (relu et vérifié) |
| Sauvegarde | Réussi | pytest (API + `--backup`), exécutable PyInstaller Linux |
| Restauration | Réussi | pytest `test_backup_verify_restore_cycle` (confirmation obligatoire, sauvegarde pre-restore, données restaurées) |
| Gestion des permissions | Réussi | pytest `test_role_permissions_enforced`, `test_csrf…`, `test_foreign_origin…`, isolation des clients |

Tests supplémentaires :

- archives de sauvegarde falsifiées ou dangereuses refusées ;
- type des fichiers téléversés contrôlé par leur contenu ;
- mots de passe stockés en Argon2id ;
- assistant de configuration utilisable une seule fois ;
- blocage après 5 échecs ;
- données de démonstration supprimées sans toucher aux vraies données ;
- paiement simulé refusé hors du mode démo ;
- notifications mises en file d'attente sans envoi automatique ;
- journal d'audit.

## Tests de persistance

| Cas | Résultat |
|---|---|
| Actualisation du navigateur | Réussi (e2e « data and session survive a browser reload ») |
| Fermeture du navigateur | Réussi : les données sont côté serveur et une nouvelle session de navigateur les retrouve (e2e, contexte séparé). |
| Arrêt du serveur | Réussi (pytest `test_data_persists_after_restart` ; arrêt par Ctrl+C dans `test_server_runs_locally…`) |
| Redémarrage de l'exécutable | Réussi avec l'exécutable PyInstaller **Linux** (`--check` puis `--backup` sur la même base). Non testé avec `MATUVU.exe`. |
| Mise à jour de l'application | Partiel : migrations automatiques idempotentes, avec sauvegarde « pre-migration ». Aucune version 1.1 n'existe pour tester une vraie mise à jour. |

## Tests hors connexion

Résultat : **réussi (simulé)**. Pendant tout le parcours e2e (administration, site public, espace client), le navigateur n'a envoyé **aucune requête** vers un hôte autre que `127.0.0.1` (test « works offline »). Les polices et ressources sont incluses, et le mode « local » n'appelle aucun service.

Le conteneur n'a pas été physiquement coupé d'Internet.

## Tests de compilation

| Vérification | Exécutable PyInstaller Linux | MATUVU.exe (Windows, GitHub Actions) |
|---|---|---|
| Compilation avec `MATUVU.spec` | Réussi (94 Mo, mode dossier) | Réussi (ZIP de 37 Mo) |
| Démarrage | Réussi | Réussi (`--version`, `--check`, serveur) |
| Ouverture automatique du navigateur | Non testé (environnement sans écran, `--no-browser`) | Non testé (runner sans écran) |
| Disponibilité du serveur local | Réussi | Réussi (e2e) |
| Chargement des ressources (interface, polices, traductions) | Réussi (`--check` + e2e) | Réussi (`--check` + e2e) |
| Accès à la base de données, migrations | Réussi | Réussi (base créée dans un dossier de données de test, migration appliquée) |
| Génération des documents (PDF) | Réussi (facture téléchargée en e2e) | Réussi (facture téléchargée en e2e) |
| Aucune donnée écrite dans le bundle | Réussi (aucun `.db` dans `_internal`) | Réussi (vérifié par le workflow et par `package_release.py`) |
| Arrêt propre (Ctrl+C) | Réussi (sources) | Non testé sous Windows (signal non automatisable sur le runner) |

La compilation Linux a révélé un module ReportLab chargé dynamiquement (`reportlab.graphics.barcode`) et absent du bundle. Il a été ajouté à `MATUVU.spec`.

## Tests graphiques

Ils ont été vérifiés par captures d'écran, inspectées manuellement :

- tableau de bord ;
- fiche commande ;
- devis ;
- facture PDF ;
- accueil ;
- contact ;
- espace client ;
- suivi de colis ;
- boutique.

| Vérification | Résultat |
|---|---|
| Navigation sur ordinateur (1366 × 900) | Réussi : 31 pages d'administration et toutes les pages publiques et client parcourues, sans erreur console ni HTTP |
| Navigation sur mobile (390 × 844) | Réussi : aucun débordement horizontal (e2e) |
| Trois langues | Réussi : aucune clé non traduite en FR, EN ou HT (e2e + contrôle des fichiers) |
| Mode sombre de l'administration | Réussi (capture) ; le site public reste clair |
| Formulaires | Réussi : libellés associés aux champs, saisie invalide signalée |
| Tableaux, états de chargement, messages d'erreur | Réussi, sur contrôle visuel |

## Tests non exécutés

1. **Test sur un Windows sans Python ni Node.js.** `MATUVU.exe` a été compilé et testé sur une machine virtuelle Windows neuve (GitHub Actions `windows-latest`), mais cette image contient Python et Node.js préinstallés. L'exécutable embarque son propre Python et n'utilise pas celui de la machine. Il reste à vérifier sur un vrai PC Windows qui ne contient aucun outil de développement : extraire le ZIP, lancer `MATUVU.exe`, faire le parcours du guide.
2. **Ouverture automatique du navigateur** : non testée, car aucun environnement de test n'a d'écran.
3. **Arrêt par Ctrl+C sous Windows** : testé seulement sous Linux.
4. **Mise à jour réelle d'une version vers une autre** : aucune seconde version n'existe.
5. **Scripts `.bat`** : non exécutés, car le workflow appelle directement les mêmes commandes. `START_MATUVU.bat` et `BACKUP_MATUVU.bat` sont inclus dans le ZIP.

6. **Version GitHub Pages sous Firefox et Safari**, et sur un vrai téléphone : non testée (seul Chromium est disponible dans l'environnement de test ; l'affichage mobile a été vérifié en émulation).

Une tentative de compilation sous Wine dans le conteneur Linux a échoué dès le chargeur (« free(): invalid pointer »). C'est pourquoi la compilation passe par GitHub Actions.

## Corrections apportées pendant les tests

| Problème détecté | Correction |
|---|---|
| Sur téléphone, un nom d'entreprise long (« MATUVU (démonstration) ») poussait le bouton Menu hors de l'écran | Le nom est tronqué avec « … » ; le Menu reste visible (aussi dans l'application Windows) |
| Liens « Ouvrir » / « PDF » vers `/api/…` en nouvel onglet : chemin absolu incompatible avec un site servi sous un sous-dossier | Fonction `apiHref()` qui ajoute le chemin de base (inchangé, `/`, pour l'application Windows) |
| Après connexion, inscription ou configuration, la réponse n'indiquait pas `authenticated` : l'utilisateur était renvoyé vers l'accueil. | `me_payload` renvoie `authenticated: true` ; l'assistant redirige l'équipe vers `/admin`. |
| Libellés de formulaire non reliés aux champs (accessibilité, lecteurs d'écran). | `Field` associe automatiquement `label` et `id`, plus `aria-describedby`. |
| Bouton « Voir la boutique » invisible (blanc sur blanc) sur l'accueil. | Styles corrigés. |
| Un montant mal saisi (ex. « 12,345 ») était effacé silencieusement et remplacé par 0. | Le texte est conservé, le champ est marqué invalide et l'envoi du formulaire est bloqué. |
| L'aide du formulaire de paiement disait « en attente » alors qu'un paiement saisi par l'équipe est confirmé immédiatement. | Texte corrigé dans les 3 langues. |
| Message « Heureux de vous revoir » après une inscription. | Message « Votre compte est créé ». |
| Module ReportLab manquant dans l'exécutable. | Ajouté à `MATUVU.spec`. |
| Premier build Windows : l'emballage a refusé un dossier `__pycache__` copié avec les migrations. | `MATUVU.spec` ne copie plus que les fichiers `.py` des migrations. |
| Réglages propres à SQLite appliqués à tout moteur de base. | Limités à SQLite (préparation PostgreSQL). |

Corrections faites lors du développement initial :

- sérialisation des dates UTC (suffixe `Z`) ;
- connexion fermée avant une restauration ;
- téléchargement des documents par blob ;
- libellés français dans les PDF.
