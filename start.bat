@echo off
title Oracle - 2027 Life Planner
cd /d "%~dp0"

echo.
echo   ==========================================
echo     ORACLE // 2027 LIFE PLANNER
echo   ==========================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed or not in PATH.
  echo         Install Node.js LTS from https://nodejs.org/ and try again.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [SETUP] First run detected - installing dependencies...
  call npm install
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
)

if not exist ".env" (
  echo [WARN] .env file not found. Copy .env.example to .env and add your MONGODB_URI.
  echo        App can still run in local browser cache mode.
  echo.
)

netstat -ano | findstr ":219 " | findstr "LISTENING" >nul 2>nul
if not errorlevel 1 (
  echo [INFO] Oracle server is already running at http://127.0.0.1:219
  echo [INFO] Opening browser...
  start "" "http://127.0.0.1:219"
  timeout /t 2 >nul
  exit /b 0
)

echo [START] Starting server at http://127.0.0.1:219 ...
echo         (Close this window or press Ctrl+C to stop the server.)
echo.

start "" /b cmd /c "ping -n 3 127.0.0.1 >nul & start http://127.0.0.1:219"
node server.js

echo.
echo [STOPPED] Server exited.
pause
