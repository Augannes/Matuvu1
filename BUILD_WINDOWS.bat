@echo off
rem ============================================================
rem  MATUVU - compilation Windows (PyInstaller, mode dossier)
rem  Produit :
rem    dist\MATUVU\MATUVU.exe (+ _internal\)
rem    release\MATUVU-Windows-x64-v1.0.0.zip
rem  Prerequis : INSTALL_DEV.bat deja execute. Aucun droit administrateur requis.
rem  Ne jamais copier de donnees personnelles (dossier MATUVU_DATA, dev-data, .db) dans dist\.
rem ============================================================
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set VERSION=1.0.0
if not exist ".venv\Scripts\python.exe" (echo Lancez d'abord INSTALL_DEV.bat. & pause & exit /b 1)

echo [1/5] Tests backend...
".venv\Scripts\python.exe" -m pytest -q || goto :fail
echo [2/5] Compilation de l'interface...
pushd frontend
call npm run build || (popd & goto :fail)
popd
echo [3/5] Compilation de MATUVU.exe (PyInstaller)...
".venv\Scripts\pyinstaller.exe" --noconfirm --clean MATUVU.spec || goto :fail
echo [4/5] Verification de l'executable...
set MATUVU_HOME=%TEMP%\matuvu-build-check-%RANDOM%
"dist\MATUVU\MATUVU.exe" --version || goto :fail
"dist\MATUVU\MATUVU.exe" --check || goto :fail
rmdir /s /q "%MATUVU_HOME%" 2>nul
set MATUVU_HOME=
echo [5/5] Creation de l'archive de distribution...
".venv\Scripts\python.exe" tools\package_release.py --windows "dist\MATUVU" || goto :fail
echo.
echo Compilation terminee : release\MATUVU-Windows-x64-v%VERSION%.zip
pause
exit /b 0
:fail
echo.
echo [ERREUR] La compilation a echoue.
pause
exit /b 1
