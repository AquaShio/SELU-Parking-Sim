@echo off
setlocal
title SELU ParkSim Launcher
cd /d "%~dp0"

echo ============================================
echo   SELU ParkSim - Starting Backend & Frontend
echo ============================================

set "BACKEND_PY=%~dp0backend\.venv\Scripts\python.exe"
if not exist "%BACKEND_PY%" (
    set "BACKEND_PY=python"
)

:: Start FastAPI backend on port 8000 if not already running
netstat -ano | findstr ":8000 " | findstr "LISTENING" >nul 2>&1
if %errorlevel%==0 (
    echo [Backend] Already running on http://127.0.0.1:8000
) else (
    echo [Backend] Launching FastAPI server on http://127.0.0.1:8000 ...
    start "SELU ParkSim Backend" cmd /k "cd /d "%~dp0" && "%BACKEND_PY%" -m uvicorn app.main:app --app-dir backend --reload --port 8000"
)

:: Install frontend packages automatically on first run
if not exist "%~dp0frontend\node_modules" (
    echo [Frontend] Installing npm dependencies...
    pushd "%~dp0frontend"
    call npm install
    popd
)

:: Start Vite frontend and open browser automatically
echo [Frontend] Launching game at http://127.0.0.1:5173 ...
start "SELU ParkSim Frontend" cmd /k "cd /d "%~dp0frontend" && npm run dev -- --open"

echo.
echo Both servers are launching! Close their windows to stop the game.
timeout /t 3 /nobreak >nul
