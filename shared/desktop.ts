export type PermissionId =
  | 'microphone'
  | 'camera'
  | 'files'
  | 'screen'
  | 'location'
  | 'notifications'
  | 'clipboard'
  | 'windows_bridge';

export type PermissionGrantStatus = 'granted' | 'denied' | 'prompt' | 'unsupported';

export interface PermissionDescriptor {
  id: PermissionId;
  title: string;
  description: string;
  scope: 'browser' | 'local_agent';
}

export const LAPTOP_PERMISSIONS: PermissionDescriptor[] = [
  {
    id: 'microphone',
    title: 'Microphone',
    description: 'Voice commands, wake word ("Hey JARVIS"), and live conversations.',
    scope: 'browser',
  },
  {
    id: 'camera',
    title: 'Camera',
    description: 'Face ID sign-in and optical object diagnostics in Workshop.',
    scope: 'browser',
  },
  {
    id: 'files',
    title: 'Local Files & Folders',
    description: 'Read, search, create, edit, rename, copy, and move files in your chosen folder.',
    scope: 'browser',
  },
  {
    id: 'screen',
    title: 'Screen Capture',
    description: 'Take PNG screenshots on demand when you ask JARVIS to inspect your screen.',
    scope: 'browser',
  },
  {
    id: 'location',
    title: 'Location',
    description: 'Local weather forecasts and nearby Google Maps grounding.',
    scope: 'browser',
  },
  {
    id: 'notifications',
    title: 'Desktop Notifications',
    description: 'Alerts for completed timers, reminders, and pending action approvals.',
    scope: 'browser',
  },
  {
    id: 'clipboard',
    title: 'Clipboard',
    description: 'Paste copied text or copy generated drafts and code cleanly.',
    scope: 'browser',
  },
  {
    id: 'windows_bridge',
    title: 'Windows 11 Local Bridge',
    description: 'Optional local Python agent for apps, volume, window switching, keyboard/mouse & SQLite.',
    scope: 'local_agent',
  },
];

export interface SecretCheckResult {
  blocked: boolean;
  reason?: string;
}

const SECRET_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\b(sk-[a-zA-Z0-9]{16,}|AIza[0-9A-Za-z\-_]{25,}|ghp_[a-zA-Z0-9]{25,})\b/, reason: 'Contains an API key or access token.' },
  { pattern: /\b(password|passwd|pwd|passcode|secret\s*key|private\s*key|otp|2fa\s*code|verification\s*code|pin\s*number)\s*[:=]\s*\S+/i, reason: 'Looks like a password, OTP, or secret credential.' },
  { pattern: /\b(?:\d[ -]*?){13,16}\b/, reason: 'Looks like a payment card number.' },
  { pattern: /\b\d{3}-\d{2}-\d{4}\b/, reason: 'Looks like a Social Security / national ID number.' },
  { pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, reason: 'Contains a private cryptographic key.' },
];

const SENSITIVE_KEY_NAMES = /(password|passwd|pwd|secret|token|api[_-]?key|private[_-]?key|credential|auth[_-]?code|(?<![a-zA-Z0-9])(otp|pin|cvv|ssn)(?![a-zA-Z0-9]))/i;

export function detectSensitiveSecret(key: string, value: string): SecretCheckResult {
  if (SENSITIVE_KEY_NAMES.test(key)) {
    return {
      blocked: true,
      reason: 'JARVIS never stores passwords, tokens, OTPs, or sensitive credentials in plain text.',
    };
  }
  const combined = `${key}: ${value}`;
  for (const rule of SECRET_PATTERNS) {
    if (rule.pattern.test(combined)) {
      return { blocked: true, reason: rule.reason };
    }
  }
  return { blocked: false };
}

export function sanitizeFileName(raw: string): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\.\./g, '_')
    .trim();
  return cleaned.slice(0, 120) || 'untitled.txt';
}

export function buildSearchUrl(query: string, engine: 'google' | 'youtube' | 'github' = 'google'): string {
  const q = encodeURIComponent(query.trim());
  if (!q) return 'https://www.google.com';
  if (engine === 'youtube') return `https://www.youtube.com/results?search_query=${q}`;
  if (engine === 'github') return `https://github.com/search?q=${q}`;
  return `https://www.google.com/search?q=${q}`;
}

export function buildSafeWhatsAppUrl(phoneDigits: string, message: string): string | null {
  const digits = phoneDigits.replace(/[^\d]/g, '');
  const text = encodeURIComponent(message.trim().slice(0, 1000));
  if (!text) return null;
  if (digits.length >= 7 && digits.length <= 15) {
    return `https://wa.me/${digits}?text=${text}`;
  }
  return `https://web.whatsapp.com/send?text=${text}`;
}

export function buildVsCodeUri(windowsPath: string): string | null {
  const normalized = windowsPath.trim().replace(/\\/g, '/').replace(/\/+/g, '/');
  if (!normalized || normalized.includes('..')) return null;
  const safePath = /^[a-zA-Z]:\//.test(normalized) ? `/${normalized}` : normalized;
  return `vscode://file${encodeURI(safePath)}`;
}

export interface LocalFileEntry {
  path: string;
  name: string;
  kind: 'file' | 'directory';
  size?: number;
  lastModified?: number;
}

export function filterLocalEntries(entries: LocalFileEntry[], naturalQuery: string): LocalFileEntry[] {
  const q = naturalQuery.trim().toLowerCase();
  if (!q) return entries;
  const tokens = q
    .replace(/\b(find|search|show|open|my|all|files|file|folder|folders|called|named|with|the|for|in)\b/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  if (tokens.length === 0) return entries;
  return entries.filter((entry) => {
    const haystack = `${entry.name} ${entry.path} ${entry.kind}`.toLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  });
}

export type PlannedStepSafety = 'safe' | 'needs_confirmation' | 'blocked';

export interface DesktopPlanStep {
  id: string;
  title: string;
  tool: string;
  detail: string;
  safety: PlannedStepSafety;
  targetUrl?: string;
  bridgeAction?: string;
  bridgePayload?: Record<string, unknown>;
}

export interface DesktopTaskPlan {
  summary: string;
  clarifyingQuestion?: string | null;
  steps: DesktopPlanStep[];
}

export function buildWindowsAgentFiles(): {
  agentPy: string;
  requirementsTxt: string;
  startBat: string;
  readmeMd: string;
} {
  const requirementsTxt = [
    'fastapi>=0.115.0',
    'uvicorn>=0.32.0',
    'pydantic>=2.9.0',
    'psutil>=6.1.0',
    'mss>=9.0.2',
    'Pillow>=11.0.0',
    'pyautogui>=0.9.54',
    'pygetwindow>=0.0.9',
    'playwright>=1.49.0',
    'google-genai>=1.0.0',
  ].join('\n');

  const startBat = [
    '@echo off',
    'title J.A.R.V.I.S. Windows 11 Local Bridge',
    'cd /d "%~dp0"',
    'where python >nul 2>nul || (echo Python 3.11+ is required. Install it from python.org and check "Add Python to PATH". & pause & exit /b 1)',
    'if not exist ".venv" (',
    '  echo Creating private Python environment...',
    '  python -m venv .venv',
    ')',
    'call ".venv\\Scripts\\activate.bat"',
    'echo Installing dependencies (first run only)...',
    'pip install -r requirements.txt --quiet',
    'if not exist ".playwright_ready" (',
    '  echo Installing Chromium for autonomous Browser Operator (first run only)...',
    '  python -m playwright install chromium && echo ok > ".playwright_ready"',
    ')',
    'echo.',
    'echo Starting JARVIS Local Bridge on http://127.0.0.1:8765 ...',
    'python jarvis_windows_agent.py',
    'pause',
  ].join('\r\n');

  const agentPy = `"""
J.A.R.V.I.S. Windows 11 Local Bridge Agent
Runs strictly on localhost (127.0.0.1:8765) with pairing token protection,
SQLite persistent memory (secret-filtered), system telemetry, file control,
screenshot capture, app launch/switch, volume control, and guarded automation.
"""
from __future__ import annotations

import base64
import io
import os
import re
import secrets
import shutil
import sqlite3
import subprocess
import webbrowser
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

import mss
import psutil
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image
from pydantic import BaseModel

try:
    import pyautogui
    pyautogui.FAILSAFE = True
except Exception:
    pyautogui = None

try:
    import pygetwindow as gw
except Exception:
    gw = None

try:
    from playwright.sync_api import sync_playwright
except Exception:
    sync_playwright = None

_pw_runtime = None
_pw_browser = None
_pw_page = None

def _capture_browser_state() -> Dict[str, Any]:
    global _pw_page
    if _pw_page is None or _pw_page.is_closed():
        return {"open": False}
    try:
        elements = _pw_page.evaluate("""() => {
            const nodes = Array.from(document.querySelectorAll('a, button, input, textarea, select, [role="button"]'));
            const out = [];
            for (const el of nodes) {
                const rect = el.getBoundingClientRect();
                if (rect.width < 8 || rect.height < 8) continue;
                const tag = el.tagName.toLowerCase();
                const id = el.id ? '#' + el.id : '';
                const name = el.getAttribute('name');
                const aria = el.getAttribute('aria-label');
                const text = (el.innerText || el.value || el.getAttribute('placeholder') || aria || '').trim().slice(0, 80);
                let selector = tag + id;
                if (!id && name) selector = tag + '[name="' + name.replace(/"/g, '') + '"]';
                else if (!id && aria) selector = tag + '[aria-label="' + aria.replace(/"/g, '') + '"]';
                else if (!id && tag === 'a' && text) selector = 'text=' + text.slice(0, 40);
                else if (!id && tag === 'button' && text) selector = 'button:has-text("' + text.slice(0, 35).replace(/"/g, '') + '")';
                out.push({ tag, selector, text, type: el.getAttribute('type') || '' });
                if (out.length >= 35) break;
            }
            return out;
        }""")
    except Exception:
        elements = []
    try:
        text_snippet = _pw_page.evaluate("() => (document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 1800)")
    except Exception:
        text_snippet = ""
    shot_b64 = ""
    try:
        shot_bytes = _pw_page.screenshot(type="png")
        shot_b64 = base64.b64encode(shot_bytes).decode("ascii")
    except Exception:
        shot_b64 = ""
    return {
        "open": True,
        "url": _pw_page.url,
        "title": _pw_page.title(),
        "elements": elements,
        "textSnippet": text_snippet,
        "screenshotBase64": shot_b64,
    }

HOST = "127.0.0.1"
PORT = 8765
DB_PATH = Path.home() / ".jarvis" / "jarvis_memory.db"
TOKEN_PATH = Path.home() / ".jarvis" / "bridge_token.txt"
WORKSPACE_ROOT = Path(os.environ.get("JARVIS_WORKSPACE", str(Path.home() / "Documents"))).resolve()

DB_PATH.parent.mkdir(parents=True, exist_ok=True)
if TOKEN_PATH.exists():
    PAIRING_TOKEN = TOKEN_PATH.read_text(encoding="utf-8").strip()
else:
    PAIRING_TOKEN = secrets.token_hex(16)
    TOKEN_PATH.write_text(PAIRING_TOKEN, encoding="utf-8")

SECRET_KEY_RE = re.compile(r"(password|passwd|pwd|secret|token|api[_-]?key|otp|pin|cvv|ssn|credential)", re.I)

SAFE_APPS = {
    "chrome": "chrome",
    "edge": "msedge",
    "vscode": "code",
    "notepad": "notepad",
    "calculator": "calc",
    "explorer": "explorer",
    "terminal": "wt",
}

def init_db() -> None:
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """CREATE TABLE IF NOT EXISTS memories (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )"""
        )
        conn.commit()

init_db()

app = FastAPI(title="JARVIS Windows 11 Bridge")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

def verify_token(x_jarvis_token: Optional[str]) -> None:
    if not x_jarvis_token or not secrets.compare_digest(x_jarvis_token.strip(), PAIRING_TOKEN):
        raise HTTPException(status_code=401, detail="Invalid or missing X-Jarvis-Token header.")

def resolve_safe_path(rel_path: str) -> Path:
    target = (WORKSPACE_ROOT / rel_path.lstrip("/\\\\")).resolve()
    if WORKSPACE_ROOT not in target.parents and target != WORKSPACE_ROOT:
        raise HTTPException(status_code=403, detail="Path escapes JARVIS workspace root.")
    return target

class MemoryInput(BaseModel):
    key: str
    value: str

class ActionInput(BaseModel):
    action: str
    payload: Dict[str, Any] = {}
    confirmed: bool = False

@app.get("/health")
def health():
    return {
        "status": "online",
        "platform": "windows-11-bridge",
        "workspace": str(WORKSPACE_ROOT),
        "sqlite_path": str(DB_PATH),
    }

@app.get("/stats")
def stats(x_jarvis_token: Optional[str] = Header(default=None)):
    verify_token(x_jarvis_token)
    mem = psutil.virtual_memory()
    batt = psutil.sensors_battery()
    return {
        "cpu_percent": psutil.cpu_percent(interval=0.1),
        "cpu_cores": psutil.cpu_count(logical=True),
        "ram_used_gb": round(mem.used / (1024 ** 3), 2),
        "ram_total_gb": round(mem.total / (1024 ** 3), 2),
        "ram_percent": mem.percent,
        "battery_percent": batt.percent if batt else None,
        "battery_plugged": batt.power_plugged if batt else None,
        "time_iso": datetime.now().isoformat(),
    }

@app.get("/memories")
def list_memories(q: str = "", x_jarvis_token: Optional[str] = Header(default=None)):
    verify_token(x_jarvis_token)
    with sqlite3.connect(DB_PATH) as conn:
        if q.strip():
            like = f"%{q.strip()}%"
            rows = conn.execute(
                "SELECT key, value, updated_at FROM memories WHERE key LIKE ? OR value LIKE ? ORDER BY updated_at DESC",
                (like, like),
            ).fetchall()
        else:
            rows = conn.execute("SELECT key, value, updated_at FROM memories ORDER BY updated_at DESC").fetchall()
    return {"memories": [{"key": r[0], "value": r[1], "updated_at": r[2]} for r in rows]}

@app.post("/memories")
def save_memory(item: MemoryInput, x_jarvis_token: Optional[str] = Header(default=None)):
    verify_token(x_jarvis_token)
    if SECRET_KEY_RE.search(item.key) or SECRET_KEY_RE.search(item.value):
        raise HTTPException(status_code=400, detail="Refused to store potential credential or secret in plain text.")
    now = datetime.now().isoformat()
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            "INSERT INTO memories (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
            (item.key.strip()[:120], item.value.strip()[:2000], now),
        )
        conn.commit()
    return {"ok": True, "key": item.key, "updated_at": now}

@app.delete("/memories/{key}")
def delete_memory(key: str, x_jarvis_token: Optional[str] = Header(default=None)):
    verify_token(x_jarvis_token)
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("DELETE FROM memories WHERE key = ?", (key,))
        conn.commit()
    return {"ok": True, "deleted": key}

@app.post("/screenshot")
def take_screenshot(x_jarvis_token: Optional[str] = Header(default=None)):
    verify_token(x_jarvis_token)
    with mss.mss() as sct:
        shot = sct.grab(sct.monitors[1])
        img = Image.frombytes("RGB", shot.size, shot.bgra, "raw", "BGRX")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
    return {"mimeType": "image/png", "dataBase64": base64.b64encode(buf.getvalue()).decode("ascii")}

@app.post("/execute")
def execute_action(req: ActionInput, x_jarvis_token: Optional[str] = Header(default=None)):
    verify_token(x_jarvis_token)
    action = req.action.strip().lower()
    payload = req.payload or {}

    if action == "open_app":
        name = str(payload.get("app", "")).lower().strip()
        cmd = SAFE_APPS.get(name)
        if not cmd:
            raise HTTPException(status_code=400, detail=f"App '{name}' is not in safe allowlist.")
        subprocess.Popen([cmd], shell=True)
        return {"ok": True, "detail": f"Opened {name}"}

    if action == "close_app":
        if not req.confirmed:
            raise HTTPException(status_code=409, detail="Confirmation required to close applications.")
        name = str(payload.get("process", "")).strip()
        if not name.endswith(".exe"):
            name = f"{name}.exe"
        subprocess.run(["taskkill", "/IM", name, "/F"], check=False)
        return {"ok": True, "detail": f"Requested close for {name}"}

    if action == "open_url":
        url = str(payload.get("url", "")).strip()
        if not url.startswith(("https://", "http://", "vscode://")):
            raise HTTPException(status_code=400, detail="Only http/https/vscode URLs are allowed.")
        webbrowser.open(url)
        return {"ok": True, "detail": f"Opened {url}"}

    if action == "volume_set":
        level = max(0, min(100, int(payload.get("level", 50))))
        if pyautogui is None:
            raise HTTPException(status_code=501, detail="PyAutoGUI unavailable for volume keys.")
        for _ in range(50):
            pyautogui.press("volumedown")
        for _ in range(level // 2):
            pyautogui.press("volumeup")
        return {"ok": True, "detail": f"Set volume approximately to {level}%"}

    if action == "list_files":
        rel = str(payload.get("path", ""))
        folder = resolve_safe_path(rel)
        items: List[Dict[str, Any]] = []
        for entry in folder.iterdir():
            items.append({
                "name": entry.name,
                "kind": "directory" if entry.is_dir() else "file",
                "size": entry.stat().st_size if entry.is_file() else 0,
            })
        return {"ok": True, "items": items}

    if action == "move_file":
        if not req.confirmed:
            raise HTTPException(status_code=409, detail="Confirmation required to move files.")
        src = resolve_safe_path(str(payload.get("src", "")))
        dst = resolve_safe_path(str(payload.get("dst", "")))
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(src), str(dst))
        return {"ok": True, "detail": f"Moved {src.name} -> {dst}"}

    if action == "list_windows":
        if gw is None:
            raise HTTPException(status_code=501, detail="pygetwindow unavailable on this system.")
        titles = [t.strip() for t in gw.getAllTitles() if t and t.strip()]
        return {"ok": True, "windows": titles[:40]}

    if action == "switch_window":
        if gw is None:
            raise HTTPException(status_code=501, detail="pygetwindow unavailable on this system.")
        query = str(payload.get("title", "")).strip().lower()
        matches = [w for w in gw.getAllWindows() if query and query in (w.title or "").lower()]
        if not matches:
            raise HTTPException(status_code=404, detail=f"No running window matched '{query}'.")
        matches[0].activate()
        return {"ok": True, "detail": f"Switched to {matches[0].title}"}

    if action == "type_text":
        if not req.confirmed:
            raise HTTPException(status_code=409, detail="Confirmation required for keyboard input.")
        if pyautogui is None:
            raise HTTPException(status_code=501, detail="PyAutoGUI not available.")
        pyautogui.write(str(payload.get("text", ""))[:500], interval=0.02)
        return {"ok": True, "detail": "Typed confirmed text."}

    raise HTTPException(status_code=400, detail=f"Unsupported action: {action}")

class BrowserStartInput(BaseModel):
    url: str = "https://www.google.com"

class BrowserActInput(BaseModel):
    action: str
    url: Optional[str] = None
    selector: Optional[str] = None
    value: Optional[str] = None
    confirmed: bool = False

@app.get("/browser/state")
def browser_state(x_jarvis_token: Optional[str] = Header(default=None)):
    verify_token(x_jarvis_token)
    return _capture_browser_state()

@app.post("/browser/start")
def browser_start(req: BrowserStartInput, x_jarvis_token: Optional[str] = Header(default=None)):
    global _pw_runtime, _pw_browser, _pw_page
    verify_token(x_jarvis_token)
    if sync_playwright is None:
        raise HTTPException(status_code=501, detail="Playwright not installed. Re-run Start-JARVIS.bat.")
    target = req.url.strip()
    if not target.startswith(("https://", "http://")):
        target = "https://www.google.com"
    if _pw_runtime is None:
        _pw_runtime = sync_playwright().start()
    if _pw_browser is None or not _pw_browser.is_connected():
        _pw_browser = _pw_runtime.chromium.launch(headless=False)
    if _pw_page is None or _pw_page.is_closed():
        _pw_page = _pw_browser.new_page(viewport={"width": 1280, "height": 800})
    _pw_page.goto(target, wait_until="domcontentloaded", timeout=20000)
    return _capture_browser_state()

@app.post("/browser/act")
def browser_act(req: BrowserActInput, x_jarvis_token: Optional[str] = Header(default=None)):
    global _pw_browser, _pw_page
    verify_token(x_jarvis_token)
    if _pw_page is None or _pw_page.is_closed():
        raise HTTPException(status_code=400, detail="Browser session is not open. Start it first.")
    act = req.action.strip().lower()
    if act == "goto":
        url = (req.url or "").strip()
        if not url.startswith(("https://", "http://")):
            raise HTTPException(status_code=400, detail="Only http/https URLs are allowed.")
        _pw_page.goto(url, wait_until="domcontentloaded", timeout=20000)
    elif act == "click":
        if not req.selector:
            raise HTTPException(status_code=400, detail="Selector required for click.")
        _pw_page.locator(req.selector).first.click(timeout=8000)
        _pw_page.wait_for_load_state("domcontentloaded", timeout=8000)
    elif act == "fill":
        if not req.selector:
            raise HTTPException(status_code=400, detail="Selector required for fill.")
        _pw_page.locator(req.selector).first.fill(req.value or "", timeout=8000)
    elif act == "press":
        key = (req.value or "Enter").strip()
        _pw_page.keyboard.press(key)
        _pw_page.wait_for_timeout(800)
    elif act == "scroll":
        _pw_page.mouse.wheel(0, 600)
        _pw_page.wait_for_timeout(400)
    elif act == "back":
        _pw_page.go_back(wait_until="domcontentloaded", timeout=10000)
    elif act == "close":
        if _pw_browser is not None:
            _pw_browser.close()
        _pw_browser = None
        _pw_page = None
        return {"open": False}
    else:
        raise HTTPException(status_code=400, detail=f"Unsupported browser action: {act}")
    return _capture_browser_state()

if __name__ == "__main__":
    import uvicorn
    try:
        subprocess.run(["clip"], input=PAIRING_TOKEN.encode("utf-8"), check=False)
        copied_note = " (copied to clipboard!)"
    except Exception:
        copied_note = ""
    print("=" * 60)
    print("J.A.R.V.I.S. Windows 11 Bridge Ready")
    print(f"URL:           http://{HOST}:{PORT}")
    print(f"Workspace:     {WORKSPACE_ROOT}")
    print(f"SQLite DB:     {DB_PATH}")
    print(f"Pairing Token: {PAIRING_TOKEN}{copied_note}")
    print("=" * 60)
    uvicorn.run(app, host=HOST, port=PORT)
`;

  const readmeMd = `# J.A.R.V.I.S. Windows 11 Local Bridge

Why is this small local file needed? Because Windows and Chrome/Edge block any website from directly controlling your laptop's OS, apps, volume, keyboard, mouse, or SQLite files without a local companion process you choose to run.

1. Install **Python 3.11+** on Windows 11 (check **Add Python to PATH** during install).
2. Place \`jarvis_windows_agent.py\`, \`requirements.txt\`, and \`Start-JARVIS.bat\` in a folder.
3. Double-click \`Start-JARVIS.bat\` — it automatically creates a \`.venv\`, installs dependencies, starts the local bridge on \`http://127.0.0.1:8765\`, and copies your **Pairing Token** to your clipboard.
4. Paste the token into **Desktop -> Windows 11 Bridge** and click **Connect & Refresh Telemetry**.
5. Persistent SQLite memory is stored locally on your laptop at \`%USERPROFILE%\\.jarvis\\jarvis_memory.db\` with automatic secret rejection.
`;

  return { agentPy, requirementsTxt, startBat, readmeMd };
}
