# J.A.R.V.I.S. Windows 11 Local Bridge

Why is this small local file needed? Because Windows and Chrome/Edge block any website from directly controlling your laptop's OS, apps, volume, keyboard, mouse, or SQLite files without a local companion process you choose to run.

1. Install **Python 3.11+** on Windows 11 (check **Add Python to PATH** during install).
2. Place `jarvis_windows_agent.py`, `requirements.txt`, and `Start-JARVIS.bat` in a folder.
3. Double-click `Start-JARVIS.bat` — it automatically creates a `.venv`, installs dependencies, starts the local bridge on `http://127.0.0.1:8765`, and copies your **Pairing Token** to your clipboard.
4. Paste the token into **Desktop -> Windows 11 Bridge** and click **Connect & Refresh Telemetry**.
5. Persistent SQLite memory is stored locally on your laptop at `%USERPROFILE%\.jarvis\jarvis_memory.db` with automatic secret rejection.
