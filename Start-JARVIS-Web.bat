@echo off
title J.A.R.V.I.S. Web HUD + API Server
cd /d "%~dp0"

where node >nul 2>nul || (
  echo Node.js 20+ is required. Download it from https://nodejs.org/
  pause
  exit /b 1
)

if not exist ".env" (
  if exist ".env.example" (
    copy ".env.example" ".env" >nul
    echo Created .env from .env.example.
    echo Open .env and paste your GEMINI_API_KEY before continuing.
    notepad ".env"
  )
)

if not exist "node_modules" (
  echo Installing Node.js dependencies (first run only)...
  call npm install
)

echo.
echo Starting J.A.R.V.I.S. at http://localhost:3000 ...
start "" "http://localhost:3000"
call npm run dev
pause
