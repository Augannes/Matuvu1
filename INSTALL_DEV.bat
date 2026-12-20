@echo off
rem ============================================================
rem  MATUVU - installation de l'environnement de developpement
rem  Prerequis : Python 3.12 ou 3.13 (python.org, "Add to PATH")
rem              Node.js 20 ou 22 LTS (nodejs.org)
rem  Aucun droit administrateur n'est necessaire.
rem ============================================================
setlocal
chcp 65001 >nul
cd /d "%~dp0"
where python >nul 2>nul || (echo [ERREUR] Python introuvable. Installez Python 3.13 depuis python.org. & pause & exit /b 1)
where npm >nul 2>nul || (echo [ERREUR] Node.js introuvable. Installez Node.js 22 LTS depuis nodejs.org. & pause & exit /b 1)
python -c "import sys; sys.exit(0 if sys.version_info >= (3, 12) else 1)" || (echo [ERREUR] Python 3.12 ou plus recent requis. & pause & exit /b 1)

echo [1/4] Creation de l'environnement Python (.venv)...
if not exist ".venv\Scripts\python.exe" python -m venv .venv || goto :fail
echo [2/4] Installation des dependances Python...
".venv\Scripts\python.exe" -m pip install --upgrade pip || goto :fail
".venv\Scripts\python.exe" -m pip install -r backend\requirements-dev.txt || goto :fail
echo [3/4] Installation des dependances de l'interface...
pushd frontend
call npm ci || (popd & goto :fail)
echo [4/4] Compilation de l'interface...
call npm run build || (popd & goto :fail)
popd
echo.
echo Installation terminee. Lancez START_MATUVU.bat (application) ou RUN_DEV.bat (developpement).
pause
exit /b 0
:fail
echo.
echo [ERREUR] L'installation a echoue. Lisez les messages ci-dessus.
pause
exit /b 1
