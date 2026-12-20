# MATUVU 1.0.0 — Limitations restantes et coûts

## Limitations

1. **`MATUVU.exe` est compilé par GitHub Actions**, pas dans l'environnement de développement (Linux). Le ZIP Windows se télécharge dans l'onglet Actions du dépôt (artefact `MATUVU-v1.0.0-windows`, conservé 90 jours par défaut), ou se recompile avec `BUILD_WINDOWS.bat`.
2. **Pas encore testé sur un PC Windows sans Python ni Node.js.** Le test automatique a lieu sur une machine Windows neuve de GitHub, qui contient ces outils.
3. **Exécutable non signé.** Windows SmartScreen affichera un avertissement au premier lancement.
4. **Paiements en ligne non intégrés.** MonCash, NatCash et carte ne sont pas reliés à une API. Les paiements sont saisis par l'équipe ou déclarés par le client avec une référence, puis confirmés manuellement. Aucune API n'a été inventée.
5. **WhatsApp et e-mail.** Les notifications sont préparées (lien `wa.me`, `mailto:`) et envoyées manuellement. L'envoi automatique nécessite WhatsApp Business API et un serveur d'envoi d'e-mails.
6. **Taux de change.** Saisie manuelle par défaut. La mise à jour automatique exige une source HTTPS fournie par l'utilisateur, le mode « connecté » et Internet.
7. **Fusion de fiches clients.** Une inscription web crée une nouvelle fiche. Un client déjà connu au comptoir n'est pas relié automatiquement, ce qui est volontaire : il n'y a pas de vérification d'e-mail, donc pas de rattachement automatique sur la base de l'e-mail ou du téléphone. La fusion manuelle n'est pas disponible en 1.0.
8. **Documents PDF en français uniquement.** L'interface est disponible en français, créole et anglais.
9. **Pas de logo officiel.** L'identité visuelle respecte les couleurs et polices imposées ; le monogramme « M » est provisoire. Un logo peut être téléversé dans Paramètres › Entreprise.
10. **Cahier des charges principal.** Il n'a pas été fourni : l'application s'appuie sur le plan d'affaires et les instructions techniques.
11. **Adresses en `.local`.** Elles sont refusées par la validation des e-mails (domaine réservé). Il faut utiliser une adresse réelle.
12. **Un seul poste.** La base SQLite locale est prévue pour un ordinateur à la fois. Le partage réseau entre plusieurs postes n'est pas pris en charge en 1.0 (voir la préparation PostgreSQL dans `DOCUMENTATION_TECHNIQUE.md`).
13. **Récupération de mot de passe par e-mail.** Elle n'est pas disponible, faute de serveur d'envoi : la réinitialisation se fait par un administrateur.
14. **Version de test GitHub Pages** (`github-pages/`). Démonstration uniquement : données fictives propres à chaque navigateur, identifiants de démonstration publics, pas d'e-mail ni de taux automatique, environ 25 Mo au premier chargement, un onglet actif à la fois. Testée automatiquement avec Chromium seulement. Elle ne remplace pas l'application Windows.

## Budget (60 000 HTG)

Le développement de la version locale **n'a engagé aucune dépense**. Tous les composants sont open source, sous licences MIT, BSD, Apache 2.0, PSF ou OFL, compatibles avec un usage commercial (voir `LICENSES/` dans le paquet). Aucun abonnement n'est nécessaire au fonctionnement local.

Coût de la version 1.0 : **0 HTG**. Le budget de 60 000 HTG reste disponible pour le matériel (onduleur, disque de sauvegarde externe) et les postes ci-dessous.

## Coûts futurs éventuels

Ce sont des estimations indicatives, à confirmer par devis. Taux de référence : 130,50 HTG pour 1 USD. **Aucun de ces services n'a été souscrit**, et rien n'est engagé sans votre autorisation.

| Poste | Quand | Estimation |
|---|---|---|
| Compilation via GitHub Actions | Maintenant | 0 HTG (dépôt public, ou quota gratuit d'un dépôt privé) |
| Publication de la version de test sur GitHub Pages | Si souhaitée | 0 HTG si le dépôt est public ; dépôt privé : forfait GitHub payant (GitHub Pro ≈ 4 USD, soit ~520 HTG par mois — à vérifier sur github.com/pricing) |
| Disque ou clé USB pour sauvegardes | Recommandé maintenant | ~1 500 – 6 000 HTG (une fois) |
| Onduleur (coupures de courant) | Recommandé | ~6 500 – 13 000 HTG (une fois) |
| Signature numérique de l'exécutable (certificat de signature de code) | Optionnel | ~13 000 – 52 000 HTG par an (100 – 400 USD) |
| Nom de domaine (.com ou .ht) | Version Internet | ~2 000 – 6 500 HTG par an |
| Hébergement (serveur virtuel + PostgreSQL) | Version Internet | ~1 300 – 6 500 HTG par mois (10 – 50 USD) |
| Certificat HTTPS | Version Internet | 0 HTG (Let's Encrypt) |
| Sauvegarde distante (stockage objet) | Version Internet | ~130 – 1 300 HTG par mois |
| Intégration MonCash / NatCash (compte marchand) | Version Internet | Frais par transaction fixés par l'opérateur, plus le développement |
| WhatsApp Business Platform | Notifications automatiques | Tarif par conversation selon Meta, plus un fournisseur éventuel |
| Service de taux de change | Optionnel | 0 HTG (saisie manuelle) à ~1 300 – 6 500 HTG par mois (API payante) |
| Maintenance et évolutions | Continu | Selon contrat ; prévoir une revue des dépendances au moins 2 fois par an |
