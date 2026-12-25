# J.A.R.V.I.S. AI Assistant — Local Windows 11 Development Guide

A full-stack futuristic AI assistant built with **React + Vite + TypeScript + Tailwind CSS**, an **Express + WebSocket backend** powered by the `@google/genai` SDK, and an optional **Windows 11 Local Python Bridge** for native OS control (apps, windows, volume, screenshots, keyboard/mouse, autonomous Playwright browser operator, and local SQLite memory).

---

## 1. Complete Folder Structure

```text
jarvis-ai-assistant/
├── .env.example                      # Environment variable template (copy to .env)
├── .gitignore                        # Git exclusions (ignores .env, node_modules, dist)
├── README.md                         # This installation & development guide
├── Start-JARVIS-Web.bat              # One-click Windows launcher for the Web HUD + API server
├── index.html                        # HTML entry point
├── metadata.json                     # App metadata
├── package.json                      # Node.js dependencies & scripts
├── requirements.txt                  # Python dependencies for the Windows 11 Local Bridge
├── server.ts                         # Express API server + Live Voice WebSocket bridges + ZIP export
├── tsconfig.json                     # TypeScript configuration
├── vite.config.ts                    # Vite build & React/Tailwind config
├── firebase-applet-config.json       # Firebase client config (optional cloud sign-in)
│
├── desktop-agent/                    # Native Windows 11 Local Bridge (Python FastAPI + SQLite)
│   ├── jarvis_windows_agent.py       # Localhost agent (127.0.0.1:8765), SQLite memory, app/window control, Playwright operator
│   ├── requirements.txt              # Same Python requirements for standalone agent usage
│   ├── Start-JARVIS.bat              # Auto-creates .venv, installs packages, launches bridge & copies token
│   └── README.md                     # Bridge-specific quickstart
│
├── shared/                           # Pure TypeScript logic & unit tests (shared by server & UI)
│   ├── biometrics.ts / .test.ts      # Face ID & voiceprint matching helpers
│   ├── desktop.ts / .test.ts         # Permissions, secret guard, safe URLs, Windows agent generator
│   ├── docs.ts / .test.ts            # PDF/DOCX/XLSX/PPTX MIME validation & upload helpers
│   ├── intel.ts / .test.ts           # Power allocation, protocols, citation sanitizer
│   ├── jarvisCore.ts / .test.ts      # Tool execution, app matching, memory CRUD, wake word parser
│   ├── markdown.ts / .test.ts        # Safe markdown renderer parser
│   ├── quickActions.ts / .test.ts    # Customizable Quick Action Bar helpers
│   ├── studio.ts / .test.ts          # Cosine similarity, Decisions normalizer, Maps citation extractor
│   ├── threads.ts / .test.ts         # Multi-thread chat persistence helpers
│   ├── types.ts                      # Core shared TypeScript types
│   └── workshop.ts / .test.ts        # 3D CAD metrics & G-code helpers
│
└── src/                              # React 19 frontend
    ├── App.tsx                       # Root shell, header ribbon, permissions modal, workspace router
    ├── index.css                     # Tailwind CSS v4 styles & HUD theme tokens
    ├── main.tsx                      # React mount & global quota listener
    ├── components/
    │   ├── AccessibilityMenu.tsx     # Font scaling, high contrast, reduced motion, auto-speak
    │   ├── ActivityLogPanel.tsx      # System & tool activity log
    │   ├── ArcReactorVisualizer.tsx  # Animated center Arc Reactor
    │   ├── BiometricAuthGate.tsx     # Fast Face ID / Voice login gate
    │   ├── BootSequenceOverlay.tsx   # Startup animation
    │   ├── CadHologramViewport.tsx   # Three.js 3D CAD preview
    │   ├── ChatConsole.tsx           # Embedded HUD chat console
    │   ├── CloudAuthControl.tsx      # Optional Google Sign-In & Cloud SQL sync
    │   ├── CommandPalette.tsx        # Ctrl+K command palette
    │   ├── DailyChatView.tsx         # Full-screen multi-thread chat workspace
    │   ├── DecisionsPanel.tsx        # Sort, score & decide (gemini-decision-2)
    │   ├── DesktopView.tsx           # Windows 11 control center, file explorer, bridge, ZIP download
    │   ├── DiagnosticsPanel.tsx      # Interactive HUD diagnostics
    │   ├── DocAnalyzerPanel.tsx      # PDF, Word, Excel, PowerPoint analyzer (gemini-helium)
    │   ├── HousePartyOverlay.tsx     # House Party Protocol overlay
    │   ├── HudPanel.tsx              # Collapsible holographic panel frame
    │   ├── IntelView.tsx             # Briefing, deep thinking, code sandbox, suit power
    │   ├── LabsView.tsx              # Maps, Live Voice, Transcribe, Docs, Smart Search, Decide
    │   ├── LiveVoicePanel.tsx        # Real-time Live API voice & transcription (gemini-4-live)
    │   ├── MapsLabPanel.tsx          # Google Maps Platform + Maps Grounding
    │   ├── MarkdownMessage.tsx       # Safe markdown message display
    │   ├── MemoryVaultPanel.tsx      # Persistent memory CRUD (secret-filtered)
    │   ├── PermissionsModal.tsx      # Login Laptop Access & Permissions prompt
    │   ├── QuickActionBar.tsx        # Customizable quick-action bar under Arc Reactor
    │   ├── QuickLaunchPanel.tsx      # App shortcut launcher
    │   ├── RoutinesPanel.tsx         # Multi-step routines
    │   ├── SmartSearchPanel.tsx      # Multimodal text/image/audio semantic search (gemini-embedding-2)
    │   ├── SystemMonitorPanel.tsx    # CPU, RAM, battery, network monitor
    │   ├── TimersPanel.tsx           # Countdown & Pomodoro timers
    │   ├── TodoNotesPanel.tsx        # To-do checklist
    │   ├── WeatherGeoPanel.tsx       # Weather & geolocation widget
    │   └── WorkshopView.tsx          # 3D CAD workshop & scanner
    ├── db/                           # Optional PostgreSQL (Drizzle ORM) schema & queries
    │   ├── drizzle.config.ts
    │   ├── index.ts
    │   ├── schema.ts
    │   └── users.ts
    ├── hooks/
    │   └── useVoiceEngine.ts         # Browser STT, TTS, wake word ("Hey JARVIS"), audio level
    ├── lib/
    │   ├── firebase-admin.ts         # Server-side Firebase Admin auth verifier
    │   └── firebase.ts               # Client-side Firebase Auth init
    ├── middleware/
    │   └── auth.ts                   # Bearer token Express middleware
    └── utils/
        ├── cadModels.ts              # Procedural Three.js geometry builders
        ├── sfxEngine.ts              # Web Audio API sci-fi UI sound engine
        ├── storage.ts                # localStorage persistence helpers
        ├── systemInfo.ts             # Browser hardware/battery stats collector
        └── weatherService.ts         # Weather & geolocation fetchers
```

---

## 2. Prerequisites (Windows 11)

- **Node.js 20+** (LTS recommended): https://nodejs.org/
- **Python 3.11+**: https://www.python.org/downloads/ (check **"Add Python to PATH"** during installation)
- **Google Gemini API Key**: https://aistudio.google.com/apikey
- **Chrome or Edge** (recommended for microphone, camera, screen capture, and local File System Access API folder editing)

---

## 3. Quick Start — Web HUD & AI Backend

### Option A: One-Click (Windows)
1. Unzip the downloaded project into a folder (e.g. `C:\Projects\JARVIS`).
2. Double-click **`Start-JARVIS-Web.bat`**.
3. On the first run, Notepad opens `.env` — replace `YOUR_GEMINI_API_KEY` with your real Gemini API key and save.
4. Dependencies install automatically and `http://localhost:3000` opens in your browser.

### Option B: Manual (PowerShell / Terminal)
```powershell
Copy-Item .env.example .env
# Edit .env and set GEMINI_API_KEY=...
npm install
npm run dev
```
Open **http://localhost:3000** (append `?autostart=1` to skip the Face ID gate during local development).

---

## 4. Quick Start — Native Windows 11 Local Bridge (Real OS Control + SQLite)

Browsers cannot directly launch/close arbitrary Windows apps, switch windows, adjust global volume, press keys, or manage a local SQLite database file on disk. The included Python companion agent solves that securely on `http://127.0.0.1:8765`:

1. Open the **`desktop-agent`** folder.
2. Double-click **`Start-JARVIS.bat`**.
   - Creates a private `.venv` virtual environment automatically.
   - Installs `requirements.txt` (`fastapi`, `uvicorn`, `pydantic`, `psutil`, `mss`, `Pillow`, `pyautogui`, `pygetwindow`, `playwright`, `google-genai`).
   - Runs a one-time `python -m playwright install chromium` so the **Autonomous Browser Operator** can open a visible browser and complete tasks.
   - Initializes your persistent SQLite memory database at **`%USERPROFILE%\.jarvis\jarvis_memory.db`**.
   - Copies a random **Pairing Token** straight to your Windows clipboard.
3. In the JARVIS web interface, open **Desktop → Windows 11 Bridge**, paste the token into **Pairing Token**, and click **Connect & Refresh Telemetry**.

### Security Rules Built Into JARVIS
- **Localhost only**: The Python bridge binds strictly to `127.0.0.1:8765` and requires `X-Jarvis-Token` on every privileged route.
- **Explicit confirmation**: Closing apps, moving/deleting files, WhatsApp drafts, and keyboard/mouse actions always require clicking **Confirm & Execute**.
- **Secret blocking**: Passwords, OTPs, API keys, private keys, and card numbers are automatically refused from both Memory Vault and local SQLite storage.

---

## 5. Useful Commands

```powershell
# Run all shared unit tests
npx tsx --test shared/*.test.ts

# Type-check TypeScript
npm run lint

# Production build
npm run build

# Start built server
npm start
```

---

## 6. Troubleshooting

- **"GEMINI_API_KEY is not configured"**: Make sure `.env` exists in the project root (not just `.env.example`), contains a valid key, and restart `Start-JARVIS-Web.bat`.
- **Port 3000 already in use**: Close any existing `node` terminal or set `PORT=3001` in `.env`.
- **Local folder picker unavailable**: Use Google Chrome or Microsoft Edge (Firefox/Safari do not support read/write `showDirectoryPicker`).
- **Python not found**: Re-run the Python 3.11+ installer and tick **"Add Python to PATH"**, or launch via `py -3 jarvis_windows_agent.py`.
- **Windows Bridge offline**: Make sure the `Start-JARVIS.bat` terminal window is still open and the pasted Pairing Token matches the printed token.
