@echo off
rem ============================================================
rem  MATUVU - tests automatises
rem   1. verification des traductions
rem   2. tests backend (pytest)
rem   3. tests frontend (Vitest)
rem   4. tests de bout en bout dans le navigateur (Playwright) - optionnel :
rem      RUN_TESTS.bat e2e   (necessite : cd tests\e2e ^&^& npm install ^&^& npx playwright install chromium)
rem ============================================================
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (echo Lancez d'abord INSTALL_DEV.bat. & pause & exit /b 1)
set FAILED=0
echo === Traductions ===
".venv\Scripts\python.exe" tools\check_translations.py || set FAILED=1
echo === Backend (pytest) ===
".venv\Scripts\python.exe" -m pytest || set FAILED=1
echo === Frontend (Vitest) ===
pushd frontend
call npx vitest run || set FAILED=1
popd
if /i "%1"=="e2e" (
    echo === Bout en bout (Playwright) ===
    set PYTHON=%~dp0.venv\Scripts\python.exe
    node tests\e2e\e2e.js || set FAILED=1
)
echo.
if "%FAILED%"=="0" (echo TOUS LES TESTS SONT PASSES.) else (echo [ECHEC] Certains tests ont echoue - voir ci-dessus.)
pause
exit /b %FAILED%
