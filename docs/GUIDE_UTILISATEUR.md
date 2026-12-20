# Guide d'utilisation de MATUVU

Version 1.0.0. Application locale d'achat international, de logistique et de distribution.

MATUVU fonctionne sur votre ordinateur Windows. Il n'a besoin ni d'Internet, ni de Python, ni d'aucune installation. Vos données restent sur votre ordinateur, dans le dossier `%LOCALAPPDATA%\MATUVU`.

## 1. Extraire le fichier ZIP

1. Copiez `MATUVU-Windows-x64-v1.0.0.zip` sur l'ordinateur, par exemple dans `Documents`.
2. Faites un clic droit sur le fichier, puis choisissez **Extraire tout…**.
3. Choisissez un dossier de destination, par exemple `C:\Users\<votre nom>\Documents`, puis cliquez sur **Extraire**.
4. Vous obtenez un dossier `MATUVU` qui contient `MATUVU.exe`, `START_MATUVU.bat`, `BACKUP_MATUVU.bat`, ce guide, `README.txt`, `VERSION.txt`, `LICENSES` et `_internal`.

Important :

- Ne lancez pas MATUVU depuis l'intérieur du ZIP, sans l'avoir extrait.
- Ne supprimez pas et ne déplacez pas le dossier `_internal`. Il contient l'application.
- Aucun droit administrateur n'est nécessaire. Évitez `C:\Program Files`, qui est protégé en écriture.

## 2. Ouvrir l'invite de commandes (Command Prompt)

Méthode 1 :

1. Appuyez sur les touches **Windows + R**.
2. Tapez `cmd`, puis appuyez sur **Entrée**.

Méthode 2 :

1. Ouvrez le dossier `MATUVU` dans l'Explorateur de fichiers.
2. Cliquez dans la barre d'adresse, tapez `cmd`, puis appuyez sur **Entrée**.

Avec la méthode 2, l'invite s'ouvre directement dans le bon dossier : passez alors à l'étape 4.

## 3. Accéder au dossier MATUVU

Dans l'invite de commandes, tapez `cd /d`, un espace, puis le chemin du dossier. Mettez le chemin entre guillemets. Exemple :

```
cd /d "%USERPROFILE%\Documents\MATUVU"
```

Vérifiez le contenu du dossier :

```
dir
```

`MATUVU.exe` doit apparaître dans la liste.

## 4. Lancer MATUVU.exe

Tapez :

```
MATUVU.exe
```

Vous pouvez aussi double-cliquer sur `START_MATUVU.bat` ou sur `MATUVU.exe` dans l'Explorateur.

La fenêtre noire affiche l'état de l'application :

```
==================================================
                MATUVU APPLICATION
==================================================

Version : 1.0.0
Environment : Local
Database : SQLite
Database status : OK
Data folder : C:\Users\<vous>\AppData\Local\MATUVU
Application status : Ready

Server running at:
http://127.0.0.1:8080

Opening MATUVU in your default browser...
Press CTRL+C to stop the application.
```

Le navigateur s'ouvre automatiquement. Sinon, ouvrez-le vous-même et saisissez l'adresse affichée, par exemple `http://127.0.0.1:8080`.

**Gardez la fenêtre noire ouverte** tant que vous utilisez MATUVU. La fermer arrête l'application.

Au premier lancement, Windows SmartScreen peut afficher « Windows a protégé votre ordinateur ». C'est normal : l'exécutable n'est pas encore signé numériquement. Cliquez sur **Informations complémentaires**, puis sur **Exécuter quand même**.

Options utiles :

- `MATUVU.exe --port 8081` : utiliser un autre port. Si le port 8080 est occupé, MATUVU en choisit un autre automatiquement.
- `MATUVU.exe --no-browser` : ne pas ouvrir le navigateur.
- `MATUVU.exe --portable` : garder les données dans un dossier `MATUVU_DATA` à côté de l'exécutable, par exemple sur une clé USB.
- `MATUVU.exe --demo` : mode démonstration, avec une base séparée, des données fictives et des paiements simulés.
- `MATUVU.exe --check` : vérifier l'installation sans démarrer le serveur.
- `MATUVU.exe --backup` : créer une sauvegarde, puis quitter.
- `MATUVU.exe --version` et `MATUVU.exe --help` : afficher la version et l'aide.

## 5. Effectuer la configuration initiale

Au tout premier lancement, MATUVU ouvre l'assistant de configuration. Aucun compte ni mot de passe n'existe à l'avance.

1. **Entreprise** : nom, adresse, ville, téléphone, WhatsApp, e-mail, NIF et patente. Ces informations figurent sur les factures et les reçus.
2. **Tarifs** : vérifiez les valeurs proposées, issues du plan d'affaires :
   - commission particulier : 10 % ;
   - commission entrepreneur : 7 % + 1 000 HTG ;
   - commission institution : 6 % + 1 500 HTG ;
   - transport : 650 HTG par livre, le poids total étant arrondi à la livre supérieure ;
   - livraison à domicile : 500 HTG ;
   - entreposage gratuit pendant 7 jours ;
   - taux de change de référence : 130,50 HTG pour 1 USD.
3. **Administrateur** : votre nom, votre e-mail et un mot de passe solide d'au moins 8 caractères (une phrase de passe plus longue est recommandée). Notez-le en lieu sûr.
4. **Terminer** : vous pouvez cocher « Charger des données de démonstration » pour découvrir l'application. Ces données sont marquées « DÉMO » et se suppriment en un clic, sans toucher aux vraies données (voir la partie 9, Paramètres).

Vous arrivez ensuite sur le tableau de bord de l'administration.

## 6. Créer les utilisateurs

Menu **Système › Utilisateurs** :

1. Cliquez sur **Ajouter**.
2. Saisissez le nom, l'e-mail, le rôle et un mot de passe provisoire.
3. Communiquez le mot de passe à la personne. Elle pourra le changer depuis son profil.

Rôles disponibles :

- **Administrateur** : accès complet.
- **Gérant(e)** : tout, sauf les utilisateurs, les rôles, les paramètres et la restauration.
- **Agent commercial et suivi des commandes** : clients, demandes, devis, commandes et paiements.
- **Agent de réception, vente et distribution** : colis, stock, ventes, réservations et livraisons.
- **Analyste financier** : paiements, fonds clients, recettes, dépenses et rapports.

Le menu **Système › Permissions** permet d'ajuster les droits de chaque rôle, case par case. Pour désactiver un compte, ouvrez l'utilisateur et décochez « Actif ».

Après 5 mots de passe erronés, un compte est bloqué pendant 15 minutes.

## 7. Utiliser le site public

Le site public est accessible à l'adresse affichée dans la fenêtre noire. Ses pages :

- **Accueil**.
- **Services**, **Catalogue**, **À propos** et **FAQ**.
- **Tarifs** : simulateur de prix. Il calcule une estimation sans rien enregistrer.
- **Demander un devis** : formulaire de demande. La demande est enregistrée avec un numéro `DEM-AAAA-00000` et apparaît dans **Ventes › Demandes**.
- **Suivi de colis** : saisissez un code `COL-AAAA-00000`. Seules les étapes publiques s'affichent, sans aucune donnée personnelle.
- **Boutique** : produits en stock. Le visiteur peut réserver un article. La réservation bloque le stock pendant 48 h et apparaît dans **Boutique › Réservations**.
- **Contact** : message enregistré dans **Clients › Messages**. Le bouton WhatsApp ouvre une conversation, ce qui nécessite Internet.

La langue se change avec le bouton **FR / KR / EN**, en haut de la page.

Le site est servi depuis votre ordinateur, à l'adresse `127.0.0.1`. Il n'est pas visible depuis Internet. Une mise en ligne est prévue dans une version future.

## 8. Utiliser l'espace client

Un client crée son compte via **Connexion › Créer un compte**. Dans son espace, il peut :

- suivre ses demandes et en créer de nouvelles ;
- consulter ses devis, puis les accepter ou les refuser ;
- suivre ses commandes, avec leur montant, ce qui est déjà payé et le reste à payer ;
- déclarer un paiement MonCash, NatCash ou virement, avec sa référence et une preuve. Le paiement reste « en attente » jusqu'à sa confirmation par MATUVU ;
- suivre ses colis ;
- consulter ses réservations ;
- télécharger ses documents : devis, factures et reçus ;
- ouvrir une réclamation, avec une réponse promise sous 72 h ;
- modifier son profil.

L'inscription en ligne crée une nouvelle fiche client. Si la personne avait déjà une fiche créée au comptoir, son historique de comptoir n'apparaît pas dans son espace web : la fusion de deux fiches n'est pas disponible dans la version 1.0. Pour éviter les doublons, proposez aux clients réguliers de créer leur compte web avant leur prochaine commande.

## 9. Utiliser le back-office (administration)

### Ventes

- **Clients** : fiches clients, avec le type particulier, entrepreneur ou institution. Le type détermine la commission.
- **Demandes** : toutes les demandes (web, WhatsApp, téléphone, boutique). Le bouton **Établir un devis** pré-remplit le devis.
- **Devis** : saisissez les articles (prix en USD ou HTG, poids), les frais du vendeur, la douane et la remise. Le calcul se fait automatiquement.
  - Le total se répartit en **fonds clients** (marchandise, frais du vendeur, douane) et en **services MATUVU** (commission, transport, manutention, livraison).
  - Le devis est valable 48 h.
  - Étapes : **Créer**, **Envoyer au client**, **Accepter**. Accepter crée la commande.
  - Le PDF peut être téléchargé.
- **Commandes** : la commande suit les étapes en attente de paiement, payée, achetée, expédiée, en transit, arrivée, prête, livrée, clôturée.
  - **Enregistrer un paiement** : le montant est pré-rempli avec le reste à payer.
    - Un paiement saisi par l'équipe est considéré comme reçu et vérifié. Il est confirmé immédiatement.
    - Il couvre d'abord les fonds clients, puis les recettes.
  - **Marquer comme achetée** : possible seulement si la commande est entièrement payée. Saisissez la référence et le montant payé au fournisseur ; ce montant est prélevé sur les fonds clients.
  - **Facture**, **Nouveau colis**, **Annuler**.

### Finances

- **Paiements** : tous les paiements. Confirmez ou rejetez ceux que les clients ont déclarés. Chaque paiement a un reçu PDF.
- **Fonds clients** : soldes par client et mouvements (dépôts, achats, remboursements). Cet argent appartient aux clients : il n'est pas compté comme une recette.
- **Recettes** : commissions, transport, livraison et ventes en boutique. Elles sont créées automatiquement, et vous pouvez aussi en saisir à la main.
- **Dépenses** : loyer, salaires, publicité, etc., avec un justificatif.
- **Rapports** : choisissez une période. Le rapport présente le chiffre d'affaires, les dépenses, le résultat, les fonds clients et l'activité. Il s'exporte en PDF, Excel et CSV.

### Logistique

- **Colis** : statut attendu, chez le transitaire, en transit, douane, arrivé, prêt, livré.
  - **Réceptionner** : saisissez le poids réel, l'état, l'étagère et une photo.
  - Vous pouvez imprimer l'étiquette.
  - Chaque changement d'étape est visible dans le suivi public.
- **Livraisons** : retrait en boutique ou livraison à domicile. La livraison se clôture avec le nom de la personne qui reçoit le colis, puis le bon de livraison s'imprime.
- **Réclamations** : échange de messages avec le client, puis statut et résolution.

### Boutique

- **Stock** : produits avec photo, prix, coût et seuil d'alerte. Les entrées, sorties et ajustements sont tous historisés.
- **Ventes** : caisse. Ajoutez des articles, choisissez le mode de paiement et le reçu s'imprime. Le stock diminue automatiquement.
- **Réservations** : confirmez, puis marquez « retirée » (ce qui crée la vente) ou annulez (ce qui libère le stock).

### Système

- **Documents** : tous les PDF générés.
- **Notifications** : messages à envoyer aux clients (paiement reçu, colis prêt…).
  - MATUVU n'envoie rien automatiquement.
  - Cliquez sur le lien WhatsApp ou e-mail pour envoyer le message vous-même, puis marquez-le « envoyé ».
- **Paramètres** :
  - entreprise et logo, tarifs ;
  - taux de change : saisie manuelle, historique conservé ;
  - intégrations : mode local, démo ou connecté ;
  - données : sauvegarde automatique, chargement ou suppression des données de démonstration.
- **Journal** : historique de toutes les actions sensibles (qui, quoi, quand).

Le bouton lune ou soleil, en haut de l'administration, active le mode sombre.

## 10. Effectuer une sauvegarde

MATUVU sauvegarde automatiquement :

- une fois par jour, pendant que l'application est ouverte ;
- avant chaque mise à jour de la base ;
- avant chaque restauration.

Les 14 dernières sauvegardes automatiques sont conservées (nombre réglable dans Paramètres › Données) ; les sauvegardes manuelles ne sont jamais supprimées automatiquement.

Sauvegarde manuelle, au choix :

- dans l'application : **Système › Sauvegardes › Créer une sauvegarde** ;
- avec le fichier `BACKUP_MATUVU.bat` (double-clic) ;
- en ligne de commande : `MATUVU.exe --backup`.

Les sauvegardes sont des fichiers `.zip` placés dans `%LOCALAPPDATA%\MATUVU\backups`. Elles contiennent la base, les photos, les justificatifs et les documents.

**Copiez régulièrement vos sauvegardes sur une clé USB ou un autre support.** Une sauvegarde qui reste sur le même ordinateur ne protège pas contre une panne de disque ou un vol.

Le bouton **Télécharger** permet de récupérer une sauvegarde depuis le navigateur.

## 11. Restaurer les données

1. **Système › Sauvegardes**.
2. Pour une sauvegarde venant d'un autre ordinateur, cliquez sur **Importer**. Son intégrité est vérifiée : sommes de contrôle et contrôle SQLite.
3. Cliquez sur **Vérifier** pour la sauvegarde choisie, puis sur **Restaurer**.
4. Tapez `RESTAURER` pour confirmer.

Avant de remplacer les données, MATUVU crée automatiquement une sauvegarde « pre-restore » de l'état actuel. En cas d'erreur, vous pouvez donc revenir en arrière.

Après la restauration, reconnectez-vous.

## 12. Arrêter l'application

1. Cliquez dans la fenêtre noire de MATUVU.
2. Appuyez sur **Ctrl + C**.

MATUVU affiche « MATUVU arrêté proprement » et toutes les données sont enregistrées. Fermer la fenêtre arrête aussi l'application.

Fermer seulement le navigateur n'arrête pas MATUVU : vous pouvez rouvrir l'adresse affichée.

MATUVU ne peut pas être lancé deux fois sur les mêmes données. Un second lancement indique « déjà en cours d'exécution » et rouvre simplement le navigateur.

## 13. Installer une mise à jour

1. Faites une sauvegarde : `BACKUP_MATUVU.bat`.
2. Arrêtez MATUVU avec Ctrl + C.
3. Extrayez le nouveau ZIP dans un **nouveau** dossier, par exemple `MATUVU-1.1.0`. Ne mélangez pas les fichiers de deux versions.
4. Lancez le nouveau `MATUVU.exe`. Il retrouve automatiquement vos données dans `%LOCALAPPDATA%\MATUVU`.
5. Si la base doit évoluer, MATUVU fait d'abord une sauvegarde, puis applique la migration.
6. Vérifiez que tout fonctionne, puis supprimez l'ancien dossier.

En mode portable, copiez le dossier `MATUVU_DATA` de l'ancien dossier vers le nouveau avant de lancer la nouvelle version.

## 14. Résoudre les problèmes courants

**Le navigateur ne s'ouvre pas.** Ouvrez-le vous-même à l'adresse affichée dans la fenêtre noire, par exemple `http://127.0.0.1:8080`.

**« Le port 8080 est déjà utilisé ».** MATUVU choisit automatiquement le port suivant et l'affiche. Vous pouvez aussi imposer un port : `MATUVU.exe --port 8090`.

**« MATUVU est déjà en cours d'exécution ».** Une fenêtre MATUVU est déjà ouverte, éventuellement réduite dans la barre des tâches. Utilisez-la.

**Windows SmartScreen bloque le lancement.** Cliquez sur « Informations complémentaires », puis sur « Exécuter quand même ». L'antivirus peut aussi analyser `MATUVU.exe` au premier lancement : patientez quelques secondes.

**Mot de passe administrateur oublié.** Un autre administrateur peut le réinitialiser dans Système › Utilisateurs. S'il n'y a qu'un seul administrateur, restaurez une sauvegarde dont vous connaissez le mot de passe, ou contactez le support technique : il n'existe pas de mot de passe universel, par sécurité.

**Compte bloqué.** Après 5 erreurs, patientez 15 minutes.

**Vérifier l'installation.**

```
MATUVU.exe --check
```

Chaque contrôle doit afficher `[OK]` et la dernière ligne doit être `Application status : Ready`.

**Consulter le journal technique.** Ouvrez `%LOCALAPPDATA%\MATUVU\logs\matuvu.log`.

**Le taux de change ne se met pas à jour.** En mode local, le taux se saisit à la main dans Paramètres › Taux de change. La mise à jour automatique exige le mode « connecté », une source configurée et Internet.

**Une réservation a disparu de la boutique.** Les réservations non retirées expirent après 48 h et le stock est libéré.

**Les données de démonstration gênent.** Allez dans Paramètres › Données › Supprimer les données de démonstration. Les vraies données ne sont pas touchées.

**L'application ne démarre plus après un incident (panne de courant).** Lancez `MATUVU.exe --check`. Si l'intégrité de la base est en erreur, restaurez la dernière sauvegarde (partie 11). Si l'application ne démarre plus du tout, contactez le support technique en joignant `logs\matuvu.log`.

Où sont mes données ?

- Base de données : `%LOCALAPPDATA%\MATUVU\data\matuvu.db`
- Sauvegardes : `%LOCALAPPDATA%\MATUVU\backups`
- Photos et justificatifs : `%LOCALAPPDATA%\MATUVU\uploads`
- Documents PDF : `%LOCALAPPDATA%\MATUVU\documents`
- Exports : `%LOCALAPPDATA%\MATUVU\exports`
- Journaux : `%LOCALAPPDATA%\MATUVU\logs`
- Réglages locaux : `%LOCALAPPDATA%\MATUVU\config\settings.json`

Pour ouvrir ce dossier, tapez `%LOCALAPPDATA%\MATUVU` dans la barre d'adresse de l'Explorateur.
