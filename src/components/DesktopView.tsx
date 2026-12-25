import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Code2,
  Copy,
  Database,
  Download,
  ExternalLink,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  Globe,
  Laptop,
  Loader2,
  MessageCircle,
  Play,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  LAPTOP_PERMISSIONS,
  buildSafeWhatsAppUrl,
  buildSearchUrl,
  buildVsCodeUri,
  buildWindowsAgentFiles,
  detectSensitiveSecret,
  filterLocalEntries,
  sanitizeFileName,
  type DesktopPlanStep,
  type DesktopTaskPlan,
  type LocalFileEntry,
  type PermissionGrantStatus,
  type PermissionId,
} from '../../shared/desktop';
import type { SystemStatsSnapshot } from '../../shared/types';

type DesktopSubTab = 'control' | 'files' | 'bridge' | 'permissions';

interface DesktopViewProps {
  permissions: Record<PermissionId, PermissionGrantStatus>;
  systemStats: SystemStatsSnapshot;
  bridgeUrl: string;
  bridgeToken: string;
  bridgeConnected: boolean;
  initialSubTab?: DesktopSubTab;
  onChangeBridgeConfig: (url: string, token: string) => void;
  onTestBridge: () => Promise<boolean>;
  onRequestPermission: (id: PermissionId) => Promise<void>;
  onOpenPermissionsModal: () => void;
  onToast: (title: string, detail: string) => void;
}

interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
}

interface BridgeStats {
  cpu_percent: number;
  cpu_cores: number;
  ram_used_gb: number;
  ram_total_gb: number;
  ram_percent: number;
  battery_percent: number | null;
  battery_plugged: boolean | null;
  time_iso: string;
}

interface BridgeMemory {
  key: string;
  value: string;
  updated_at: string;
}

function downloadTextFile(filename: string, content: string, mime = 'text/plain') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function openExternalSafe(url: string) {
  if (!/^(https?:\/\/|vscode:\/\/)/i.test(url)) return;
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function DesktopView({
  permissions,
  systemStats,
  bridgeUrl,
  bridgeToken,
  bridgeConnected,
  initialSubTab,
  onChangeBridgeConfig,
  onTestBridge,
  onRequestPermission,
  onOpenPermissionsModal,
  onToast,
}: DesktopViewProps) {
  const [subTab, setSubTab] = useState<DesktopSubTab>(initialSubTab ?? 'control');

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  // Task Planner + Confirmation Queue
  const [commandInput, setCommandInput] = useState('');
  const [planning, setPlanning] = useState(false);
  const [plan, setPlan] = useState<DesktopTaskPlan | null>(null);
  const [pendingConfirmStep, setPendingConfirmStep] = useState<DesktopPlanStep | null>(null);
  const [executedStepIds, setExecutedStepIds] = useState<string[]>([]);
  const [lastScreenshotUrl, setLastScreenshotUrl] = useState<string | null>(null);

  // Quick Automations
  const [webQuery, setWebQuery] = useState('');
  const [webEngine, setWebEngine] = useState<'google' | 'youtube' | 'github'>('google');
  const [vsPath, setVsPath] = useState('C:\\Users\\You\\Documents\\JARVIS');
  const [waPhone, setWaPhone] = useState('');
  const [waDraft, setWaDraft] = useState('');

  // Local Files (File System Access API)
  const [rootDir, setRootDir] = useState<FileSystemDirectoryHandle | null>(null);
  const [fileEntries, setFileEntries] = useState<LocalFileEntry[]>([]);
  const [fileSearch, setFileSearch] = useState('');
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    path: string;
    content: string;
  } | null>(null);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFileName, setNewFileName] = useState('');
  const [renameTarget, setRenameTarget] = useState('');
  const [moveDestFolder, setMoveDestFolder] = useState('');
  const [filesBusy, setFilesBusy] = useState(false);
  const [confirmDeleteName, setConfirmDeleteName] = useState<string | null>(null);

  // Windows 11 Bridge state
  const [bridgeStats, setBridgeStats] = useState<BridgeStats | null>(null);
  const [bridgeMemories, setBridgeMemories] = useState<BridgeMemory[]>([]);
  const [bridgeMemSearch, setBridgeMemSearch] = useState('');
  const [bridgeMemKey, setBridgeMemKey] = useState('');
  const [bridgeMemVal, setBridgeMemVal] = useState('');
  const [bridgeVolume, setBridgeVolume] = useState(50);
  const [bridgeBusy, setBridgeBusy] = useState(false);
  const [bridgeAppName, setBridgeAppName] = useState('vscode');
  const [closeProcessName, setCloseProcessName] = useState('');

  // Autonomous Browser Operator (Playwright on Windows 11 Bridge + Gemini step loop)
  const [operatorGoal, setOperatorGoal] = useState('');
  const [operatorStartUrl, setOperatorStartUrl] = useState('https://www.google.com');
  const [operatorBusy, setOperatorBusy] = useState(false);
  const [operatorShot, setOperatorShot] = useState<string | null>(null);
  const [operatorLog, setOperatorLog] = useState<string[]>([]);
  const [operatorPending, setOperatorPending] = useState<{
    action: string;
    url?: string;
    selector?: string;
    value?: string;
    summary: string;
  } | null>(null);

  const bridgeFetch = useCallback(
    async (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (bridgeToken.trim()) headers.set('X-Jarvis-Token', bridgeToken.trim());
      if (typeof init.body === 'string' && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(`${bridgeUrl.replace(/\/$/, '')}${path}`, { ...init, headers });
    },
    [bridgeToken, bridgeUrl]
  );

  const scanDirectory = useCallback(async (handle: FileSystemDirectoryHandle) => {
    setFilesBusy(true);
    try {
      const out: LocalFileEntry[] = [];
      const walk = async (dir: FileSystemDirectoryHandle, prefix: string, depth: number) => {
        if (depth > 2 || out.length > 250) return;
        const iter = (dir as unknown as {
          entries: () => AsyncIterable<[string, FileSystemHandle]>;
        }).entries();
        for await (const [name, entry] of iter) {
          const rel = prefix ? `${prefix}/${name}` : name;
          if (entry.kind === 'file') {
            const fh = entry as FileSystemFileHandle;
            const file = await fh.getFile().catch(() => null);
            out.push({
              path: rel,
              name,
              kind: 'file',
              size: file?.size,
              lastModified: file?.lastModified,
            });
          } else {
            out.push({ path: rel, name, kind: 'directory' });
            await walk(entry as FileSystemDirectoryHandle, rel, depth + 1);
          }
          if (out.length > 250) break;
        }
      };
      await walk(handle, '', 0);
      out.sort((a, b) => (a.kind === b.kind ? a.path.localeCompare(b.path) : a.kind === 'directory' ? -1 : 1));
      setFileEntries(out);
    } finally {
      setFilesBusy(false);
    }
  }, []);

  const handlePickFolder = async () => {
    const win = window as DirectoryPickerWindow;
    if (!win.showDirectoryPicker) {
      onToast(
        'Browser Notice',
        'Direct folder control requires Chrome or Edge on Windows 11. You can still use the Local Bridge.'
      );
      return;
    }
    try {
      const handle = await win.showDirectoryPicker({ mode: 'readwrite' });
      setRootDir(handle);
      setSelectedFile(null);
      await scanDirectory(handle);
      onToast('Folder Linked', `Connected to "${handle.name}".`);
    } catch {
      // User cancelled picker
    }
  };

  const getFileHandleByPath = useCallback(
    async (relPath: string): Promise<{ parent: FileSystemDirectoryHandle; name: string }> => {
      if (!rootDir) throw new Error('No folder linked.');
      const parts = relPath.split('/').filter(Boolean);
      const name = parts.pop()!;
      let current = rootDir;
      for (const seg of parts) {
        current = await current.getDirectoryHandle(seg);
      }
      return { parent: current, name };
    },
    [rootDir]
  );

  const handleOpenLocalFile = async (entry: LocalFileEntry) => {
    if (!rootDir || entry.kind !== 'file') return;
    try {
      const { parent, name } = await getFileHandleByPath(entry.path);
      const fh = await parent.getFileHandle(name);
      const file = await fh.getFile();
      if (file.size > 400_000) {
        onToast('Large File', 'Preview is limited to text files under 400 KB.');
        return;
      }
      const content = await file.text();
      setSelectedFile({ name, path: entry.path, content });
      setRenameTarget(name);
    } catch (err) {
      onToast('File Error', err instanceof Error ? err.message : 'Unable to read file.');
    }
  };

  const handleSaveLocalFile = async () => {
    if (!rootDir || !selectedFile) return;
    try {
      const { parent, name } = await getFileHandleByPath(selectedFile.path);
      const fh = await parent.getFileHandle(name, { create: true });
      const writable = await fh.createWritable();
      await writable.write(selectedFile.content);
      await writable.close();
      await scanDirectory(rootDir);
      onToast('Saved', `Updated ${selectedFile.name}.`);
    } catch (err) {
      onToast('Save Failed', err instanceof Error ? err.message : 'Could not save file.');
    }
  };

  const handleCreateFolder = async () => {
    if (!rootDir || !newFolderName.trim()) return;
    const safe = sanitizeFileName(newFolderName);
    await rootDir.getDirectoryHandle(safe, { create: true });
    setNewFolderName('');
    await scanDirectory(rootDir);
    onToast('Folder Created', safe);
  };

  const handleCreateFile = async () => {
    if (!rootDir || !newFileName.trim()) return;
    const safe = sanitizeFileName(newFileName);
    const fh = await rootDir.getFileHandle(safe, { create: true });
    const writable = await fh.createWritable();
    await writable.write('');
    await writable.close();
    setNewFileName('');
    await scanDirectory(rootDir);
    setSelectedFile({ name: safe, path: safe, content: '' });
    setRenameTarget(safe);
    onToast('File Created', safe);
  };

  const handleCopyFile = async () => {
    if (!rootDir || !selectedFile) return;
    const copyName = sanitizeFileName(`copy_of_${selectedFile.name}`);
    const fh = await rootDir.getFileHandle(copyName, { create: true });
    const writable = await fh.createWritable();
    await writable.write(selectedFile.content);
    await writable.close();
    await scanDirectory(rootDir);
    onToast('File Copied', `Created ${copyName}`);
  };

  const handleRenameOrMoveFile = async (mode: 'rename' | 'move') => {
    if (!rootDir || !selectedFile) return;
    try {
      const { parent, name } = await getFileHandleByPath(selectedFile.path);
      const targetName = mode === 'rename' ? sanitizeFileName(renameTarget) : name;
      const targetDir =
        mode === 'move' && moveDestFolder.trim()
          ? await rootDir.getDirectoryHandle(sanitizeFileName(moveDestFolder), { create: true })
          : parent;
      const newHandle = await targetDir.getFileHandle(targetName, { create: true });
      const writable = await newHandle.createWritable();
      await writable.write(selectedFile.content);
      await writable.close();
      await parent.removeEntry(name);
      await scanDirectory(rootDir);
      const newPath =
        mode === 'move' && moveDestFolder.trim()
          ? `${sanitizeFileName(moveDestFolder)}/${targetName}`
          : targetName;
      setSelectedFile({ name: targetName, path: newPath, content: selectedFile.content });
      setMoveDestFolder('');
      onToast(mode === 'rename' ? 'Renamed' : 'Moved', `${name} → ${newPath}`);
    } catch (err) {
      onToast('Operation Failed', err instanceof Error ? err.message : 'Unable to modify file.');
    }
  };

  const handleDeleteLocalFile = async () => {
    if (!rootDir || !selectedFile) return;
    try {
      const { parent, name } = await getFileHandleByPath(selectedFile.path);
      await parent.removeEntry(name);
      setSelectedFile(null);
      setConfirmDeleteName(null);
      await scanDirectory(rootDir);
      onToast('Deleted', `Removed ${name}`);
    } catch (err) {
      onToast('Delete Failed', err instanceof Error ? err.message : 'Could not delete file.');
    }
  };

  const handleTakeScreenshot = async () => {
    try {
      if (bridgeConnected) {
        const res = await bridgeFetch('/screenshot', { method: 'POST' });
        if (res.ok) {
          const data = (await res.json()) as { dataBase64: string; mimeType: string };
          const url = `data:${data.mimeType};base64,${data.dataBase64}`;
          setLastScreenshotUrl(url);
          onToast('Screenshot Captured', 'Captured natively via Windows 11 Bridge.');
          return;
        }
      }
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const video = document.createElement('video');
      video.srcObject = stream;
      await video.play();
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      canvas.getContext('2d')?.drawImage(video, 0, 0);
      stream.getTracks().forEach((t) => t.stop());
      const dataUrl = canvas.toDataURL('image/png');
      setLastScreenshotUrl(dataUrl);
      onToast('Screenshot Captured', 'Ready to view or download.');
    } catch {
      onToast('Screen Capture Cancelled', 'Permission is required to capture screenshots.');
    }
  };

  const handlePlanCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = commandInput.trim();
    if (!cmd || planning) return;
    setPlanning(true);
    setExecutedStepIds([]);
    try {
      const granted = Object.entries(permissions)
        .filter(([, v]) => v === 'granted')
        .map(([k]) => k);
      const res = await fetch('/api/desktop/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          command: cmd,
          grantedPermissions: granted,
          localFiles: fileEntries.slice(0, 25).map((f) => f.path),
        }),
      });
      const data = (await res.json()) as DesktopTaskPlan & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not generate task plan.');
      setPlan(data);
    } catch (err) {
      onToast('Planner Notice', err instanceof Error ? err.message : 'Planning failed.');
    } finally {
      setPlanning(false);
    }
  };

  const executeStep = async (step: DesktopPlanStep, confirmed: boolean) => {
    if (step.safety === 'blocked') {
      onToast('Blocked for Safety', 'JARVIS refuses to handle passwords or sensitive secrets.');
      return;
    }
    if (step.safety === 'needs_confirmation' && !confirmed) {
      setPendingConfirmStep(step);
      return;
    }

    try {
      if (step.tool === 'screenshot') {
        await handleTakeScreenshot();
      } else if (step.targetUrl) {
        openExternalSafe(step.targetUrl);
        onToast('Action Executed', step.title);
      } else if (step.bridgeAction && bridgeConnected) {
        const res = await bridgeFetch('/execute', {
          method: 'POST',
          body: JSON.stringify({
            action: step.bridgeAction,
            payload: step.bridgePayload ?? {},
            confirmed,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as { detail?: string; error?: string };
        if (!res.ok) throw new Error(data.detail || data.error || 'Bridge rejected action.');
        onToast('Windows 11 Action Done', data.detail || step.title);
      } else if (step.tool === 'list_files') {
        setSubTab('files');
        onToast('Opened Files', 'Link a folder to browse local files.');
      } else {
        onToast('Manual Step', step.detail || 'Connect Windows 11 Bridge for native execution.');
      }
      setExecutedStepIds((prev) => Array.from(new Set([...prev, step.id])));
      setPendingConfirmStep(null);
    } catch (err) {
      onToast('Execution Notice', err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const refreshBridgeData = async () => {
    setBridgeBusy(true);
    try {
      const ok = await onTestBridge();
      if (!ok) {
        onToast('Bridge Offline', `Start jarvis_windows_agent.py on ${bridgeUrl}`);
        return;
      }
      const [statsRes, memRes] = await Promise.all([
        bridgeFetch('/stats'),
        bridgeFetch(`/memories?q=${encodeURIComponent(bridgeMemSearch)}`),
      ]);
      if (statsRes.ok) setBridgeStats((await statsRes.json()) as BridgeStats);
      if (memRes.ok) {
        const m = (await memRes.json()) as { memories?: BridgeMemory[] };
        setBridgeMemories(m.memories ?? []);
      }
      onToast('Bridge Connected', 'Live Windows 11 telemetry & SQLite memory synced.');
    } finally {
      setBridgeBusy(false);
    }
  };

  const handleSaveBridgeMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = detectSensitiveSecret(bridgeMemKey, bridgeMemVal);
    if (check.blocked) {
      onToast('Secret Blocked', check.reason || 'Credentials cannot be saved in plain text.');
      return;
    }
    const res = await bridgeFetch('/memories', {
      method: 'POST',
      body: JSON.stringify({ key: bridgeMemKey.trim(), value: bridgeMemVal.trim() }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { detail?: string };
      onToast('SQLite Notice', err.detail || 'Failed to save memory.');
      return;
    }
    setBridgeMemKey('');
    setBridgeMemVal('');
    await refreshBridgeData();
  };

  const handleDeleteBridgeMemory = async (key: string) => {
    await bridgeFetch(`/memories/${encodeURIComponent(key)}`, { method: 'DELETE' });
    await refreshBridgeData();
  };

  const handleBridgeExec = async (action: string, payload: Record<string, unknown>, confirmed: boolean) => {
    const res = await bridgeFetch('/execute', {
      method: 'POST',
      body: JSON.stringify({ action, payload, confirmed }),
    });
    const data = (await res.json().catch(() => ({}))) as { detail?: string; error?: string };
    if (!res.ok) {
      onToast('Bridge Error', data.detail || data.error || 'Action failed.');
      return;
    }
    onToast('Executed', data.detail || action);
  };

  const runBrowserOperatorStep = async (
    goal: string,
    state: {
      url?: string;
      title?: string;
      textSnippet?: string;
      elements?: Array<{ tag?: string; selector?: string; text?: string; type?: string }>;
      screenshotBase64?: string;
    },
    history: string[]
  ) => {
    let currentState = state;
    let currentHistory = [...history];
    for (let i = 0; i < 6; i += 1) {
      if (currentState.screenshotBase64) {
        setOperatorShot(`data:image/png;base64,${currentState.screenshotBase64}`);
      }
      const planRes = await fetch('/api/desktop/browser-step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goal, pageState: currentState, history: currentHistory }),
      });
      const step = (await planRes.json()) as {
        thought?: string;
        action?: string;
        url?: string;
        selector?: string;
        value?: string;
        safety?: 'safe' | 'needs_confirmation';
        summary?: string;
        error?: string;
      };
      if (!planRes.ok) {
        throw new Error(step.error || 'Could not plan next browser step.');
      }
      const summary = step.summary || step.action || 'Step planned';
      currentHistory = [...currentHistory, `${step.action}: ${summary}`];
      setOperatorLog(currentHistory);

      if (step.action === 'done' || step.action === 'ask_user') {
        onToast(step.action === 'done' ? 'Task Complete' : 'Input Needed', summary);
        return;
      }
      if (step.safety === 'needs_confirmation') {
        setOperatorPending({
          action: step.action || 'click',
          url: step.url,
          selector: step.selector,
          value: step.value,
          summary,
        });
        onToast('Confirmation Required', 'Approve the highlighted browser action to continue.');
        return;
      }
      const actRes = await bridgeFetch('/browser/act', {
        method: 'POST',
        body: JSON.stringify({
          action: step.action,
          url: step.url,
          selector: step.selector,
          value: step.value,
          confirmed: true,
        }),
      });
      const nextState = (await actRes.json().catch(() => ({}))) as typeof currentState & { detail?: string };
      if (!actRes.ok) throw new Error(nextState.detail || 'Browser action failed.');
      currentState = nextState;
    }
    onToast('Operator Paused', 'Completed 6 steps — review the browser window to continue.');
  };

  const handleStartBrowserTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const goal = operatorGoal.trim();
    if (!goal || operatorBusy) return;
    if (!bridgeConnected) {
      setSubTab('bridge');
      onToast(
        'Connect Local Bridge',
        'Download and run desktop-agent\\Start-JARVIS.bat so JARVIS can open a real browser on your laptop.'
      );
      return;
    }
    setOperatorBusy(true);
    setOperatorPending(null);
    setOperatorLog([`Opening ${operatorStartUrl}...`]);
    try {
      const res = await bridgeFetch('/browser/start', {
        method: 'POST',
        body: JSON.stringify({ url: operatorStartUrl }),
      });
      const initial = (await res.json().catch(() => ({}))) as {
        url?: string;
        title?: string;
        textSnippet?: string;
        elements?: Array<{ tag?: string; selector?: string; text?: string; type?: string }>;
        screenshotBase64?: string;
        detail?: string;
      };
      if (!res.ok) throw new Error(initial.detail || 'Failed to launch browser.');
      await runBrowserOperatorStep(goal, initial, [`Opened ${initial.url || operatorStartUrl}`]);
    } catch (err) {
      onToast('Operator Error', err instanceof Error ? err.message : 'Browser automation failed.');
    } finally {
      setOperatorBusy(false);
    }
  };

  const handleConfirmOperatorAction = async () => {
    if (!operatorPending) return;
    const pending = operatorPending;
    setOperatorPending(null);
    setOperatorBusy(true);
    try {
      const actRes = await bridgeFetch('/browser/act', {
        method: 'POST',
        body: JSON.stringify({ ...pending, confirmed: true }),
      });
      const nextState = (await actRes.json().catch(() => ({}))) as {
        url?: string;
        title?: string;
        textSnippet?: string;
        elements?: Array<{ tag?: string; selector?: string; text?: string; type?: string }>;
        screenshotBase64?: string;
        detail?: string;
      };
      if (!actRes.ok) throw new Error(nextState.detail || 'Action rejected.');
      await runBrowserOperatorStep(operatorGoal.trim(), nextState, [
        ...operatorLog,
        `Confirmed: ${pending.summary}`,
      ]);
    } catch (err) {
      onToast('Operator Error', err instanceof Error ? err.message : 'Browser action failed.');
    } finally {
      setOperatorBusy(false);
    }
  };

  const filteredEntries = useMemo(
    () => filterLocalEntries(fileEntries, fileSearch),
    [fileEntries, fileSearch]
  );

  const agentFiles = useMemo(() => buildWindowsAgentFiles(), []);
  const grantedCount = Object.values(permissions).filter((s) => s === 'granted').length;

  return (
    <main id="main-workspace" className="mx-auto max-w-[1600px] space-y-4 px-4 py-4 lg:px-6">
      {/* Header Ribbon */}
      <div className="hud-panel flex flex-wrap items-center justify-between gap-3 rounded-md px-4 py-3">
        <div>
          <h1 className="flex items-center gap-2 font-display text-base font-bold tracking-wider text-[#00f0ff]">
            <Laptop className="h-4 w-4" />
            Windows 11 Desktop Control Center
          </h1>
          <p className="text-xs text-slate-400">
            {grantedCount}/{LAPTOP_PERMISSIONS.length} permissions active · Confirmation required before external messages, app closes, or destructive changes
          </p>
        </div>

        <nav className="flex flex-wrap items-center gap-1 rounded border border-white/15 bg-slate-950/80 p-0.5">
          {(
            [
              { id: 'control', label: 'Control & Planner' },
              { id: 'files', label: 'Files & Folders' },
              { id: 'bridge', label: 'Windows 11 Bridge' },
              { id: 'permissions', label: 'Permissions' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              aria-pressed={subTab === t.id}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                subTab === t.id
                  ? 'bg-[#00f0ff] font-semibold text-[#060a0f]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Confirmation Gate Modal */}
      {pendingConfirmStep && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border border-amber-400/50 bg-[#060b14] p-5 shadow-2xl">
            <div className="flex items-center gap-2 text-amber-300">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="font-display text-sm font-bold tracking-wide">
                Confirm Intended Action
              </h3>
            </div>
            <p className="mt-2 text-sm font-semibold text-white">{pendingConfirmStep.title}</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              {pendingConfirmStep.detail}
            </p>
            {pendingConfirmStep.targetUrl && (
              <p className="mt-2 break-all rounded border border-white/10 bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-[#00f0ff]">
                {pendingConfirmStep.targetUrl}
              </p>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingConfirmStep(null)}
                className="rounded border border-white/15 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => executeStep(pendingConfirmStep, true).catch(() => {})}
                className="rounded bg-[#ffb020] px-4 py-1.5 text-xs font-semibold text-[#060a0f] hover:bg-amber-300"
              >
                Confirm & Execute
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 1: CONTROL & PLANNER */}
      {subTab === 'control' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            <div className="hud-panel space-y-3 rounded-md p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-semibold tracking-wider text-[#00f0ff]">
                    Natural-Language Task Planner
                  </h2>
                  <p className="text-xs text-slate-400">
                    Breaks complex laptop commands into safe, confirmation-gated steps using Gemini
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleTakeScreenshot().catch(() => {})}
                  className="inline-flex items-center gap-1.5 rounded border border-[#00f0ff]/40 bg-[#00f0ff]/10 px-3 py-1.5 text-xs font-medium text-[#00f0ff] hover:bg-[#00f0ff]/20"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Screenshot
                </button>
              </div>

              <form onSubmit={handlePlanCommand} className="flex gap-2">
                <input
                  type="text"
                  value={commandInput}
                  onChange={(e) => setCommandInput(e.target.value)}
                  placeholder="e.g. Open VS Code to my project, take a screenshot, and draft a WhatsApp update..."
                  className="flex-1 rounded border border-white/15 bg-slate-950/80 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#00f0ff] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={planning || !commandInput.trim()}
                  className="inline-flex items-center gap-1.5 rounded bg-[#00f0ff] px-4 py-2 text-xs font-semibold text-[#060a0f] hover:bg-cyan-300 disabled:opacity-50"
                >
                  {planning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Plan'}
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                  Examples:
                </span>
                {[
                  'Open VS Code to my project and check battery',
                  'Take a screenshot of my screen',
                  'Organize my Downloads folder by file type',
                  'Draft a WhatsApp message saying I will be 10 minutes late',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setCommandInput(sample)}
                    className="rounded border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-slate-300 transition-colors hover:border-[#00f0ff]/40 hover:text-[#00f0ff]"
                  >
                    {sample}
                  </button>
                ))}
              </div>

              {plan && (
                <div className="space-y-2.5 rounded border border-white/10 bg-slate-950/70 p-3">
                  <p className="text-xs text-slate-200">{plan.summary}</p>
                  {plan.clarifyingQuestion && (
                    <div className="rounded border border-amber-400/35 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
                      Clarification needed: {plan.clarifyingQuestion}
                    </div>
                  )}
                  <div className="space-y-2">
                    {plan.steps.map((step) => {
                      const done = executedStepIds.includes(step.id);
                      return (
                        <div
                          key={step.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded border border-white/10 bg-white/5 p-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-semibold text-white">{step.title}</span>
                              <span className="font-mono text-[10px] text-slate-400">{step.tool}</span>
                              <span
                                className={`rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase ${
                                  step.safety === 'safe'
                                    ? 'border-emerald-400/35 text-emerald-300'
                                    : step.safety === 'blocked'
                                      ? 'border-rose-400/40 text-rose-300'
                                      : 'border-amber-400/40 text-amber-300'
                                }`}
                              >
                                {step.safety.replace('_', ' ')}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-400">{step.detail}</p>
                          </div>
                          <button
                            type="button"
                            disabled={step.safety === 'blocked'}
                            onClick={() => executeStep(step, false).catch(() => {})}
                            className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold disabled:opacity-40 ${
                              done
                                ? 'border border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                                : step.safety === 'needs_confirmation'
                                  ? 'bg-[#ffb020] text-[#060a0f] hover:bg-amber-300'
                                  : 'bg-[#00f0ff] text-[#060a0f] hover:bg-cyan-300'
                            }`}
                          >
                            {done ? (
                              <>
                                <CheckCircle2 className="h-3 w-3" /> Done
                              </>
                            ) : (
                              <>
                                <Play className="h-3 w-3" />{' '}
                                {step.safety === 'needs_confirmation' ? 'Review' : 'Run'}
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {lastScreenshotUrl && (
                <div className="space-y-2 rounded border border-white/15 bg-slate-950/70 p-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-[#00f0ff]">Latest Screenshot</span>
                    <div className="flex items-center gap-2">
                      <a
                        href={lastScreenshotUrl}
                        download={`jarvis-screenshot-${Date.now()}.png`}
                        className="inline-flex items-center gap-1 text-[11px] text-emerald-300 hover:underline"
                      >
                        <Download className="h-3 w-3" /> Save PNG
                      </a>
                      <button
                        type="button"
                        onClick={() => setLastScreenshotUrl(null)}
                        className="text-slate-400 hover:text-white"
                        aria-label="Dismiss screenshot preview"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <img
                    src={lastScreenshotUrl}
                    alt="Captured screen preview"
                    className="max-h-64 w-full rounded border border-white/10 object-contain"
                  />
                </div>
              )}
            </div>

            {/* Autonomous Browser Operator (Real Chromium via Windows 11 Bridge) */}
            <div className="hud-panel space-y-3 rounded-md p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 font-display text-sm font-semibold tracking-wider text-[#ffb020]">
                    <Globe className="h-4 w-4" />
                    Autonomous Browser Operator
                  </h3>
                  <p className="text-xs text-slate-400">
                    Launches a real visible Chromium window via your Windows 11 Bridge, reads pages, clicks &amp; types step by step, and pauses before sending or submitting
                  </p>
                </div>
                <span
                  className={`font-mono text-[10px] uppercase ${
                    bridgeConnected ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                >
                  {bridgeConnected ? '● READY' : '○ NEEDS BRIDGE'}
                </span>
              </div>

              <form onSubmit={handleStartBrowserTask} className="space-y-2">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_2fr_auto]">
                  <input
                    type="url"
                    value={operatorStartUrl}
                    onChange={(e) => setOperatorStartUrl(e.target.value)}
                    placeholder="https://www.google.com"
                    className="rounded border border-white/15 bg-slate-950/80 px-2.5 py-2 font-mono text-[11px] text-slate-100 focus:border-[#00f0ff] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={operatorGoal}
                    onChange={(e) => setOperatorGoal(e.target.value)}
                    placeholder="e.g. Search Wikipedia for Iron Man and summarize the intro..."
                    className="rounded border border-white/15 bg-slate-950/80 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#00f0ff] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={operatorBusy || !operatorGoal.trim()}
                    className="inline-flex items-center justify-center gap-1.5 rounded bg-[#ffb020] px-4 py-2 text-xs font-semibold text-[#060a0f] hover:bg-amber-300 disabled:opacity-45 whitespace-nowrap"
                  >
                    {operatorBusy ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Running...
                      </>
                    ) : bridgeConnected ? (
                      'Launch & Run'
                    ) : (
                      'Set Up Bridge'
                    )}
                  </button>
                </div>
              </form>

              {operatorPending && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-400/50 bg-amber-950/35 px-3 py-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-amber-200">Approval Required</p>
                    <p className="text-slate-200">{operatorPending.summary}</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setOperatorPending(null)}
                      className="rounded border border-white/20 px-2.5 py-1 text-[11px] text-slate-200"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConfirmOperatorAction().catch(() => {})}
                      className="rounded bg-[#ffb020] px-3 py-1 text-[11px] font-semibold text-[#060a0f]"
                    >
                      Confirm & Execute
                    </button>
                  </div>
                </div>
              )}

              {operatorLog.length > 0 && (
                <ol className="max-h-28 space-y-1 overflow-y-auto rounded border border-white/10 bg-slate-950/70 p-2.5 font-mono text-[11px] text-slate-300">
                  {operatorLog.map((line, i) => (
                    <li key={i}>
                      {i + 1}. {line}
                    </li>
                  ))}
                </ol>
              )}

              {operatorShot && (
                <img
                  src={operatorShot}
                  alt="Live Chromium browser view from Windows 11 Bridge"
                  className="max-h-56 w-full rounded border border-white/10 object-contain"
                />
              )}
            </div>

            <div className="hud-panel space-y-2.5 rounded-md p-4">
              <h3 className="flex items-center gap-2 font-display text-xs font-semibold tracking-wider text-slate-200">
                <ShieldCheck className="h-4 w-4 text-emerald-300" />
                Safety & Confirmation Policy
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-[11px]">
                <div className="rounded border border-emerald-400/20 bg-emerald-950/20 p-2.5">
                  <p className="font-semibold text-emerald-300">Runs Directly</p>
                  <p className="mt-0.5 text-slate-400">
                    Reading CPU/RAM/battery, time/date, web searches, screenshots, and listing files you granted.
                  </p>
                </div>
                <div className="rounded border border-amber-400/25 bg-amber-950/20 p-2.5">
                  <p className="font-semibold text-amber-200">Asks First</p>
                  <p className="mt-0.5 text-slate-400">
                    WhatsApp drafts, closing apps, moving/deleting files, and any keyboard or mouse automation.
                  </p>
                </div>
                <div className="rounded border border-rose-400/25 bg-rose-950/20 p-2.5">
                  <p className="font-semibold text-rose-300">Always Blocked</p>
                  <p className="mt-0.5 text-slate-400">
                    Saving passwords, OTPs, API keys, card numbers, or sending messages without your click.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Quick Automations Column */}
          <div className="space-y-4">
            <div className="hud-panel space-y-3 rounded-md p-4">
              <h2 className="font-display text-sm font-semibold tracking-wider text-[#ffb020]">
                App & Web Automations
              </h2>

              {/* Web Search */}
              <div className="space-y-1.5 rounded border border-white/10 bg-slate-950/60 p-3">
                <p className="text-[11px] font-medium text-slate-300">Search Browser</p>
                <div className="flex gap-1.5">
                  <select
                    value={webEngine}
                    onChange={(e) => setWebEngine(e.target.value as 'google' | 'youtube' | 'github')}
                    className="rounded border border-white/15 bg-slate-900 px-2 py-1.5 text-xs text-slate-200"
                  >
                    <option value="google">Google</option>
                    <option value="youtube">YouTube</option>
                    <option value="github">GitHub</option>
                  </select>
                  <input
                    type="text"
                    value={webQuery}
                    onChange={(e) => setWebQuery(e.target.value)}
                    placeholder="Search query..."
                    className="min-w-0 flex-1 rounded border border-white/15 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => openExternalSafe(buildSearchUrl(webQuery, webEngine))}
                    className="inline-flex items-center gap-1 rounded bg-[#00f0ff] px-2.5 py-1.5 text-xs font-semibold text-[#060a0f]"
                  >
                    <ExternalLink className="h-3 w-3" /> Go
                  </button>
                </div>
              </div>

              {/* Open VS Code */}
              <div className="space-y-1.5 rounded border border-white/10 bg-slate-950/60 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
                  <Code2 className="h-3.5 w-3.5 text-[#00f0ff]" /> Open VS Code Project
                </p>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={vsPath}
                    onChange={(e) => setVsPath(e.target.value)}
                    className="min-w-0 flex-1 rounded border border-white/15 bg-slate-950 px-2.5 py-1.5 font-mono text-[11px] text-slate-100 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const uri = buildVsCodeUri(vsPath);
                      if (!uri) {
                        onToast('Invalid Path', 'Enter a valid project folder path.');
                        return;
                      }
                      openExternalSafe(uri);
                      onToast('Launching VS Code', vsPath);
                    }}
                    className="rounded border border-[#00f0ff]/40 bg-[#00f0ff]/10 px-2.5 py-1.5 text-xs font-medium text-[#00f0ff] hover:bg-[#00f0ff]/20"
                  >
                    Open
                  </button>
                </div>
              </div>

              {/* WhatsApp Web Draft (Strict Confirmation Required) */}
              <div className="space-y-1.5 rounded border border-amber-400/25 bg-slate-950/60 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-medium text-amber-200">
                  <MessageCircle className="h-3.5 w-3.5" /> Prepare WhatsApp Web Message
                </p>
                <input
                  type="text"
                  value={waPhone}
                  onChange={(e) => setWaPhone(e.target.value)}
                  placeholder="Phone with country code (optional)"
                  className="w-full rounded border border-white/15 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={waDraft}
                  onChange={(e) => setWaDraft(e.target.value)}
                  placeholder="Draft message..."
                  className="w-full rounded border border-white/15 bg-slate-950 p-2 text-xs text-slate-100 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!waDraft.trim()}
                  onClick={() => {
                    const url = buildSafeWhatsAppUrl(waPhone, waDraft);
                    if (!url) return;
                    setPendingConfirmStep({
                      id: `wa_${Date.now()}`,
                      title: 'Open WhatsApp Web Draft',
                      tool: 'whatsapp_draft',
                      detail: `Will open WhatsApp Web with pre-filled text: "${waDraft.trim()}" (nothing is sent automatically until you press Send).`,
                      safety: 'needs_confirmation',
                      targetUrl: url,
                    });
                  }}
                  className="w-full rounded bg-[#ffb020] px-3 py-1.5 text-xs font-semibold text-[#060a0f] hover:bg-amber-300 disabled:opacity-40"
                >
                  Review & Open Draft
                </button>
              </div>

              {/* System Snapshot */}
              <div className="grid grid-cols-3 gap-2 rounded border border-white/10 bg-slate-950/60 p-2.5 font-mono text-[11px]">
                <div>
                  <span className="text-slate-500">CPU</span>
                  <p className="text-[#00f0ff]">
                    {bridgeStats
                      ? `${bridgeStats.cpu_percent}%`
                      : `${systemStats.cpuCores ?? '—'} cores`}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">RAM</span>
                  <p className="text-[#00f0ff]">
                    {bridgeStats
                      ? `${bridgeStats.ram_percent}%`
                      : systemStats.deviceMemoryGb
                        ? `${systemStats.deviceMemoryGb} GB`
                        : '—'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Battery</span>
                  <p className="text-emerald-300">
                    {bridgeStats?.battery_percent != null
                      ? `${Math.round(bridgeStats.battery_percent)}%`
                      : systemStats.batteryLevel != null
                        ? `${Math.round(systemStats.batteryLevel)}%${systemStats.batteryCharging ? ' ⚡' : ''}`
                        : 'AC'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: LOCAL FILES & FOLDERS */}
      {subTab === 'files' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="hud-panel flex flex-col gap-3 rounded-md p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-semibold tracking-wider text-[#00f0ff]">
                  {rootDir ? `Folder: ${rootDir.name}` : 'Local Folder Explorer'}
                </h2>
                <p className="text-[11px] text-slate-400">
                  Real File System Access API (Chrome / Edge)
                </p>
              </div>
              <button
                type="button"
                onClick={() => handlePickFolder().catch(() => {})}
                className="inline-flex items-center gap-1.5 rounded bg-[#00f0ff] px-3 py-1.5 text-xs font-semibold text-[#060a0f] hover:bg-cyan-300"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                {rootDir ? 'Switch Folder' : 'Grant Folder Access'}
              </button>
            </div>

            {rootDir && (
              <>
                <div className="flex items-center gap-2 rounded border border-white/15 bg-slate-950/80 px-2.5 py-1.5">
                  <Search className="h-3.5 w-3.5 text-[#00f0ff]" />
                  <input
                    type="text"
                    value={fileSearch}
                    onChange={(e) => setFileSearch(e.target.value)}
                    placeholder="Natural language search: find my pdf notes..."
                    className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder="New folder..."
                      className="min-w-0 flex-1 rounded border border-white/15 bg-slate-950 px-2 py-1 text-[11px] text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => handleCreateFolder().catch(() => {})}
                      title="Create folder"
                      className="rounded border border-white/15 px-2 text-[#00f0ff] hover:bg-white/10"
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={newFileName}
                      onChange={(e) => setNewFileName(e.target.value)}
                      placeholder="New file.txt..."
                      className="min-w-0 flex-1 rounded border border-white/15 bg-slate-950 px-2 py-1 text-[11px] text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => handleCreateFile().catch(() => {})}
                      title="Create file"
                      className="rounded border border-white/15 px-2 text-[#00f0ff] hover:bg-white/10"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </>
            )}

            <div className="max-h-[380px] space-y-1 overflow-y-auto rounded border border-white/10 bg-slate-950/60 p-2 text-xs">
              {!rootDir && (
                <p className="p-6 text-center text-slate-400">
                  Click <strong>Grant Folder Access</strong> to let JARVIS read, search, create, edit, rename, copy, and move real files on your laptop.
                </p>
              )}
              {filesBusy && (
                <div className="flex items-center gap-2 p-3 text-[#00f0ff]">
                  <Loader2 className="h-4 w-4 animate-spin" /> Scanning folder...
                </div>
              )}
              {rootDir &&
                !filesBusy &&
                filteredEntries.map((entry) => (
                  <button
                    key={entry.path}
                    type="button"
                    onClick={() => handleOpenLocalFile(entry).catch(() => {})}
                    className={`flex w-full items-center justify-between gap-2 rounded px-2.5 py-1.5 text-left hover:bg-white/10 ${
                      selectedFile?.path === entry.path ? 'bg-[#00f0ff]/15 text-cyan-100' : 'text-slate-300'
                    }`}
                  >
                    <span className="truncate font-mono text-[11px]">
                      {entry.kind === 'directory' ? '📁 ' : '📄 '}
                      {entry.path}
                    </span>
                    {entry.kind === 'file' && entry.size != null && (
                      <span className="shrink-0 font-mono text-[10px] text-slate-500">
                        {Math.max(1, Math.round(entry.size / 1024))} KB
                      </span>
                    )}
                  </button>
                ))}
            </div>
          </div>

          {/* File Editor & Organizer */}
          <div className="hud-panel flex flex-col gap-3 rounded-md p-4">
            <h2 className="font-display text-sm font-semibold tracking-wider text-[#ffb020]">
              {selectedFile ? selectedFile.path : 'File Editor & Organizer'}
            </h2>
            {!selectedFile ? (
              <p className="rounded border border-white/10 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
                Select any text or code file from the linked folder to edit, rename, copy, move, or delete it.
              </p>
            ) : (
              <>
                <textarea
                  rows={12}
                  value={selectedFile.content}
                  onChange={(e) =>
                    setSelectedFile((prev) => (prev ? { ...prev, content: e.target.value } : null))
                  }
                  className="w-full rounded border border-white/15 bg-slate-950/80 p-3 font-mono text-xs text-slate-100 focus:border-[#00f0ff] focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSaveLocalFile().catch(() => {})}
                    className="inline-flex items-center gap-1 rounded bg-[#00f0ff] px-3 py-1.5 text-xs font-semibold text-[#060a0f]"
                  >
                    <Save className="h-3.5 w-3.5" /> Save Changes
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyFile().catch(() => {})}
                    className="inline-flex items-center gap-1 rounded border border-white/15 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                  >
                    <Copy className="h-3.5 w-3.5" /> Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirmDeleteName !== selectedFile.path) {
                        setConfirmDeleteName(selectedFile.path);
                        return;
                      }
                      handleDeleteLocalFile().catch(() => {});
                    }}
                    className="ml-auto inline-flex items-center gap-1 rounded border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-xs text-rose-200 hover:bg-rose-500/25"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {confirmDeleteName === selectedFile.path ? 'Confirm Delete' : 'Delete'}
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={renameTarget}
                      onChange={(e) => setRenameTarget(e.target.value)}
                      placeholder="New filename"
                      className="min-w-0 flex-1 rounded border border-white/15 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => handleRenameOrMoveFile('rename').catch(() => {})}
                      className="rounded border border-white/15 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/10"
                    >
                      Rename
                    </button>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={moveDestFolder}
                      onChange={(e) => setMoveDestFolder(e.target.value)}
                      placeholder="Target folder name"
                      className="min-w-0 flex-1 rounded border border-white/15 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => handleRenameOrMoveFile('move').catch(() => {})}
                      className="rounded border border-white/15 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/10"
                    >
                      Move
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: WINDOWS 11 LOCAL BRIDGE + SQLITE MEMORY */}
      {subTab === 'bridge' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="hud-panel space-y-3 rounded-md p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 font-display text-sm font-semibold tracking-wider text-[#00f0ff]">
                  <Terminal className="h-4 w-4" />
                  Windows 11 Local Bridge
                </h2>
                <p className="text-xs text-slate-400">
                  Run native app control, volume, screenshots, keyboard/mouse, and local SQLite memory on your laptop
                </p>
              </div>
              <span
                className={`font-mono text-[10px] uppercase ${
                  bridgeConnected ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                {bridgeConnected ? '● LINKED' : '○ OFFLINE'}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="space-y-1 text-[11px] text-slate-400">
                Bridge URL
                <input
                  type="text"
                  value={bridgeUrl}
                  onChange={(e) => onChangeBridgeConfig(e.target.value, bridgeToken)}
                  className="w-full rounded border border-white/15 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100"
                />
              </label>
              <label className="space-y-1 text-[11px] text-slate-400">
                Pairing Token
                <input
                  type="password"
                  value={bridgeToken}
                  onChange={(e) => onChangeBridgeConfig(bridgeUrl, e.target.value)}
                  placeholder="Paste printed token"
                  className="w-full rounded border border-white/15 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={() => refreshBridgeData().catch(() => {})}
              disabled={bridgeBusy}
              className="inline-flex items-center gap-1.5 rounded bg-[#00f0ff] px-4 py-1.5 text-xs font-semibold text-[#060a0f] hover:bg-cyan-300"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${bridgeBusy ? 'animate-spin' : ''}`} />
              Connect & Refresh Telemetry
            </button>

            <div className="space-y-2 border-t border-white/10 pt-3">
              <p className="text-xs font-semibold text-[#ffb020]">
                1. Download Windows 11 Desktop Agent
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => downloadTextFile('jarvis_windows_agent.py', agentFiles.agentPy, 'text/x-python')}
                  className="inline-flex items-center justify-center gap-1.5 rounded border border-[#00f0ff]/35 bg-[#00f0ff]/10 px-3 py-2 text-xs text-[#00f0ff] hover:bg-[#00f0ff]/20"
                >
                  <Download className="h-3.5 w-3.5" /> Agent (.py)
                </button>
                <button
                  type="button"
                  onClick={() => downloadTextFile('Start-JARVIS.bat', agentFiles.startBat)}
                  className="inline-flex items-center justify-center gap-1.5 rounded border border-[#00f0ff]/35 bg-[#00f0ff]/10 px-3 py-2 text-xs text-[#00f0ff] hover:bg-[#00f0ff]/20"
                >
                  <Download className="h-3.5 w-3.5" /> Start-JARVIS.bat
                </button>
                <button
                  type="button"
                  onClick={() => downloadTextFile('requirements.txt', agentFiles.requirementsTxt)}
                  className="inline-flex items-center justify-center gap-1.5 rounded border border-white/15 bg-white/5 px-3 py-2 text-xs text-slate-200 hover:bg-white/10"
                >
                  <Download className="h-3.5 w-3.5" /> requirements.txt
                </button>
                <button
                  type="button"
                  onClick={() => downloadTextFile('README.md', agentFiles.readmeMd, 'text/markdown')}
                  className="inline-flex items-center justify-center gap-1.5 rounded border border-white/15 bg-white/5 px-3 py-2 text-xs text-slate-200 hover:bg-white/10"
                >
                  <Download className="h-3.5 w-3.5" /> Setup Guide
                </button>
              </div>
              <a
                href="/api/export/zip"
                download="jarvis-windows11-dev.zip"
                className="inline-flex w-full items-center justify-center gap-2 rounded bg-[#ffb020] px-4 py-2 text-xs font-semibold text-[#060a0f] transition-colors hover:bg-amber-300"
              >
                <Download className="h-3.5 w-3.5" />
                Download Full Project Source (.zip)
              </a>
              <p className="text-[11px] text-slate-400">
                Includes all React/Express/shared source files, <span className="font-mono text-slate-300">desktop-agent/</span>, <span className="font-mono text-slate-300">requirements.txt</span>, <span className="font-mono text-slate-300">Start-JARVIS-Web.bat</span>, and <span className="font-mono text-slate-300">README.md</span> (excludes secrets &amp; node_modules).
              </p>
            </div>

            {bridgeConnected && (
              <div className="space-y-2 border-t border-white/10 pt-3">
                <p className="text-xs font-semibold text-slate-200">Native Controls</p>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={bridgeAppName}
                    onChange={(e) => setBridgeAppName(e.target.value)}
                    className="rounded border border-white/15 bg-slate-900 px-2 py-1 text-xs text-slate-100"
                  >
                    {['vscode', 'chrome', 'edge', 'notepad', 'calculator', 'explorer', 'terminal'].map((a) => (
                      <option key={a} value={a}>{a}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleBridgeExec('open_app', { app: bridgeAppName }, true)}
                    className="rounded bg-[#00f0ff] px-3 py-1 text-xs font-semibold text-[#060a0f]"
                  >
                    Open App
                  </button>
                  <input
                    type="text"
                    value={closeProcessName}
                    onChange={(e) => setCloseProcessName(e.target.value)}
                    placeholder="Process to close (e.g. notepad)"
                    className="min-w-0 flex-1 rounded border border-white/15 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                  />
                  <button
                    type="button"
                    disabled={!closeProcessName.trim()}
                    onClick={() =>
                      setPendingConfirmStep({
                        id: `close_${Date.now()}`,
                        title: `Close ${closeProcessName.trim()}`,
                        tool: 'close_app',
                        detail: `Force-close Windows process "${closeProcessName.trim()}.exe". Unsaved work in that app may be lost.`,
                        safety: 'needs_confirmation',
                        bridgeAction: 'close_app',
                        bridgePayload: { process: closeProcessName.trim() },
                      })
                    }
                    className="rounded border border-rose-400/40 bg-rose-500/15 px-3 py-1 text-xs text-rose-200 disabled:opacity-40"
                  >
                    Close
                  </button>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <Volume2 className="h-3.5 w-3.5 text-[#00f0ff]" />
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={bridgeVolume}
                    onChange={(e) => setBridgeVolume(Number(e.target.value))}
                    className="flex-1 accent-[#00f0ff]"
                  />
                  <span className="font-mono w-9">{bridgeVolume}%</span>
                  <button
                    type="button"
                    onClick={() => handleBridgeExec('volume_set', { level: bridgeVolume }, true)}
                    className="rounded border border-white/15 px-2 py-1 text-[11px] hover:bg-white/10"
                  >
                    Set
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Local SQLite Memory Manager */}
          <div className="hud-panel space-y-3 rounded-md p-4">
            <div>
              <h2 className="flex items-center gap-2 font-display text-sm font-semibold tracking-wider text-[#ffb020]">
                <Database className="h-4 w-4" />
                Local SQLite Memory (jarvis_memory.db)
              </h2>
              <p className="text-xs text-slate-400">
                Persisted on your Windows 11 laptop. Passwords, OTPs, and API keys are automatically refused.
              </p>
            </div>

            <form onSubmit={handleSaveBridgeMemory} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
              <input
                type="text"
                value={bridgeMemKey}
                onChange={(e) => setBridgeMemKey(e.target.value)}
                placeholder="Key"
                className="rounded border border-white/15 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100"
              />
              <input
                type="text"
                value={bridgeMemVal}
                onChange={(e) => setBridgeMemVal(e.target.value)}
                placeholder="Preference or project fact"
                className="rounded border border-white/15 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
              />
              <button
                type="submit"
                disabled={!bridgeConnected || !bridgeMemKey.trim() || !bridgeMemVal.trim()}
                className="rounded bg-[#ffb020] px-3 py-1.5 text-xs font-semibold text-[#060a0f] disabled:opacity-40"
              >
                Save
              </button>
            </form>

            <div className="flex gap-2">
              <input
                type="text"
                value={bridgeMemSearch}
                onChange={(e) => setBridgeMemSearch(e.target.value)}
                placeholder="Search SQLite memories..."
                className="flex-1 rounded border border-white/15 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
              />
              <button
                type="button"
                disabled={!bridgeConnected}
                onClick={() => refreshBridgeData().catch(() => {})}
                className="rounded border border-white/15 px-3 py-1.5 text-xs text-slate-200 disabled:opacity-40"
              >
                Search
              </button>
            </div>

            <div className="max-h-[260px] space-y-1.5 overflow-y-auto rounded border border-white/10 bg-slate-950/60 p-2.5 text-xs">
              {!bridgeConnected ? (
                <p className="p-4 text-center text-slate-400">
                  Connect your Windows 11 Bridge to read and edit your laptop&apos;s local SQLite memory file.
                </p>
              ) : bridgeMemories.length === 0 ? (
                <p className="p-4 text-center text-slate-400">No matching SQLite memories yet.</p>
              ) : (
                bridgeMemories.map((m) => (
                  <div
                    key={m.key}
                    className="flex items-start justify-between gap-2 rounded border border-white/10 bg-white/5 px-2.5 py-2"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-[11px] font-semibold text-[#00f0ff]">{m.key}</p>
                      <p className="text-slate-200">{m.value}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteBridgeMemory(m.key).catch(() => {})}
                      className="text-slate-400 hover:text-rose-300"
                      aria-label={`Delete ${m.key}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: PERMISSIONS OVERVIEW */}
      {subTab === 'permissions' && (
        <div className="hud-panel space-y-3 rounded-md p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-sm font-semibold tracking-wider text-[#00f0ff]">
              <ShieldCheck className="h-4 w-4" />
              Active Laptop Permissions
            </h2>
            <button
              type="button"
              onClick={onOpenPermissionsModal}
              className="rounded bg-[#00f0ff] px-3 py-1.5 text-xs font-semibold text-[#060a0f]"
            >
              Open Full Prompt
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {LAPTOP_PERMISSIONS.map((perm) => {
              const st = permissions[perm.id];
              return (
                <div
                  key={perm.id}
                  className="flex items-center justify-between gap-3 rounded border border-white/10 bg-slate-950/70 p-3"
                >
                  <div>
                    <p className="text-xs font-semibold text-white">{perm.title}</p>
                    <p className="text-[11px] text-slate-400">{perm.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      perm.id === 'windows_bridge'
                        ? setSubTab('bridge')
                        : onRequestPermission(perm.id).catch(() => {})
                    }
                    className={`rounded border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${
                      st === 'granted'
                        ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                        : 'border-amber-400/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
                    }`}
                  >
                    {st === 'granted' ? 'Granted' : perm.id === 'windows_bridge' ? 'Set Up' : 'Grant'}
                  </button>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-2 rounded border border-white/10 bg-slate-950/50 px-3 py-2 text-[11px] text-slate-400">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#ffb020]" />
            Browser sandboxing prevents websites from silently reading arbitrary folders or sending WhatsApp messages. Granting permissions and/or linking the local Windows 11 Bridge keeps you 100% in control.
          </div>
        </div>
      )}
    </main>
  );
}
