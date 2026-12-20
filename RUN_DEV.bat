@echo off
rem ============================================================
rem  MATUVU - mode developpement
rem  - API FastAPI sur http://127.0.0.1:8080 (fenetre "MATUVU API")
rem  - Interface Vite avec rechargement a chaud sur http://127.0.0.1:5173
rem  Donnees de developpement separees : dossier dev-data\ du projet.
rem ============================================================
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (echo Lancez d'abord INSTALL_DEV.bat. & pause & exit /b 1)
set MATUVU_HOME=%~dp0dev-data
start "MATUVU API" cmd /k ".venv\Scripts\python.exe launcher.py --no-browser --port 8080"
pushd frontend
start "" http://127.0.0.1:5173
call npm run dev -- --host 127.0.0.1
popd
