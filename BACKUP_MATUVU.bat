@echo off
rem ============================================================
rem  MATUVU - sauvegarde complete (base + fichiers) puis sortie
rem  Les sauvegardes sont placees dans %LOCALAPPDATA%\MATUVU\backups
rem  (ou MATUVU_DATA\backups en mode portable : BACKUP_MATUVU.bat --portable)
rem ============================================================
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if exist "%~dp0MATUVU.exe" (
    "%~dp0MATUVU.exe" --backup %*
) else if exist "%~dp0.venv\Scripts\python.exe" (
    "%~dp0.venv\Scripts\python.exe" "%~dp0launcher.py" --backup %*
) else (
    echo [ERREUR] MATUVU.exe introuvable.
    pause
    exit /b 1
)
set CODE=%ERRORLEVEL%
if "%CODE%"=="0" (echo Sauvegarde terminee.) else (echo [ERREUR] La sauvegarde a echoue, code %CODE%.)
pause
exit /b %CODE%
