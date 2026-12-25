@echo off
title J.A.R.V.I.S. Windows 11 Local Bridge
cd /d "%~dp0"
where python >nul 2>nul || (echo Python 3.11+ is required. Install it from python.org and check "Add Python to PATH". & pause & exit /b 1)
if not exist ".venv" (
  echo Creating private Python environment...
  python -m venv .venv
)
call ".venv\Scripts\activate.bat"
echo Installing dependencies (first run only)...
pip install -r requirements.txt --quiet
if not exist ".playwright_ready" (
  echo Installing Chromium for autonomous Browser Operator (first run only)...
  python -m playwright install chromium && echo ok > ".playwright_ready"
)
echo.
echo Starting JARVIS Local Bridge on http://127.0.0.1:8765 ...
python jarvis_windows_agent.py
pause
