# AGENTS.md — conventions du projet MATUVU

Règles pour toute personne, ou tout agent IA, qui modifie ce dépôt.

## Règles métier et données

- Ne jamais utiliser de flottants pour l'argent. Conventions de stockage :
  - montants : centimes entiers ;
  - taux : × 10 000 ;
  - poids : lb × 100 ;
  - commissions : points de base.
- Les calculs de prix se font uniquement dans `backend/app/services/pricing.py`, en fonctions pures, et chaque règle doit avoir son test dans `tests/backend/test_pricing.py`.
- Fonds clients et recettes doivent rester séparés. Un paiement couvre d'abord les fonds clients. On ne peut acheter qu'une commande entièrement payée.
- Ne jamais présenter une opération simulée comme réelle. Le drapeau `is_simulated` n'est permis qu'en mode intégrations « demo ».
- Ne jamais inventer d'API externe. Une intégration non configurée retombe en mode manuel.
- Toute nouvelle table métier reçoit une colonne `is_demo`, et `services/demo.py` doit savoir la nettoyer.

## Base de données

- Tout changement de schéma passe par une **nouvelle** migration Alembic dans `backend/migrations/versions/`. Ne jamais modifier `0001_initial.py`.
- Ne jamais écrire de données dans le dossier du bundle. Utiliser `runtime.require_paths()`.

## Sécurité

- Chaque route d'administration déclare `require_perm("module.read|write")`.
- Chaque route client filtre sur le client du compte connecté.
- Les schémas d'entrée héritent de `In` (`extra="forbid"`) et bornent les tailles et valeurs.
- Aucun secret, mot de passe, base de données ou donnée personnelle dans le dépôt ou dans les paquets. `tools/package_release.py` bloque les fichiers interdits.
- Enregistrer les actions sensibles avec `audit.record(...)`.

## Interface

- Aucun texte en dur : utiliser `t("clé")` et ajouter la clé dans `resources/translations/fr.json`, `ht.json` **et** `en.json`. Les codes d'erreur API vont sous `errors.<code>`.
- Pas de bouton décoratif sans action, pas de formulaire qui affiche « succès » sans enregistrer réellement.
- Couleurs de marque : #793B4C, #592735, #222222, #C8A57A, #FAF7F2, #FFFFFF. Polices : Plus Jakarta Sans pour les titres, Inter pour le texte.
- Tailwind v4 : le modificateur important s'écrit en suffixe (`bg-transparent!`).
- Un lien `<a href>` vers l'API (fichier ouvert dans un nouvel onglet) s'écrit `apiHref("/api/…")`, pour fonctionner aussi dans la version GitHub Pages servie sous un sous-dossier. Les appels `fetch` / `api.*` restent en `/api/…`.
- Dans un formulaire, envelopper chaque champ dans `<Field label=…>` : il relie le libellé au champ, ce qui sert à l'accessibilité et aux tests.

## Avant de livrer

```
.venv/bin/python -m pytest            # backend + lanceur + traductions
(cd frontend && npx tsc -b && npx vitest run && npm run build)
node tests/e2e/e2e.js                 # navigateur, sur les sources
```

Sous Windows, `RUN_TESTS.bat e2e` fait l'équivalent.

Ne jamais déclarer `MATUVU.exe` compilé ou testé sous Windows si ce n'est pas réellement le cas.
