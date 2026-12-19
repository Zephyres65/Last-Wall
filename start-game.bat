@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

set "PORT=5173"
set "URL=http://localhost:%PORT%/"
set "TRIES=0"

echo ============================================
echo   Last Wall - Game Launcher
echo ============================================
echo.

netstat -ano | findstr /C:":%PORT% " | findstr "LISTENING" >nul 2>&1
if !errorlevel! equ 0 (
  echo [INFO] Server already running.
  echo [INFO] Opening browser: %URL%
  start "" "%URL%"
  timeout /t 2 >nul
  exit /b 0
)

echo [INFO] Starting local server on port %PORT% ...
start "LastWall Server" /min cmd /c "npm run dev -- --port %PORT% --strictPort"

:wait
set /a TRIES+=1
netstat -ano | findstr /C:":%PORT% " | findstr "LISTENING" >nul 2>&1
if !errorlevel! equ 0 goto ready
if !TRIES! geq 60 (
  echo [ERROR] Server did not start in time.
  echo [ERROR] Please check Node.js installation.
  pause
  exit /b 1
)
ping -n 2 127.0.0.1 >nul 2>&1
goto wait

:ready
echo [OK] Server is ready.
echo [OK] Opening browser: %URL%
start "" "%URL%"
timeout /t 2 >nul
exit /b 0
