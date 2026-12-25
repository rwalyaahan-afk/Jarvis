"""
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
        text_snippet = _pw_page.evaluate("() => (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 1800)")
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
    target = (WORKSPACE_ROOT / rel_path.lstrip("/\\")).resolve()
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
