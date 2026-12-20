@echo off
rem ============================================================
rem  MATUVU - demarrage de l'application locale
rem  Usage : START_MATUVU.bat [options]   (ex. --port 8081 --no-browser)
rem ============================================================
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title MATUVU
if exist "%~dp0MATUVU.exe" (
    "%~dp0MATUVU.exe" %*
) else if exist "%~dp0.venv\Scripts\python.exe" (
    if not exist "%~dp0frontend\dist\index.html" (
        echo [ERREUR] Interface non compilee. Lancez d'abord INSTALL_DEV.bat.
        pause
        exit /b 1
    )
    "%~dp0.venv\Scripts\python.exe" "%~dp0launcher.py" %*
) else (
    echo [ERREUR] MATUVU.exe introuvable dans ce dossier.
    echo Version source : lancez d'abord INSTALL_DEV.bat.
    pause
    exit /b 1
)
set CODE=%ERRORLEVEL%
if not "%CODE%"=="0" (
    echo.
    echo MATUVU s'est arrete avec le code %CODE%. Consultez le dossier logs.
    pause
)
exit /b %CODE%
