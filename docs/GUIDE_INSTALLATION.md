# MATUVU — Guide d'installation

## A. Installer la version exécutable (utilisateurs)

Configuration requise :

- Windows 10 ou 11, 64 bits ;
- 300 Mo d'espace disque libre ;
- un navigateur récent : Edge, Chrome ou Firefox.

Il n'est pas nécessaire d'installer Python, Node.js ou un serveur, ni d'avoir les droits administrateur ou une connexion Internet.

1. Récupérez `MATUVU-Windows-x64-v1.0.0.zip`. Vous pouvez contrôler son empreinte avec `certutil -hashfile MATUVU-Windows-x64-v1.0.0.zip SHA256` et la comparer au fichier `.sha256` fourni.
2. Faites un clic droit sur le ZIP, choisissez **Extraire tout…**, puis un dossier, par exemple `Documents`.
3. Ouvrez l'invite de commandes et lancez MATUVU :

   ```
   cd /d "%USERPROFILE%\Documents\MATUVU"
   MATUVU.exe
   ```

4. Le navigateur s'ouvre sur `http://127.0.0.1:8080`. Suivez l'assistant de configuration (guide utilisateur, partie 5).

Pour créer un raccourci sur le Bureau, faites un clic droit sur `START_MATUVU.bat`, puis **Envoyer vers › Bureau (créer un raccourci)**.

Pour vérifier l'installation sans démarrer le serveur :

```
MATUVU.exe --check
```

Pour désinstaller, supprimez le dossier `MATUVU`. Les données restent dans `%LOCALAPPDATA%\MATUVU` : supprimez ce dossier seulement si vous voulez effacer définitivement les données, **après avoir conservé une sauvegarde**.

## B. Compiler MATUVU.exe (technicien)

Le ZIP Windows prêt à l'emploi est produit par GitHub Actions (voir B2). Pour le recompiler, deux façons :

### B1. Sur un PC Windows

1. Installez **Python 3.13** depuis python.org en cochant « Add python.exe to PATH ».
2. Installez **Node.js 22 LTS** depuis nodejs.org.
3. Extrayez `MATUVU-Source-Code-v1.0.0.zip`, puis, dans le dossier extrait, exécutez :

   ```
   INSTALL_DEV.bat
   BUILD_WINDOWS.bat
   ```

4. Résultat :
   - `dist\MATUVU\MATUVU.exe`, l'application ;
   - `release\MATUVU-Windows-x64-v1.0.0.zip`, le paquet à distribuer.

   `BUILD_WINDOWS.bat` exécute les tests, compile l'interface et l'exécutable, vérifie `MATUVU.exe --check` et crée le ZIP. L'opération dure environ 5 à 10 minutes. Elle refuse d'inclure toute base de données ou tout fichier de données.

### B2. Avec GitHub Actions (gratuit pour un dépôt public ; quota gratuit inclus pour un dépôt privé)

1. Créez un dépôt GitHub et poussez le code source, qui contient `.github/workflows/build-windows.yml`.
2. Ouvrez l'onglet **Actions**, puis **Build Windows** › **Run workflow**. Le workflow se lance aussi à chaque push sur `main`.
3. À la fin, ouvrez l'exécution terminée (coche verte) : l'artefact `MATUVU-v1.0.0-windows`, en bas de la page, contient les deux ZIP et leurs empreintes SHA-256. Il reste téléchargeable 90 jours (durée par défaut de GitHub).

Le workflow teste l'exécutable sur une machine Windows neuve : `--version`, `--check`, `--backup`, puis les 15 tests navigateur de bout en bout contre `MATUVU.exe`.

## C. Environnement de développement

```
INSTALL_DEV.bat     installe .venv et les dépendances, compile l'interface
RUN_DEV.bat         API sur :8080 + interface Vite sur :5173 (rechargement à chaud), données dans dev-data\
RUN_TESTS.bat       traductions + tests backend + tests frontend
RUN_TESTS.bat e2e   idem + tests navigateur (préalable : cd tests\e2e && npm install && npx playwright install chromium)
```

Voir `DOCUMENTATION_TECHNIQUE.md` pour l'architecture.
