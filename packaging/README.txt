MATUVU 1.0.0 - Application locale (Windows 64 bits)
====================================================

Achat international, logistique et distribution.
Aucune installation, aucun droit administrateur, aucune connexion Internet requise.

DEMARRAGE RAPIDE
----------------
1. Extraire tout le ZIP (clic droit > Extraire tout...).
2. Ouvrir l'invite de commandes (touche Windows + R, taper cmd, Entree), puis :

     cd /d "%USERPROFILE%\Documents\MATUVU"
     MATUVU.exe

   (adapter le chemin au dossier d'extraction ; ou double-cliquer sur START_MATUVU.bat)
3. Le navigateur s'ouvre sur http://127.0.0.1:8080
   Au premier lancement, l'assistant cree le compte administrateur.
4. Garder la fenetre noire ouverte. Pour arreter : Ctrl + C dans cette fenetre.

OPTIONS
-------
  MATUVU.exe --port 8081      autre port (choisi automatiquement si 8080 est occupe)
  MATUVU.exe --no-browser     ne pas ouvrir le navigateur
  MATUVU.exe --portable       donnees dans MATUVU_DATA a cote de l'executable
  MATUVU.exe --demo           mode demonstration (base separee, donnees fictives)
  MATUVU.exe --backup         sauvegarde complete puis sortie (= BACKUP_MATUVU.bat)
  MATUVU.exe --check          verifier l'installation
  MATUVU.exe --version        version
  MATUVU.exe --help           aide

DONNEES
-------
  %LOCALAPPDATA%\MATUVU\data        base de donnees
  %LOCALAPPDATA%\MATUVU\backups     sauvegardes (.zip) - copiez-les regulierement sur un support externe
  %LOCALAPPDATA%\MATUVU\logs        journal technique

Ne pas supprimer ni deplacer le dossier _internal (il contient l'application).
Windows SmartScreen : "Informations complementaires" > "Executer quand meme"
(l'executable n'est pas encore signe numeriquement).

Guide complet : GUIDE_UTILISATEUR.pdf
Licences des composants : dossier LICENSES
