@echo off
setlocal
title ReqLens Launcher
cd /d "%~dp0"

echo ============================================
echo   ReqLens - Starting Backend and Frontend
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH.
    pause
    exit /b 1
)

where python >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Python is not installed or not in PATH.
    pause
    exit /b 1
)

netstat -ano | findstr ":8000 " | findstr "LISTENING" >nul
if %errorlevel%==0 (
    echo [1/3] Backend is already running on http://localhost:8000
) else (
    echo [1/3] Starting Backend Server on http://localhost:8000 ...
    start "ReqLens Backend (Port 8000)" cmd /k node backend\server.js
)

netstat -ano | findstr ":3000 " | findstr "LISTENING" >nul
if %errorlevel%==0 (
    echo [2/3] Frontend is already running on http://localhost:3000
) else (
    echo [2/3] Starting Frontend Server on http://localhost:3000 ...
    start "ReqLens Frontend (Port 3000)" cmd /k python -m http.server 3000 --directory frontend
)

echo [3/3] Opening ReqLens at http://localhost:3000 ...
timeout /t 2 /nobreak >nul
start "" "http://localhost:3000"

echo.
echo ReqLens is ready! Keep the server window(s) open while using the app.
pause
