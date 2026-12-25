import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Command,
  Laptop,
  LayoutDashboard,
  MessageSquare,
  Palette,
  Radio,
  RotateCcw,
  ScanFace,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import {
  DEFAULT_PANEL_STATES,
  PANEL_LABELS,
  PERSONA_LABELS,
  THEME_LABELS,
  applyPanelAction,
  deleteMemoryByKey,
  matchApp,
  normalizeKey,
  sanitizeExternalUrl,
  upsertMemory,
} from '../shared/jarvisCore';
import type {
  AttachedFileMeta,
  ApiChatResponse,
  AppEntry,
  ChatTurnMessage,
  HudTheme,
  JarvisClientAction,
  LogEntry,
  MemoryItem,
  PanelId,
  PanelState,
  PanelStates,
  PersonaMode,
  ResponseStyle,
  RoutineEntry,
  SystemStatsSnapshot,
  TodoItem,
  VisionAttachment,
  WeatherSnapshot,
} from '../shared/types';
import type { PartOrderSpec, WorkshopProject } from '../shared/workshop';
import {
  POWER_PRESETS,
  TACTICAL_PROTOCOLS,
  type PowerAllocation,
  type TacticalProtocol,
} from '../shared/intel';
import type { QuickActionItem } from '../shared/quickActions';
import {
  createThread,
  deleteThread,
  deriveThreadTitle,
  renameThread,
  togglePinThread,
  upsertThread,
  type AccessibilityPrefs,
  type ChatThread,
} from '../shared/threads';
import { AccessibilityMenu } from './components/AccessibilityMenu';
import { ArcReactorVisualizer, type ReactorMode } from './components/ArcReactorVisualizer';
import { ActivityLogPanel } from './components/ActivityLogPanel';
import { BiometricAuthGate } from './components/BiometricAuthGate';
import { BootSequenceOverlay, type AuthMethod } from './components/BootSequenceOverlay';
import { ChatConsole } from './components/ChatConsole';
import { CommandPalette } from './components/CommandPalette';
import { DailyChatView } from './components/DailyChatView';
import { DiagnosticsPanel } from './components/DiagnosticsPanel';
import { HousePartyOverlay } from './components/HousePartyOverlay';
import { IntelView } from './components/IntelView';
import { MemoryVaultPanel } from './components/MemoryVaultPanel';
import { QuickActionBar } from './components/QuickActionBar';
import { QuickLaunchPanel } from './components/QuickLaunchPanel';
import { RoutinesPanel } from './components/RoutinesPanel';
import { SystemMonitorPanel } from './components/SystemMonitorPanel';
import { TimersPanel, type ActiveTimerState } from './components/TimersPanel';
import { TodoNotesPanel } from './components/TodoNotesPanel';
import { WeatherGeoPanel } from './components/WeatherGeoPanel';
import { CloudAuthControl } from './components/CloudAuthControl';
import { DesktopView } from './components/DesktopView';
import { LabsView, type LabsTabId } from './components/LabsView';
import { PermissionsModal } from './components/PermissionsModal';
import { WorkshopView } from './components/WorkshopView';
import { playHudChime, useVoiceEngine } from './hooks/useVoiceEngine';
import { configureSfxEngine, type SfxVolumeLevel } from './utils/sfxEngine';
import {
  detectSensitiveSecret,
  type PermissionGrantStatus,
  type PermissionId,
} from '../shared/desktop';
import { sanitizeChatModel, type ChatModelId } from '../shared/studio';
import {
  loadAccessibilityPrefs,
  loadActiveThreadId,
  loadApps,
  loadChatThreads,
  loadLogs,
  loadMemories,
  loadPanelStates,
  loadPersona,
  loadQuickActions,
  loadResponseStyle,
  loadRoutines,
  loadSfxEnabled,
  loadSfxVolume,
  loadTheme,
  loadTodos,
  loadWorkshopOrders,
  loadWorkshopProjects,
  saveAccessibilityPrefs,
  saveActiveThreadId,
  saveApps,
  saveChatThreads,
  saveLogs,
  saveMemories,
  savePanelStates,
  savePersona,
  saveQuickActions,
  saveResponseStyle,
  saveRoutines,
  saveSfxEnabled,
  saveSfxVolume,
  saveTheme,
  saveTodos,
  saveWorkshopOrders,
  saveWorkshopProjects,
} from './utils/storage';
import { collectSystemStats } from './utils/systemInfo';
import {
  fetchWeatherByCity,
  resolveBrowserLocationAndWeather,
} from './utils/weatherService';

const INITIAL_STATS: SystemStatsSnapshot = {
  platform: 'Detecting...',
  userAgent: '',
  cpuCores: null,
  deviceMemoryGb: null,
  batteryLevel: null,
  batteryCharging: null,
  batterySupported: false,
  networkOnline: true,
  connectionType: null,
  downlinkMbps: null,
  screenResolution: 'Detecting...',
  viewportSize: 'Detecting...',
  timezone: 'UTC',
  language: 'en-US',
};

const ALL_PANEL_IDS: PanelId[] = [
  'system',
  'weather',
  'apps',
  'routines',
  'memory',
  'timers',
  'todos',
  'log',
  'diagnostics',
];

function createLogEntry(entry: Omit<LogEntry, 'id' | 'timestamp'>): LogEntry {
  return {
    ...entry,
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
  };
}

function shouldAutostart(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('autostart') === '1';
}

function shouldOpenPermissionsFromUrl(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('perms') === '1';
}

function getInitialLabsTab(): LabsTabId {
  if (typeof window === 'undefined') return 'maps';
  const tab = new URLSearchParams(window.location.search).get('tab');
  if (tab === 'voice' || tab === 'transcribe' || tab === 'docs' || tab === 'search' || tab === 'decide' || tab === 'maps') {
    return tab;
  }
  return 'maps';
}

function getInitialWorkspace(): 'hud' | 'chat' | 'intel' | 'workshop' | 'labs' | 'desktop' {
  if (typeof window === 'undefined') return 'hud';
  const view = new URLSearchParams(window.location.search).get('view');
  if (view === 'workshop') return 'workshop';
  if (view === 'intel') return 'intel';
  if (view === 'chat') return 'chat';
  if (view === 'labs') return 'labs';
  if (view === 'desktop') return 'desktop';
  return 'hud';
}

const DEFAULT_PERMISSIONS: Record<PermissionId, PermissionGrantStatus> = {
  microphone: 'prompt',
  camera: 'prompt',
  files: 'prompt',
  screen: 'prompt',
  location: 'prompt',
  notifications: 'prompt',
  clipboard: 'prompt',
  windows_bridge: 'prompt',
};

export default function App() {
  const [stage, setStage] = useState<'auth' | 'boot' | 'online'>(() =>
    shouldAutostart() ? 'online' : 'auth'
  );
  const [workspaceMode, setWorkspaceMode] = useState<'hud' | 'chat' | 'intel' | 'workshop' | 'labs' | 'desktop'>(() =>
    getInitialWorkspace()
  );
  const [desktopInitialSubTab, setDesktopInitialSubTab] = useState<'control' | 'files' | 'bridge' | 'permissions'>('control');
  const [permissionsModalOpen, setPermissionsModalOpen] = useState<boolean>(() =>
    shouldOpenPermissionsFromUrl()
  );
  const [askPermissionsOnEntry, setAskPermissionsOnEntry] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('jarvis_ask_perms_on_entry');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [permissions, setPermissions] = useState<Record<PermissionId, PermissionGrantStatus>>(() => ({
    ...DEFAULT_PERMISSIONS,
  }));
  const [bridgeUrl, setBridgeUrl] = useState<string>(() => {
    try {
      return localStorage.getItem('jarvis_bridge_url') || 'http://127.0.0.1:8765';
    } catch {
      return 'http://127.0.0.1:8765';
    }
  });
  const [bridgeToken, setBridgeToken] = useState<string>(() => {
    try {
      return sessionStorage.getItem('jarvis_bridge_token') || '';
    } catch {
      return '';
    }
  });
  const [bridgeConnected, setBridgeConnected] = useState(false);
  const [intelInitialTab, setIntelInitialTab] = useState<'briefing' | 'think' | 'code' | 'suit'>('briefing');
  const [morningToken, setMorningToken] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [webSearchEnabled, setWebSearchEnabled] = useState(false);
  const [chatModel, setChatModel] = useState<ChatModelId>(() => {
    try {
      return sanitizeChatModel(localStorage.getItem('jarvis_chat_model'));
    } catch {
      return 'gemini-helium';
    }
  });
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [responseStyle, setResponseStyle] = useState<ResponseStyle>(() => loadResponseStyle());
  const [accessibilityPrefs, setAccessibilityPrefs] = useState<AccessibilityPrefs>(() =>
    loadAccessibilityPrefs()
  );
  const [powerAllocation, setPowerAllocation] = useState<PowerAllocation>(() => ({
    ...POWER_PRESETS[0].allocation,
  }));
  const [authMethod, setAuthMethod] = useState<AuthMethod>('face');
  const [theme, setTheme] = useState<HudTheme>(() => loadTheme());
  const [persona, setPersona] = useState<PersonaMode>(() => loadPersona());
  const [sfxEnabled, setSfxEnabled] = useState<boolean>(() => loadSfxEnabled());
  const [sfxVolume, setSfxVolume] = useState<SfxVolumeLevel>(() => loadSfxVolume());
  const [quickActions, setQuickActions] = useState<QuickActionItem[]>(() => loadQuickActions());
  const [housePartyActive, setHousePartyActive] = useState(false);
  const [workshopVoiceText, setWorkshopVoiceText] = useState('');
  const prePartyThemeRef = useRef<HudTheme>(theme);
  const [now, setNow] = useState<Date>(() => new Date());

  const [memories, setMemories] = useState<MemoryItem[]>(() => loadMemories());
  const [apps, setApps] = useState<AppEntry[]>(() => loadApps());
  const [todos, setTodos] = useState<TodoItem[]>(() => loadTodos());
  const [routines, setRoutines] = useState<RoutineEntry[]>(() => loadRoutines());
  const [logs, setLogs] = useState<LogEntry[]>(() => loadLogs());
  const [panelStates, setPanelStates] = useState<PanelStates>(() => loadPanelStates());
  const [workshopProjects, setWorkshopProjects] = useState<WorkshopProject[]>(() =>
    loadWorkshopProjects()
  );
  const [workshopOrders, setWorkshopOrders] = useState<PartOrderSpec[]>(() =>
    loadWorkshopOrders()
  );

  const [systemStats, setSystemStats] = useState<SystemStatsSnapshot>(INITIAL_STATS);
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  const [timer, setTimer] = useState<ActiveTimerState>({
    label: 'Pomodoro Ready',
    mode: 'pomodoro',
    totalSeconds: 25 * 60,
    remainingSeconds: 25 * 60,
    running: false,
  });

  const [toast, setToast] = useState<{ title: string; detail: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const initialThreadState = useMemo(() => {
    const saved = loadChatThreads();
    const activeId = loadActiveThreadId();
    if (saved.length > 0) {
      const matched = saved.find((t) => t.id === activeId) ?? saved[0];
      return { threads: saved, activeId: matched.id };
    }
    const fresh = createThread(persona, responseStyle);
    return { threads: [fresh], activeId: fresh.id };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [threads, setThreads] = useState<ChatThread[]>(initialThreadState.threads);
  const [activeThreadId, setActiveThreadId] = useState<string>(initialThreadState.activeId);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? threads[0],
    [threads, activeThreadId]
  );
  const messages = useMemo(() => activeThread?.messages ?? [], [activeThread]);

  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const updateActiveThreadMessages = useCallback(
    (updater: (prev: ChatTurnMessage[]) => ChatTurnMessage[], titleCandidate?: string) => {
      setThreads((prevThreads) => {
        const current = prevThreads.find((t) => t.id === activeThreadId) ?? prevThreads[0];
        if (!current) return prevThreads;
        const nextMessages = updater(current.messages);
        const shouldAutoTitle =
          Boolean(titleCandidate) &&
          (current.title === 'New Chat' || current.title === 'Saved Chat') &&
          current.messages.every((m) => m.role !== 'user');
        const nextThread: ChatThread = {
          ...current,
          messages: nextMessages.slice(-120),
          title: shouldAutoTitle && titleCandidate ? deriveThreadTitle(titleCandidate) : current.title,
          persona,
          responseStyle,
          updatedAt: new Date().toISOString(),
        };
        return upsertThread(prevThreads, nextThread);
      });
    },
    [activeThreadId, persona, responseStyle]
  );

  // Apply active theme & accessibility attributes on root HTML element
  useEffect(() => {
    document.documentElement.setAttribute('data-hud-theme', theme);
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-font-scale', accessibilityPrefs.fontScale);
    root.setAttribute('data-high-contrast', String(accessibilityPrefs.highContrast));
    root.setAttribute('data-reduced-motion', String(accessibilityPrefs.reducedMotion));
    saveAccessibilityPrefs(accessibilityPrefs);
  }, [accessibilityPrefs]);

  // Persist localStorage tables
  useEffect(() => savePersona(persona), [persona]);
  useEffect(() => saveResponseStyle(responseStyle), [responseStyle]);
  useEffect(() => {
    try {
      localStorage.setItem('jarvis_chat_model', chatModel);
    } catch {
      // ignore storage errors
    }
  }, [chatModel]);
  useEffect(() => {
    const onQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem('jarvis_ask_perms_on_entry', String(askPermissionsOnEntry));
    } catch {
      // ignore storage errors
    }
  }, [askPermissionsOnEntry]);
  useEffect(() => {
    try {
      localStorage.setItem('jarvis_bridge_url', bridgeUrl);
    } catch {
      // ignore storage errors
    }
  }, [bridgeUrl]);
  useEffect(() => {
    try {
      sessionStorage.setItem('jarvis_bridge_token', bridgeToken);
    } catch {
      // ignore storage errors
    }
  }, [bridgeToken]);

  // Query live browser permission states without prompting
  useEffect(() => {
    const syncPermissionStates = async () => {
      const next: Record<PermissionId, PermissionGrantStatus> = { ...DEFAULT_PERMISSIONS };
      if (!navigator.mediaDevices?.getUserMedia) {
        next.microphone = 'unsupported';
        next.camera = 'unsupported';
      }
      if (!navigator.mediaDevices?.getDisplayMedia) {
        next.screen = 'unsupported';
      }
      if (!('showDirectoryPicker' in window)) {
        next.files = 'unsupported';
      }
      if (!('geolocation' in navigator)) {
        next.location = 'unsupported';
      }
      if (!('Notification' in window)) {
        next.notifications = 'unsupported';
      } else if (Notification.permission === 'granted') {
        next.notifications = 'granted';
      } else if (Notification.permission === 'denied') {
        next.notifications = 'denied';
      }
      if (!navigator.clipboard) {
        next.clipboard = 'unsupported';
      }

      if (navigator.permissions?.query) {
        const map: Array<[PermissionId, string]> = [
          ['microphone', 'microphone'],
          ['camera', 'camera'],
          ['location', 'geolocation'],
        ];
        for (const [id, name] of map) {
          try {
            const res = await navigator.permissions.query({ name: name as PermissionName });
            next[id] = res.state === 'granted' ? 'granted' : res.state === 'denied' ? 'denied' : 'prompt';
          } catch {
            // Browser does not support querying this permission name
          }
        }
      }
      setPermissions((prev) => ({ ...next, windows_bridge: prev.windows_bridge }));
    };
    syncPermissionStates().catch(() => {});
  }, []);
  useEffect(() => saveChatThreads(threads), [threads]);
  useEffect(() => saveActiveThreadId(activeThreadId), [activeThreadId]);
  useEffect(() => {
    saveSfxEnabled(sfxEnabled);
    configureSfxEngine({ enabled: sfxEnabled });
  }, [sfxEnabled]);
  useEffect(() => {
    saveSfxVolume(sfxVolume);
    configureSfxEngine({ volume: sfxVolume });
  }, [sfxVolume]);
  useEffect(() => saveQuickActions(quickActions), [quickActions]);
  useEffect(() => saveMemories(memories), [memories]);
  useEffect(() => saveApps(apps), [apps]);
  useEffect(() => saveTodos(todos), [todos]);
  useEffect(() => saveRoutines(routines), [routines]);
  useEffect(() => saveLogs(logs), [logs]);
  useEffect(() => savePanelStates(panelStates), [panelStates]);
  useEffect(() => saveWorkshopProjects(workshopProjects), [workshopProjects]);
  useEffect(() => saveWorkshopOrders(workshopOrders), [workshopOrders]);

  // Global subtle Web Audio SFX for button clicks & micro-hover ticks
  useEffect(() => {
    const onGlobalClick = (e: MouseEvent) => {
      if (!sfxEnabled) return;
      const target = e.target as HTMLElement | null;
      const control = target?.closest('button, a[href]') as HTMLElement | null;
      if (!control) return;
      if (control.getAttribute('data-sfx') === 'custom') return;
      if ((control as HTMLButtonElement).disabled) return;
      playHudChime('click', true);
    };
    const onGlobalPointerEnter = (e: PointerEvent) => {
      if (!sfxEnabled || e.pointerType !== 'mouse') return;
      const target = e.target as HTMLElement | null;
      if (target?.matches?.('button:not(:disabled), a[href]')) {
        playHudChime('hover', true);
      }
    };
    document.addEventListener('click', onGlobalClick, true);
    document.addEventListener('pointerenter', onGlobalPointerEnter, true);
    return () => {
      document.removeEventListener('click', onGlobalClick, true);
      document.removeEventListener('pointerenter', onGlobalPointerEnter, true);
    };
  }, [sfxEnabled]);

  const showToast = useCallback((title: string, detail: string) => {
    setToast({ title, detail });
    window.setTimeout(() => {
      setToast((curr) => (curr?.title === title && curr?.detail === detail ? null : curr));
    }, 5000);
  }, []);

  const appendLog = useCallback((entry: Omit<LogEntry, 'id' | 'timestamp'>) => {
    setLogs((prev) => [createLogEntry(entry), ...prev].slice(0, 120));
  }, []);

  const refreshStats = useCallback(async () => {
    const next = await collectSystemStats();
    setSystemStats(next);
  }, []);

  const refreshWeather = useCallback(async (cityQuery?: string) => {
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const next = cityQuery
        ? await fetchWeatherByCity(cityQuery)
        : await resolveBrowserLocationAndWeather();
      setWeather(next);
      appendLog({
        source: 'system',
        intent: 'weather_sync',
        detail: `${next.locationName}: ${next.temperatureC}°C, ${next.conditionLabel}`,
        status: 'ok',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch weather.';
      setWeatherError(msg);
      appendLog({
        source: 'system',
        intent: 'weather_error',
        detail: msg,
        status: 'warning',
      });
    } finally {
      setWeatherLoading(false);
    }
  }, [appendLog]);

  const handleTestBridge = useCallback(async (): Promise<boolean> => {
    try {
      const headers = new Headers();
      if (bridgeToken.trim()) headers.set('X-Jarvis-Token', bridgeToken.trim());
      const res = await fetch(`${bridgeUrl.replace(/\/$/, '')}/health`, { headers });
      const ok = res.ok;
      setBridgeConnected(ok);
      setPermissions((prev) => ({ ...prev, windows_bridge: ok ? 'granted' : 'prompt' }));
      return ok;
    } catch {
      setBridgeConnected(false);
      setPermissions((prev) => ({ ...prev, windows_bridge: 'prompt' }));
      return false;
    }
  }, [bridgeToken, bridgeUrl]);

  const handleRequestPermission = useCallback(
    async (id: PermissionId) => {
      try {
        if (id === 'microphone') {
          if (!navigator.mediaDevices?.getUserMedia) {
            setPermissions((prev) => ({ ...prev, microphone: 'unsupported' }));
            return;
          }
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream.getTracks().forEach((t) => t.stop());
          setPermissions((prev) => ({ ...prev, microphone: 'granted' }));
          showToast('Microphone Ready', 'Voice commands and wake word unlocked.');
        } else if (id === 'camera') {
          if (!navigator.mediaDevices?.getUserMedia) {
            setPermissions((prev) => ({ ...prev, camera: 'unsupported' }));
            return;
          }
          const stream = await navigator.mediaDevices.getUserMedia({ video: true });
          stream.getTracks().forEach((t) => t.stop());
          setPermissions((prev) => ({ ...prev, camera: 'granted' }));
          showToast('Camera Ready', 'Face ID and optical scanning unlocked.');
        } else if (id === 'screen') {
          if (!navigator.mediaDevices?.getDisplayMedia) {
            setPermissions((prev) => ({ ...prev, screen: 'unsupported' }));
            return;
          }
          const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
          stream.getTracks().forEach((t) => t.stop());
          setPermissions((prev) => ({ ...prev, screen: 'granted' }));
          showToast('Screen Capture Ready', 'On-demand PNG screenshots enabled.');
        } else if (id === 'files') {
          const win = window as Window & {
            showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<unknown>;
          };
          if (!win.showDirectoryPicker) {
            setPermissions((prev) => ({ ...prev, files: 'unsupported' }));
            showToast('Browser Notice', 'Use Chrome or Edge for direct folder access.');
            return;
          }
          setPermissions((prev) => ({ ...prev, files: 'granted' }));
          setDesktopInitialSubTab('files');
          setWorkspaceMode('desktop');
          setPermissionsModalOpen(false);
          showToast('Local Files Opened', 'Choose a folder in Desktop → Files & Folders.');
        } else if (id === 'location') {
          if (!navigator.geolocation) {
            setPermissions((prev) => ({ ...prev, location: 'unsupported' }));
            return;
          }
          await new Promise<void>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(
              () => resolve(),
              (err) => reject(err),
              { timeout: 10000 }
            );
          });
          setPermissions((prev) => ({ ...prev, location: 'granted' }));
          refreshWeather().catch(() => {});
          showToast('Location Ready', 'Local weather & Maps grounding unlocked.');
        } else if (id === 'notifications') {
          if (!('Notification' in window)) {
            setPermissions((prev) => ({ ...prev, notifications: 'unsupported' }));
            return;
          }
          const result = await Notification.requestPermission();
          setPermissions((prev) => ({
            ...prev,
            notifications: result === 'granted' ? 'granted' : result === 'denied' ? 'denied' : 'prompt',
          }));
          if (result === 'granted') {
            showToast('Notifications Ready', 'Timer & approval alerts enabled.');
          }
        } else if (id === 'clipboard') {
          if (!navigator.clipboard?.readText) {
            setPermissions((prev) => ({ ...prev, clipboard: 'unsupported' }));
            return;
          }
          await navigator.clipboard.readText();
          setPermissions((prev) => ({ ...prev, clipboard: 'granted' }));
          showToast('Clipboard Ready', 'Read/write clipboard access granted.');
        } else if (id === 'windows_bridge') {
          setDesktopInitialSubTab('bridge');
          setWorkspaceMode('desktop');
          setPermissionsModalOpen(false);
        }
      } catch {
        setPermissions((prev) => ({ ...prev, [id]: 'denied' }));
        showToast('Permission Blocked', `Browser denied ${id.replace('_', ' ')} access.`);
      }
    },
    [refreshWeather, showToast]
  );

  // Live clock tick (1s)
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Countdown timer tick
  useEffect(() => {
    if (!timer.running) return;
    const id = window.setInterval(() => {
      setTimer((prev) => {
        if (!prev.running) return prev;
        if (prev.remainingSeconds <= 1) {
          playHudChime('timer', sfxEnabled);
          showToast('Timer Complete', `${prev.label} finished.`);
          appendLog({
            source: 'system',
            intent: 'timer_complete',
            detail: `${prev.label} reached 00:00.`,
            status: 'ok',
          });
          if ('Notification' in window && Notification.permission === 'granted') {
            new Notification('JARVIS Timer Complete', { body: `${prev.label} has finished.` });
          }
          return { ...prev, remainingSeconds: 0, running: false };
        }
        return { ...prev, remainingSeconds: prev.remainingSeconds - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [appendLog, sfxEnabled, showToast, timer.running]);

  // Initial system stats & weather fetch
  useEffect(() => {
    refreshStats().catch(() => {});
    refreshWeather().catch(() => {});
    const onNetChange = () => {
      refreshStats().catch(() => {});
    };
    window.addEventListener('online', onNetChange);
    window.addEventListener('offline', onNetChange);
    return () => {
      window.removeEventListener('online', onNetChange);
      window.removeEventListener('offline', onNetChange);
    };
  }, [refreshStats, refreshWeather]);

  const safeOpenAppTab = useCallback(
    (appEntry: AppEntry) => {
      const safeUrl = sanitizeExternalUrl(appEntry.url);
      if (!safeUrl) return;
      const anchor = document.createElement('a');
      anchor.href = safeUrl;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    },
    []
  );

  const handlePanelStateChange = useCallback(
    (panel: PanelId, nextState: PanelState) => {
      playHudChime(nextState === 'open' ? 'panel_open' : 'panel_close', sfxEnabled);
      setPanelStates((prev) => ({ ...prev, [panel]: nextState }));
      appendLog({
        source: 'user',
        intent: `panel_${nextState}`,
        detail: `${PANEL_LABELS[panel]} -> ${nextState}`,
        status: 'ok',
      });
    },
    [appendLog, sfxEnabled]
  );

  const handleStartTimerPreset = useCallback(
    (label: string, durationSeconds: number, mode: 'timer' | 'pomodoro') => {
      setTimer({
        label,
        mode,
        totalSeconds: durationSeconds,
        remainingSeconds: durationSeconds,
        running: true,
      });
      setPanelStates((prev) => ({ ...prev, timers: 'open' }));
      appendLog({
        source: 'user',
        intent: mode === 'pomodoro' ? 'start_pomodoro' : 'set_timer',
        detail: `${label} (${Math.round(durationSeconds / 60)}m)`,
        status: 'ok',
      });
    },
    [appendLog]
  );

  const handleRunRoutine = useCallback(
    (routine: RoutineEntry) => {
      if (routine.theme) {
        setTheme(routine.theme);
      }
      setPanelStates((prev) => {
        let next = { ...prev };
        for (const p of routine.closePanels) next = applyPanelAction(next, p, 'close');
        for (const p of routine.openPanels) next = applyPanelAction(next, p, 'open');
        return next;
      });
      if (routine.startPomodoroMinutes && routine.startPomodoroMinutes > 0) {
        handleStartTimerPreset(
          `${routine.name} Pomodoro`,
          routine.startPomodoroMinutes * 60,
          'pomodoro'
        );
      }
      if (routine.openApps.length > 0) {
        const matchedApps = routine.openApps
          .map((q) => matchApp(q, apps))
          .filter((r) => r.matched && r.app)
          .map((r) => r.app!);
        matchedApps.forEach((a) => safeOpenAppTab(a));
      }
      showToast(`${routine.name} Active`, routine.description);
      appendLog({
        source: 'user',
        intent: 'activate_routine',
        detail: `${routine.name}: ${routine.description}`,
        status: 'ok',
      });
    },
    [appendLog, apps, handleStartTimerPreset, safeOpenAppTab, showToast]
  );

  const applyClientActions = useCallback(
    (actions: JarvisClientAction[]) => {
      for (const action of actions) {
        switch (action.type) {
          case 'SET_MEMORY': {
            const secretCheck = detectSensitiveSecret(action.memory.key, action.memory.value);
            if (secretCheck.blocked) {
              showToast('Secret Blocked', secretCheck.reason || 'Credentials cannot be saved in plain text.');
              appendLog({
                source: 'tool',
                intent: 'memory_blocked',
                detail: `Refused sensitive key "${action.memory.key}"`,
                status: 'warning',
              });
              break;
            }
            setMemories((prev) => upsertMemory(prev, action.memory.key, action.memory.value, action.memory.updatedAt).memories);
            appendLog({
              source: 'tool',
              intent: action.replaced ? 'memory_update' : 'memory_save',
              detail: `${action.memory.key} = ${action.memory.value}`,
              status: 'ok',
            });
            break;
          }
          case 'DELETE_MEMORY':
            setMemories((prev) => deleteMemoryByKey(prev, action.key).memories);
            appendLog({
              source: 'tool',
              intent: 'memory_delete',
              detail: `Forgot ${action.key}`,
              status: 'ok',
            });
            break;
          case 'CLEAR_MEMORIES':
            setMemories([]);
            appendLog({
              source: 'tool',
              intent: 'memory_clear',
              detail: `Cleared ${action.removedCount} memories`,
              status: 'warning',
            });
            break;
          case 'OPEN_APPS':
            for (const r of action.results) {
              if (r.matched && r.app) {
                safeOpenAppTab(r.app);
                appendLog({
                  source: 'tool',
                  intent: 'open_app',
                  detail: `Opened ${r.app.name} (${r.app.url})`,
                  status: 'ok',
                });
              } else {
                appendLog({
                  source: 'tool',
                  intent: 'app_suggestion',
                  detail: `No exact match for "${r.query}". Suggestions: ${r.suggestions.map((s) => s.app.name).join(', ') || 'none'}`,
                  status: 'warning',
                });
              }
            }
            break;
          case 'ADD_APP_ALIAS':
            setApps((prev) => [...prev.filter((a) => a.id !== action.app.id), action.app]);
            appendLog({
              source: 'tool',
              intent: 'add_app_alias',
              detail: `Added ${action.app.name} -> ${action.app.url}`,
              status: 'ok',
            });
            break;
          case 'CONTROL_PANEL':
            setPanelStates((prev) => applyPanelAction(prev, action.panel, action.action));
            appendLog({
              source: 'tool',
              intent: 'control_panel',
              detail: `${action.panel} -> ${action.action}`,
              status: 'ok',
            });
            break;
          case 'SET_THEME':
            setTheme(action.theme);
            appendLog({
              source: 'tool',
              intent: 'set_theme',
              detail: `Theme switched to ${THEME_LABELS[action.theme]}`,
              status: 'ok',
            });
            break;
          case 'SET_PERSONA':
            setPersona(action.persona);
            if (action.persona === 'ultron') setTheme('ultron');
            playHudChime('command', sfxEnabled);
            showToast('Crew Mode Switched', `${PERSONA_LABELS[action.persona]} is now active.`);
            appendLog({
              source: 'tool',
              intent: 'set_persona',
              detail: `Persona switched to ${PERSONA_LABELS[action.persona]}`,
              status: 'ok',
            });
            break;
          case 'HOUSE_PARTY_PROTOCOL':
            prePartyThemeRef.current = theme;
            setHousePartyActive(true);
            playHudChime('house_party', sfxEnabled);
            appendLog({
              source: 'tool',
              intent: 'house_party_protocol',
              detail: 'House Party Protocol triggered — autonomous legion deploying.',
              status: 'warning',
            });
            break;
          case 'ACTIVATE_ROUTINE':
            showToast(`${action.routine.name} Active`, action.routine.description);
            appendLog({
              source: 'tool',
              intent: 'activate_routine',
              detail: action.routine.name,
              status: 'ok',
            });
            break;
          case 'START_TIMER':
            setTimer({
              label: action.label,
              mode: action.mode,
              totalSeconds: action.durationSeconds,
              remainingSeconds: action.durationSeconds,
              running: true,
            });
            showToast('Timer Started', `${action.label} (${Math.round(action.durationSeconds / 60)} min)`);
            appendLog({
              source: 'tool',
              intent: action.mode === 'pomodoro' ? 'start_pomodoro' : 'set_timer',
              detail: `${action.label}: ${action.durationSeconds}s`,
              status: 'ok',
            });
            break;
          case 'STOP_TIMER':
            setTimer((prev) => ({ ...prev, running: false }));
            appendLog({
              source: 'tool',
              intent: 'stop_timer',
              detail: 'Active timer stopped.',
              status: 'ok',
            });
            break;
          case 'ADD_TODO':
            setTodos((prev) => [action.todo, ...prev]);
            appendLog({
              source: 'tool',
              intent: 'add_todo',
              detail: action.todo.text,
              status: 'ok',
            });
            break;
          case 'COMPLETE_TODO':
            setTodos((prev) =>
              prev.map((t) => (t.id === action.id ? { ...t, done: action.done } : t))
            );
            appendLog({
              source: 'tool',
              intent: 'complete_todo',
              detail: `Completed: ${action.text}`,
              status: 'ok',
            });
            break;
          case 'DELETE_TODO':
            setTodos((prev) => prev.filter((t) => t.id !== action.id));
            appendLog({
              source: 'tool',
              intent: 'delete_todo',
              detail: `Removed: ${action.text}`,
              status: 'ok',
            });
            break;
          case 'REFRESH_SYSTEM_STATS':
            refreshStats().catch(() => {});
            break;
          case 'REFRESH_WEATHER':
            refreshWeather(action.query).catch(() => {});
            break;
          default:
            break;
        }
      }
    },
    [appendLog, refreshStats, refreshWeather, safeOpenAppTab, sfxEnabled, showToast, theme]
  );

  const sendMessageRef = useRef<
    (
      text: string,
      mode?: 'text' | 'voice',
      vision?: { attachment: VisionAttachment; previewUrl: string },
      extraFiles?: AttachedFileMeta[],
      options?: { skipAppendUser?: boolean; overrideHistory?: Array<{ role: 'user' | 'assistant'; text: string }> }
    ) => Promise<void>
  >(async () => {});

  const workspaceModeRef = useRef(workspaceMode);
  useEffect(() => {
    workspaceModeRef.current = workspaceMode;
  }, [workspaceMode]);

  const voice = useVoiceEngine({
    onFinalTranscript: (transcript) => {
      if (/\bopen workshop|workshop mode|switch to workshop\b/i.test(transcript)) {
        setWorkspaceMode('workshop');
        return;
      }
      if (workspaceModeRef.current === 'workshop') {
        setWorkshopVoiceText(transcript);
      } else {
        sendMessageRef.current(transcript, 'voice').catch(() => {});
      }
    },
    onWakeDetected: () => {
      playHudChime('ping', sfxEnabled);
      showToast('JARVIS Listening', 'Wake word detected.');
      appendLog({
        source: 'voice',
        intent: 'wake_word',
        detail: 'Detected "Hey JARVIS"',
        status: 'ok',
      });
    },
    onError: (msg) => {
      appendLog({ source: 'voice', intent: 'voice_error', detail: msg, status: 'warning' });
    },
  });

  const speakWithPersona = useCallback(
    (text: string, overridePersona?: PersonaMode) => {
      const activePersona = overridePersona ?? persona;
      if (activePersona === 'ultron') {
        voice.speak(text, { pitch: 0.62, rate: 0.88 });
      } else {
        voice.speak(text);
      }
    },
    [persona, voice]
  );

  const handlePersonaChange = useCallback(
    (nextPersona: PersonaMode) => {
      setPersona(nextPersona);
      if (nextPersona === 'ultron') {
        setTheme('ultron');
      } else if (theme === 'ultron') {
        setTheme('cyan');
      }
      playHudChime('command', sfxEnabled);
      showToast('Crew Mode', `${PERSONA_LABELS[nextPersona]} active.`);
      appendLog({
        source: 'user',
        intent: 'set_persona',
        detail: `Switched persona to ${PERSONA_LABELS[nextPersona]}`,
        status: 'ok',
      });
    },
    [appendLog, sfxEnabled, showToast, theme]
  );

  const handleHousePartyComplete = useCallback(() => {
    setHousePartyActive(false);
    setTheme(prePartyThemeRef.current);
    appendLog({
      source: 'system',
      intent: 'house_party_complete',
      detail: 'House Party Protocol cycle complete. HUD restored.',
      status: 'ok',
    });
    speakWithPersona('House Party Protocol engaged. All autonomous suits are online, sir.');
  }, [appendLog, speakWithPersona]);

  const handleNewChat = useCallback(() => {
    const fresh = createThread(persona, responseStyle);
    setThreads((prev) => upsertThread(prev, fresh));
    setActiveThreadId(fresh.id);
    playHudChime('panel_open', sfxEnabled);
    showToast('New Chat', 'Fresh conversation ready.');
  }, [persona, responseStyle, sfxEnabled, showToast]);

  const handleSelectThread = useCallback(
    (id: string) => {
      setActiveThreadId(id);
      playHudChime('ping', sfxEnabled);
    },
    [sfxEnabled]
  );

  const handleRenameThread = useCallback((id: string, title: string) => {
    setThreads((prev) => renameThread(prev, id, title));
  }, []);

  const handleTogglePinThread = useCallback((id: string) => {
    setThreads((prev) => togglePinThread(prev, id));
  }, []);

  const handleDeleteThread = useCallback(
    (id: string) => {
      setThreads((prev) => {
        const remaining = deleteThread(prev, id);
        if (remaining.length === 0) {
          const fresh = createThread(persona, responseStyle);
          setActiveThreadId(fresh.id);
          return [fresh];
        }
        if (id === activeThreadId) {
          setActiveThreadId(remaining[0].id);
        }
        return remaining;
      });
    },
    [activeThreadId, persona, responseStyle]
  );

  const handleSendMessage = useCallback(
    async (
      text: string,
      mode: 'text' | 'voice' = 'text',
      vision?: { attachment: VisionAttachment; previewUrl: string },
      extraFiles?: AttachedFileMeta[],
      options?: { skipAppendUser?: boolean; overrideHistory?: Array<{ role: 'user' | 'assistant'; text: string }> }
    ) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      if (!options?.skipAppendUser && /\b(open workshop|switch to workshop|enter workshop)\b/i.test(trimmed)) {
        setWorkspaceMode('workshop');
        playHudChime('panel_open', sfxEnabled);
        return;
      }
      if (!options?.skipAppendUser && /\b(open chat|focus chat|full screen chat)\b/i.test(trimmed)) {
        setWorkspaceMode('chat');
        playHudChime('panel_open', sfxEnabled);
        return;
      }
      if (!options?.skipAppendUser && /\b(open intel|open tactical|morning briefing|morning protocol)\b/i.test(trimmed)) {
        setIntelInitialTab('briefing');
        setWorkspaceMode('intel');
        if (/morning/i.test(trimmed)) setMorningToken((n) => n + 1);
        playHudChime('panel_open', sfxEnabled);
        return;
      }
      if (!options?.skipAppendUser && /\b(open deep think|strategic planner)\b/i.test(trimmed)) {
        setIntelInitialTab('think');
        setWorkspaceMode('intel');
        playHudChime('panel_open', sfxEnabled);
        return;
      }
      if (!options?.skipAppendUser && /\b(open code lab|code sandbox)\b/i.test(trimmed)) {
        setIntelInitialTab('code');
        setWorkspaceMode('intel');
        playHudChime('panel_open', sfxEnabled);
        return;
      }

      playHudChime('command', sfxEnabled);

      if (!options?.skipAppendUser) {
        const userMsg: ChatTurnMessage = {
          id: `u_${Date.now()}`,
          role: 'user',
          text: trimmed,
          timestamp: new Date().toISOString(),
          inputMode: mode,
          imagePreviewUrl: vision?.previewUrl,
          attachedFiles: extraFiles,
        };
        updateActiveThreadMessages((prev) => [...prev, userMsg], trimmed);
      }

      setBusy(true);
      appendLog({
        source: mode === 'voice' ? 'voice' : 'user',
        intent: vision ? 'vision_command_sent' : 'command_sent',
        detail: vision ? `[${vision.attachment.source}] ${trimmed.slice(0, 120)}` : trimmed.slice(0, 120),
        status: 'ok',
      });

      const history =
        options?.overrideHistory ??
        messagesRef.current
          .filter((m): m is ChatTurnMessage & { role: 'user' | 'assistant' } => m.role !== 'error')
          .slice(-20)
          .map((m) => ({ role: m.role, text: m.text }));

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: trimmed,
            model: chatModel,
            image: vision?.attachment,
            webSearch: webSearchEnabled,
            responseStyle,
            history,
            memories,
            apps,
            todos,
            routines,
            theme,
            persona,
            systemStats,
            weather,
            panelStates,
            currentTimeIso: new Date().toISOString(),
          }),
        });

        const data = (await res.json()) as Partial<ApiChatResponse> & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || `Server error (HTTP ${res.status})`);
        }

        const actions = Array.isArray(data.actions) ? data.actions : [];
        const toolsCalled = Array.isArray(data.toolsCalled) ? data.toolsCalled : [];
        const sources = Array.isArray(data.sources) ? data.sources : undefined;
        if (actions.length > 0) applyClientActions(actions);

        const nextPersonaAction = actions.find((a) => a.type === 'SET_PERSONA');
        const effectivePersona =
          nextPersonaAction && nextPersonaAction.type === 'SET_PERSONA'
            ? nextPersonaAction.persona
            : persona;

        const assistantText = data.reply || 'Command executed, sir.';
        updateActiveThreadMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            text: assistantText,
            timestamp: new Date().toISOString(),
            actions,
            toolsCalled,
            sources,
          },
        ]);

        appendLog({
          source: 'gemini',
          intent: data.intentSummary || 'conversation',
          detail: assistantText.slice(0, 140),
          status: 'ok',
        });

        playHudChime('confirm', sfxEnabled);
        if (accessibilityPrefs.autoSpeak || mode === 'voice') {
          speakWithPersona(assistantText, effectivePersona);
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Could not reach JARVIS server.';
        updateActiveThreadMessages((prev) => [
          ...prev,
          {
            id: `e_${Date.now()}`,
            role: 'error',
            text: errMsg,
            timestamp: new Date().toISOString(),
          },
        ]);
        appendLog({ source: 'gemini', intent: 'api_error', detail: errMsg, status: 'error' });
      } finally {
        setBusy(false);
      }
    },
    [
      accessibilityPrefs.autoSpeak,
      appendLog,
      applyClientActions,
      apps,
      chatModel,
      memories,
      panelStates,
      persona,
      responseStyle,
      routines,
      sfxEnabled,
      speakWithPersona,
      systemStats,
      theme,
      todos,
      updateActiveThreadMessages,
      weather,
      webSearchEnabled,
    ]
  );

  const handleRegenerateLast = useCallback(() => {
    if (busy) return;
    const current = messagesRef.current;
    let lastUserIdx = -1;
    for (let i = current.length - 1; i >= 0; i -= 1) {
      if (current[i].role === 'user') {
        lastUserIdx = i;
        break;
      }
    }
    if (lastUserIdx === -1) return;
    const lastUser = current[lastUserIdx];
    const priorHistory = current
      .slice(0, lastUserIdx)
      .filter((m): m is ChatTurnMessage & { role: 'user' | 'assistant' } => m.role !== 'error')
      .slice(-20)
      .map((m) => ({ role: m.role, text: m.text }));
    updateActiveThreadMessages(() => current.slice(0, lastUserIdx + 1));
    handleSendMessage(lastUser.text, 'text', undefined, undefined, {
      skipAppendUser: true,
      overrideHistory: priorHistory,
    }).catch(() => {});
  }, [busy, handleSendMessage, updateActiveThreadMessages]);

  const handleEditResend = useCallback(
    (messageId: string, nextText: string) => {
      if (busy) return;
      const current = messagesRef.current;
      const idx = current.findIndex((m) => m.id === messageId);
      if (idx === -1) return;
      const prior = current.slice(0, idx);
      const priorHistory = prior
        .filter((m): m is ChatTurnMessage & { role: 'user' | 'assistant' } => m.role !== 'error')
        .slice(-20)
        .map((m) => ({ role: m.role, text: m.text }));
      updateActiveThreadMessages(() => prior);
      handleSendMessage(nextText, 'text', undefined, undefined, {
        overrideHistory: priorHistory,
      }).catch(() => {});
    },
    [busy, handleSendMessage, updateActiveThreadMessages]
  );

  useEffect(() => {
    sendMessageRef.current = handleSendMessage;
  }, [handleSendMessage]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.key === '/') {
        e.preventDefault();
        const el =
          document.getElementById('daily-chat-composer') ??
          document.getElementById('jarvis-command-input');
        el?.focus();
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleNewChat();
        setWorkspaceMode('chat');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleNewChat]);

  const handleRunProtocol = useCallback(
    (protocol: TacticalProtocol) => {
      if (protocol.theme) setTheme(protocol.theme);
      if (protocol.powerPreset) {
        const preset = POWER_PRESETS.find((p) => p.id === protocol.powerPreset);
        if (preset) setPowerAllocation({ ...preset.allocation });
      }
      playHudChime(protocol.actionType === 'house_party' ? 'house_party' : 'protocol', sfxEnabled);
      appendLog({
        source: 'system',
        intent: `protocol_${protocol.actionType}`,
        detail: `Activated ${protocol.label}`,
        status: 'ok',
      });

      if (protocol.actionType === 'morning_briefing') {
        setIntelInitialTab('briefing');
        setWorkspaceMode('intel');
        setMorningToken((n) => n + 1);
        showToast('Morning Protocol', 'Fetching weather, tasks & live web briefing.');
      } else if (protocol.actionType === 'house_party') {
        prePartyThemeRef.current = theme;
        setHousePartyActive(true);
      } else if (protocol.actionType === 'deep_work') {
        handleStartTimerPreset('Deep Work Fortress', 25 * 60, 'pomodoro');
        setPanelStates((prev) => ({ ...prev, timers: 'open', todos: 'open', diagnostics: 'minimized' }));
        setWorkspaceMode('hud');
        speakWithPersona('Deep Work Fortress engaged. Twenty-five minute timer running, sir.');
      } else if (protocol.actionType === 'clean_slate') {
        setPanelStates((prev) => ({
          ...prev,
          log: 'minimized',
          routines: 'minimized',
          diagnostics: 'minimized',
        }));
        showToast('Clean Slate', 'Secondary panels minimized.');
      } else {
        showToast(protocol.label, protocol.subtitle);
        speakWithPersona(`${protocol.label} engaged, sir.`);
      }
    },
    [appendLog, handleStartTimerPreset, sfxEnabled, showToast, speakWithPersona, theme]
  );

  const handleExecuteQuickAction = useCallback(
    (action: QuickActionItem) => {
      if (action.kind === 'protocol') {
        const proto = TACTICAL_PROTOCOLS.find((p) => p.id === action.target);
        if (proto) handleRunProtocol(proto);
        return;
      }
      if (action.kind === 'workspace') {
        if (action.target === 'intel' || action.target === 'workshop' || action.target === 'hud') {
          setWorkspaceMode(action.target);
          playHudChime('panel_open', sfxEnabled);
        }
        return;
      }
      if (action.kind === 'utility') {
        if (action.target === 'toggle_web') {
          setWebSearchEnabled((prev) => {
            const next = !prev;
            showToast('Live Web Grounding', next ? 'Enabled for chat.' : 'Disabled.');
            playHudChime(next ? 'confirm' : 'panel_close', sfxEnabled);
            return next;
          });
        } else if (action.target === 'open_palette') {
          setPaletteOpen(true);
          playHudChime('panel_open', sfxEnabled);
        }
        return;
      }
      if (action.kind === 'prompt') {
        playHudChime('command', sfxEnabled);
        handleSendMessage(action.target, 'text').catch(() => {});
      }
    },
    [handleRunProtocol, handleSendMessage, sfxEnabled, showToast]
  );

  const handleExportBackup = useCallback(() => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      memories,
      todos,
      routines,
      apps,
      workshopProjects,
      workshopOrders,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jarvis-brain-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Backup Exported', 'Memories, tasks, routines, and CAD projects saved.');
  }, [apps, memories, routines, showToast, todos, workshopOrders, workshopProjects]);

  const handleImportBackup = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result ?? '{}')) as Record<string, unknown>;
          if (Array.isArray(parsed.memories)) setMemories(parsed.memories as MemoryItem[]);
          if (Array.isArray(parsed.todos)) setTodos(parsed.todos as TodoItem[]);
          if (Array.isArray(parsed.routines)) setRoutines(parsed.routines as RoutineEntry[]);
          if (Array.isArray(parsed.apps)) setApps(parsed.apps as AppEntry[]);
          if (Array.isArray(parsed.workshopProjects)) {
            setWorkshopProjects(parsed.workshopProjects as WorkshopProject[]);
          }
          if (Array.isArray(parsed.workshopOrders)) {
            setWorkshopOrders(parsed.workshopOrders as PartOrderSpec[]);
          }
          showToast('Backup Restored', 'JARVIS memory vault and workshop synced.');
          playHudChime('unlock', sfxEnabled);
        } catch {
          showToast('Import Failed', 'Invalid backup JSON file.');
        }
      };
      reader.readAsText(file);
    },
    [sfxEnabled, showToast]
  );

  const hiddenPanels = useMemo(
    () => ALL_PANEL_IDS.filter((id) => panelStates[id] === 'closed'),
    [panelStates]
  );

  const reactorMode: ReactorMode =
    stage !== 'online'
      ? 'locked'
      : busy
        ? 'thinking'
        : voice.isListening
          ? 'listening'
          : voice.isSpeaking
            ? 'speaking'
            : 'idle';

  const clockString = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const dateString = now.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <div className="min-h-screen text-[#E6F4F9]">
      {stage === 'auth' && (
        <BiometricAuthGate
          sfxEnabled={sfxEnabled}
          onAuthenticated={(method) => {
            setAuthMethod(method);
            setStage('boot');
          }}
        />
      )}

      {stage === 'boot' && (
        <BootSequenceOverlay
          method={authMethod}
          onComplete={() => {
            setStage('online');
            if (askPermissionsOnEntry) {
              setPermissionsModalOpen(true);
            }
            playHudChime('unlock', sfxEnabled);
            appendLog({
              source: 'system',
              intent: 'boot_complete',
              detail: `All systems online (authenticated via ${authMethod}).`,
              status: 'ok',
            });
            speakWithPersona('All systems are online. Good to see you, sir.');
          }}
        />
      )}

      <PermissionsModal
        open={permissionsModalOpen}
        statuses={permissions}
        askOnEntry={askPermissionsOnEntry}
        onToggleAskOnEntry={setAskPermissionsOnEntry}
        onRequestPermission={handleRequestPermission}
        onOpenDesktopBridge={() => {
          setDesktopInitialSubTab('bridge');
          setWorkspaceMode('desktop');
          setPermissionsModalOpen(false);
        }}
        onClose={() => setPermissionsModalOpen(false)}
      />

      {housePartyActive && (
        <HousePartyOverlay
          onThemeFlash={(nextTheme) => setTheme(nextTheme)}
          onComplete={handleHousePartyComplete}
        />
      )}

      {/* Notification Toast */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-40">
          <div
            role="status"
            className="hud-panel flex max-w-sm items-start gap-3 rounded-md px-4 py-3"
          >
            <Bell className="mt-0.5 h-4 w-4 shrink-0 hud-accent-text" />
            <div>
              <p className="font-display text-xs font-semibold hud-accent-text">{toast.title}</p>
              <p className="text-xs text-slate-300">{toast.detail}</p>
            </div>
          </div>
        </div>
      )}

      {/* Skip link for keyboard & screen-reader users */}
      <a
        href="#main-workspace"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded focus:bg-[#00f0ff] focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-[#04070d]"
      >
        Skip to main content
      </a>

      {/* Google Maps Demo Key Quota Banner (Case A) */}
      {gmpQuotaExceeded && (
        <div className="sticky top-0 z-50 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-xs text-amber-900 shadow-sm md:text-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-amber-950 underline hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Top HUD Status & Navigation Ribbon */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#04070D]/88 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-4 py-2.5 lg:px-6">
          <div className="flex items-center gap-2.5">
            <span className="font-display text-lg font-bold tracking-[0.16em] hud-accent-text hud-glow-cyan whitespace-nowrap shrink-0">
              JARVIS
            </span>
            <span
              className={`hidden 2xl:inline font-mono text-[11px] tracking-wider whitespace-nowrap shrink-0 ${
                stage === 'online' ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {stage === 'online' ? '● ONLINE' : '● LOCKED'}
            </span>

            {/* Workspace Mode Switcher: HUD vs Chat vs Intel vs Workshop */}
            <nav aria-label="Workspace switcher" className="ml-1 flex items-center gap-0.5 rounded border border-white/15 bg-slate-950/80 p-0.5">
              <button
                type="button"
                onClick={() => {
                  setWorkspaceMode('hud');
                  playHudChime('ping', sfxEnabled);
                }}
                aria-pressed={workspaceMode === 'hud'}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  workspaceMode === 'hud'
                    ? 'hud-accent-btn font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <LayoutDashboard className="h-3 w-3" />
                HUD
              </button>
              <button
                type="button"
                onClick={() => {
                  setWorkspaceMode('chat');
                  playHudChime('panel_open', sfxEnabled);
                }}
                aria-pressed={workspaceMode === 'chat'}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  workspaceMode === 'chat'
                    ? 'bg-[#00f0ff] text-[#060a0f] font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <MessageSquare className="h-3 w-3" />
                Chat
              </button>
              <button
                type="button"
                onClick={() => {
                  setWorkspaceMode('intel');
                  playHudChime('panel_open', sfxEnabled);
                }}
                aria-pressed={workspaceMode === 'intel'}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  workspaceMode === 'intel'
                    ? 'bg-[#00f0ff] text-[#060a0f] font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Radio className="h-3 w-3" />
                Intel
              </button>
              <button
                type="button"
                onClick={() => {
                  setWorkspaceMode('workshop');
                  playHudChime('panel_open', sfxEnabled);
                }}
                aria-pressed={workspaceMode === 'workshop'}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  workspaceMode === 'workshop'
                    ? 'bg-[#00f0ff] text-[#060a0f] font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Wrench className="h-3 w-3" />
                Workshop
              </button>
              <button
                type="button"
                onClick={() => {
                  setWorkspaceMode('labs');
                  playHudChime('panel_open', sfxEnabled);
                }}
                aria-pressed={workspaceMode === 'labs'}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  workspaceMode === 'labs'
                    ? 'bg-[#ffb020] text-[#060a0f] font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Sparkles className="h-3 w-3" />
                Labs
              </button>
              <button
                type="button"
                onClick={() => {
                  setWorkspaceMode('desktop');
                  playHudChime('panel_open', sfxEnabled);
                }}
                aria-pressed={workspaceMode === 'desktop'}
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  workspaceMode === 'desktop'
                    ? 'bg-[#00f0ff] text-[#060a0f] font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Laptop className="h-3 w-3" />
                Desktop
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
            <span className="font-semibold hud-accent-text whitespace-nowrap" data-testid="live-clock">
              {clockString}
            </span>
            <span className="hidden 2xl:inline text-slate-400" aria-hidden="true">·</span>
            <span className="hidden 2xl:inline text-slate-400 whitespace-nowrap">{dateString}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Theme Switcher */}
            <div className="flex items-center gap-1 rounded border border-white/15 bg-slate-950/75 p-0.5">
              <Palette className="ml-1.5 h-3 w-3 text-slate-400" />
              {(['cyan', 'ironman', 'stealth', 'ultron'] as HudTheme[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTheme(t);
                    playHudChime('ping', sfxEnabled);
                    appendLog({
                      source: 'user',
                      intent: 'set_theme',
                      detail: `Theme switched to ${THEME_LABELS[t]}`,
                      status: 'ok',
                    });
                  }}
                  aria-pressed={theme === t}
                  className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    theme === t
                      ? 'hud-accent-btn font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t === 'cyan'
                    ? 'Cyan'
                    : t === 'ironman'
                      ? 'Iron Man'
                      : t === 'ultron'
                        ? 'Ultron'
                        : 'Stealth'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open Command Palette"
              title="Command Palette (Ctrl+K)"
              className="inline-flex h-7 items-center gap-1 rounded border border-[#00f0ff]/35 bg-[#00f0ff]/10 px-2 text-[11px] font-mono text-[#00f0ff] hover:bg-[#00f0ff]/20 whitespace-nowrap shrink-0"
            >
              <Command className="h-3 w-3" />
              K
            </button>

            <button
              type="button"
              onClick={() => setSfxEnabled((prev) => !prev)}
              aria-pressed={sfxEnabled}
              aria-label={sfxEnabled ? 'Disable sci-fi sound effects' : 'Enable sci-fi sound effects'}
              className={`inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                sfxEnabled
                  ? 'border-white/20 bg-slate-950/70 hud-accent-text hover:bg-white/10'
                  : 'border-white/10 bg-slate-950/50 text-slate-500 hover:text-slate-300'
              }`}
            >
              {sfxEnabled ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
              SFX
            </button>

            <AccessibilityMenu
              prefs={accessibilityPrefs}
              onChange={(next) => {
                setAccessibilityPrefs(next);
                playHudChime('ping', sfxEnabled);
              }}
            />

            <CloudAuthControl
              memories={memories}
              todos={todos}
              threads={threads}
              onApplyCloudWorkspace={(cloud) => {
                setMemories(cloud.memories);
                setTodos(cloud.todos);
                if (cloud.threads.length > 0) {
                  setThreads(cloud.threads);
                  setActiveThreadId(cloud.threads[0].id);
                }
              }}
              onToast={showToast}
            />

            <button
              type="button"
              onClick={() => setPermissionsModalOpen(true)}
              aria-label="Laptop Permissions"
              title="Laptop Access & Permissions"
              className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#00f0ff]/35 bg-[#00f0ff]/10 text-[#00f0ff] hover:bg-[#00f0ff]/20 shrink-0"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setStage('auth')}
              aria-label="Lock and replay Face ID verification"
              className="inline-flex h-7 items-center gap-1 rounded border border-white/15 bg-slate-950/70 px-2 text-[11px] text-slate-300 hover:bg-white/10 whitespace-nowrap shrink-0"
            >
              <ScanFace className="h-3 w-3" />
              Face ID
            </button>
          </div>
        </div>

        {/* Restore Closed Panels Bar */}
        {hiddenPanels.length > 0 && (
          <div className="border-t border-white/10 bg-slate-950/60 px-4 py-1.5 lg:px-6">
            <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-2 text-[11px]">
              <span className="text-slate-400">Closed panels:</span>
              {hiddenPanels.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handlePanelStateChange(id, 'open')}
                  className="inline-flex items-center gap-1 rounded border border-white/20 bg-white/5 px-2 py-0.5 hud-accent-text hover:bg-white/15"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  {PANEL_LABELS[id]}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPanelStates({ ...DEFAULT_PANEL_STATES })}
                className="ml-auto text-slate-400 hover:text-white"
              >
                Restore All
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Command Palette Overlay (Ctrl/Cmd+K) */}
      <CommandPalette
        open={paletteOpen}
        apps={apps}
        onClose={() => setPaletteOpen(false)}
        onSwitchMode={(mode) => {
          setWorkspaceMode(mode);
          playHudChime('panel_open', sfxEnabled);
        }}
        onNewChat={() => {
          handleNewChat();
          setWorkspaceMode('chat');
        }}
        onToggleHighContrast={() =>
          setAccessibilityPrefs((prev) => ({ ...prev, highContrast: !prev.highContrast }))
        }
        onToggleAutoSpeak={() =>
          setAccessibilityPrefs((prev) => ({ ...prev, autoSpeak: !prev.autoSpeak }))
        }
        onRunProtocol={handleRunProtocol}
        onSetTheme={(nextTheme) => {
          setTheme(nextTheme);
          playHudChime('ping', sfxEnabled);
        }}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        onQuickPrompt={(prompt) => {
          setWorkspaceMode('chat');
          handleSendMessage(prompt, 'text').catch(() => {});
        }}
      />

      {/* Workshop Workspace OR Intel Hub OR Focus Chat OR Main 3-Column HUD */}
      {workspaceMode === 'workshop' ? (
        <WorkshopView
          projects={workshopProjects}
          orders={workshopOrders}
          sfxEnabled={sfxEnabled}
          isListening={voice.isListening}
          recognitionSupported={voice.recognitionSupported}
          lastVoiceTranscript={workshopVoiceText}
          onUpdateProjects={setWorkshopProjects}
          onUpdateOrders={setWorkshopOrders}
          onSpeak={(text) => voice.speak(text, { pitch: 0.9, rate: 0.98 })}
          onStartVoice={() => voice.startListening({ continuous: false, wakeWord: false })}
          onStopVoice={voice.stopListening}
          onToast={showToast}
        />
      ) : workspaceMode === 'chat' ? (
        <main id="main-workspace" className="mx-auto max-w-[1600px] px-4 py-4 lg:px-6">
          <DailyChatView
            threads={threads}
            activeThreadId={activeThread?.id ?? activeThreadId}
            messages={messages}
            busy={busy}
            persona={persona}
            responseStyle={responseStyle}
            webSearchEnabled={webSearchEnabled}
            isListening={voice.isListening}
            liveTranscript={voice.liveTranscript}
            recognitionSupported={voice.recognitionSupported}
            ttsSupported={voice.ttsSupported}
            isSpeaking={voice.isSpeaking}
            autoSpeak={accessibilityPrefs.autoSpeak}
            onSelectThread={handleSelectThread}
            onNewThread={handleNewChat}
            onRenameThread={handleRenameThread}
            onTogglePinThread={handleTogglePinThread}
            onDeleteThread={handleDeleteThread}
            onPersonaChange={handlePersonaChange}
            onResponseStyleChange={setResponseStyle}
            chatModel={chatModel}
            onChatModelChange={setChatModel}
            onToggleWebSearch={() => {
              setWebSearchEnabled((prev) => !prev);
              playHudChime('ping', sfxEnabled);
            }}
            onToggleAutoSpeak={() =>
              setAccessibilityPrefs((prev) => ({ ...prev, autoSpeak: !prev.autoSpeak }))
            }
            onSendMessage={(text, mode, vision, extraFiles) => {
              handleSendMessage(text, mode, vision, extraFiles).catch(() => {});
            }}
            onRegenerateLast={handleRegenerateLast}
            onEditResend={handleEditResend}
            onSpeakMessage={(text) => speakWithPersona(text)}
            onStopSpeaking={voice.stopSpeaking}
            onStartPushToTalk={() => voice.startListening({ continuous: false, wakeWord: false })}
            onStopListening={voice.stopListening}
            onError={(msg) => showToast('Attachment Notice', msg)}
          />
        </main>
      ) : workspaceMode === 'labs' ? (
        <LabsView
          weather={weather}
          memories={memories}
          todos={todos}
          threads={threads}
          initialTab={getInitialLabsTab()}
          onOpenThread={(id) => {
            setActiveThreadId(id);
            setWorkspaceMode('chat');
          }}
          onToast={showToast}
        />
      ) : workspaceMode === 'desktop' ? (
        <DesktopView
          permissions={permissions}
          systemStats={systemStats}
          bridgeUrl={bridgeUrl}
          bridgeToken={bridgeToken}
          bridgeConnected={bridgeConnected}
          initialSubTab={desktopInitialSubTab}
          onChangeBridgeConfig={(url, token) => {
            setBridgeUrl(url);
            setBridgeToken(token);
          }}
          onTestBridge={handleTestBridge}
          onRequestPermission={handleRequestPermission}
          onOpenPermissionsModal={() => setPermissionsModalOpen(true)}
          onToast={showToast}
        />
      ) : workspaceMode === 'intel' ? (
        <IntelView
          weather={weather}
          openTodosCount={todos.filter((t) => !t.done).length}
          sfxEnabled={sfxEnabled}
          initialTab={intelInitialTab}
          autoRunMorningToken={morningToken}
          powerAllocation={powerAllocation}
          onChangePowerAllocation={setPowerAllocation}
          onSpeak={(text) => speakWithPersona(text)}
          onAddTodos={(items) => {
            const added: TodoItem[] = items.map((text, idx) => ({
              id: `todo_${Date.now()}_${idx}`,
              text,
              done: false,
              createdAt: new Date().toISOString(),
            }));
            setTodos((prev) => [...added, ...prev]);
            showToast('Tasks Added', `${added.length} strategic steps added to To-Do Notes.`);
          }}
          onRunProtocol={handleRunProtocol}
          onToast={showToast}
        />
      ) : (
      <main id="main-workspace" className="mx-auto max-w-[1600px] space-y-4 px-4 py-4 lg:px-6">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[324px_minmax(0,1fr)_332px]">
        {/* Left Telemetry & Apps Column */}
        <div className="space-y-4">
          <SystemMonitorPanel
            stats={systemStats}
            state={panelStates.system}
            onStateChange={handlePanelStateChange}
            onRefresh={() => refreshStats().catch(() => {})}
          />
          <WeatherGeoPanel
            weather={weather}
            loading={weatherLoading}
            error={weatherError}
            state={panelStates.weather}
            onStateChange={handlePanelStateChange}
            onRefreshCurrent={() => refreshWeather().catch(() => {})}
            onSearchCity={(city) => refreshWeather(city).catch(() => {})}
          />
          <QuickLaunchPanel
            apps={apps}
            state={panelStates.apps}
            onStateChange={handlePanelStateChange}
            onAddApp={(name, url, aliasesRaw) => {
              const safeUrl = sanitizeExternalUrl(url);
              if (!safeUrl) return { ok: false, error: 'Invalid http/https URL.' };
              const aliases = aliasesRaw
                .split(',')
                .map((s) => s.trim().toLowerCase())
                .filter(Boolean);
              const entry: AppEntry = {
                id: normalizeKey(name) || `custom_${Date.now()}`,
                name: name.trim(),
                url: safeUrl,
                aliases: Array.from(new Set([name.trim().toLowerCase(), ...aliases])),
                category: 'Custom',
                isCustom: true,
              };
              setApps((prev) => [...prev.filter((a) => a.id !== entry.id), entry]);
              appendLog({
                source: 'user',
                intent: 'add_app_alias',
                detail: `Saved shortcut ${entry.name} (${entry.url})`,
                status: 'ok',
              });
              return { ok: true };
            }}
            onRemoveApp={(id) => {
              setApps((prev) => prev.filter((a) => a.id !== id));
              appendLog({
                source: 'user',
                intent: 'remove_app_alias',
                detail: `Removed shortcut ${id}`,
                status: 'ok',
              });
            }}
            onAppLaunched={(app) =>
              appendLog({
                source: 'user',
                intent: 'launch_app',
                detail: `Opened ${app.name}`,
                status: 'ok',
              })
            }
          />
        </div>

        {/* Center Arc Reactor, Command Console, Routines & Log */}
        <div className="space-y-4">
          <div className="hud-panel flex flex-col items-center justify-center rounded-md py-5 px-4">
            <ArcReactorVisualizer
              mode={reactorMode}
              audioLevel={voice.audioLevel}
              theme={theme}
              size={208}
              onCoreClick={() => {
                if (voice.isListening) voice.stopListening();
                else voice.startListening({ continuous: false, wakeWord: false });
              }}
            />
            <p className="mt-1.5 text-center text-xs text-slate-400">
              Click the arc core to speak · Theme: {THEME_LABELS[theme]}
            </p>
            <QuickActionBar
              actions={quickActions}
              sfxEnabled={sfxEnabled}
              sfxVolume={sfxVolume}
              webSearchEnabled={webSearchEnabled}
              onExecute={handleExecuteQuickAction}
              onChangeActions={setQuickActions}
              onChangeSfxVolume={setSfxVolume}
            />
          </div>

          <ChatConsole
            messages={messages}
            busy={busy}
            persona={persona}
            isListening={voice.isListening}
            continuousMode={voice.continuousMode}
            wakeArmed={voice.wakeArmed}
            liveTranscript={voice.liveTranscript}
            recognitionSupported={voice.recognitionSupported}
            ttsSupported={voice.ttsSupported}
            isSpeaking={voice.isSpeaking}
            muted={voice.muted}
            voiceURI={voice.voiceURI}
            voices={voice.voices}
            responseStyle={responseStyle}
            webSearchEnabled={webSearchEnabled}
            onToggleWebSearch={() => {
              setWebSearchEnabled((prev) => !prev);
              playHudChime('ping', sfxEnabled);
            }}
            onResponseStyleChange={setResponseStyle}
            onNewChat={handleNewChat}
            onExpandChat={() => {
              setWorkspaceMode('chat');
              playHudChime('panel_open', sfxEnabled);
            }}
            onRegenerateLast={handleRegenerateLast}
            onSpeakMessage={(text) => speakWithPersona(text)}
            onStopSpeaking={voice.stopSpeaking}
            onPersonaChange={handlePersonaChange}
            onSendMessage={(text, mode, vision) => {
              handleSendMessage(text, mode, vision).catch(() => {});
            }}
            onStartPushToTalk={() => voice.startListening({ continuous: false, wakeWord: false })}
            onStopListening={voice.stopListening}
            onToggleContinuous={voice.toggleContinuousMode}
            onToggleWakeWord={voice.toggleWakeWordMode}
            onToggleMute={() => voice.setMuted(!voice.muted)}
            onVoiceChange={voice.setVoiceURI}
            onVisionError={(msg) => {
              playHudChime('alert', sfxEnabled);
              showToast('Vision Mode Notice', msg);
              appendLog({ source: 'system', intent: 'vision_error', detail: msg, status: 'warning' });
            }}
          />

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <RoutinesPanel
              routines={routines}
              state={panelStates.routines}
              onStateChange={handlePanelStateChange}
              onRunRoutine={handleRunRoutine}
              onAddRoutine={(r) => {
                const created: RoutineEntry = {
                  ...r,
                  id: normalizeKey(r.name) || `routine_${Date.now()}`,
                  isBuiltIn: false,
                };
                setRoutines((prev) => [...prev, created]);
                appendLog({
                  source: 'user',
                  intent: 'create_routine',
                  detail: `Created routine ${created.name}`,
                  status: 'ok',
                });
              }}
              onDeleteRoutine={(id) => setRoutines((prev) => prev.filter((r) => r.id !== id))}
            />

            <ActivityLogPanel
              logs={logs}
              state={panelStates.log}
              onStateChange={handlePanelStateChange}
              onClearLogs={() => setLogs([])}
            />
          </div>
        </div>

        {/* Right Memory, Timers & To-Dos Column */}
        <div className="space-y-4">
          <MemoryVaultPanel
            memories={memories}
            state={panelStates.memory}
            onStateChange={handlePanelStateChange}
            onSaveMemory={(k, v) => {
              const secretCheck = detectSensitiveSecret(k, v);
              if (secretCheck.blocked) {
                showToast('Secret Blocked', secretCheck.reason || 'Credentials cannot be saved in plain text.');
                appendLog({
                  source: 'user',
                  intent: 'memory_blocked',
                  detail: `Refused sensitive key "${k}"`,
                  status: 'warning',
                });
                return;
              }
              const res = upsertMemory(memories, k, v);
              setMemories(res.memories);
              appendLog({
                source: 'user',
                intent: res.replaced ? 'memory_update' : 'memory_save',
                detail: `${res.item.key} = ${res.item.value}`,
                status: 'ok',
              });
            }}
            onDeleteMemory={(k) => {
              setMemories((prev) => deleteMemoryByKey(prev, k).memories);
              appendLog({
                source: 'user',
                intent: 'memory_delete',
                detail: `Deleted ${k}`,
                status: 'ok',
              });
            }}
            onClearAll={() => {
              setMemories([]);
              appendLog({
                source: 'user',
                intent: 'memory_clear',
                detail: 'Cleared all memories.',
                status: 'warning',
              });
            }}
          />

          <TimersPanel
            timer={timer}
            state={panelStates.timers}
            onStateChange={handlePanelStateChange}
            onStartPreset={handleStartTimerPreset}
            onToggleRun={() => setTimer((prev) => ({ ...prev, running: !prev.running }))}
            onReset={() =>
              setTimer((prev) => ({
                ...prev,
                remainingSeconds: prev.totalSeconds,
                running: false,
              }))
            }
          />

          <TodoNotesPanel
            todos={todos}
            state={panelStates.todos}
            onStateChange={handlePanelStateChange}
            onAddTodo={(text) => {
              const todo: TodoItem = {
                id: `todo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                text,
                done: false,
                createdAt: new Date().toISOString(),
              };
              setTodos((prev) => [todo, ...prev]);
              appendLog({ source: 'user', intent: 'add_todo', detail: text, status: 'ok' });
            }}
            onToggleTodo={(id) => {
              setTodos((prev) =>
                prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t))
              );
            }}
            onDeleteTodo={(id) => setTodos((prev) => prev.filter((t) => t.id !== id))}
            onClearDone={() => setTodos((prev) => prev.filter((t) => !t.done))}
          />
        </div>
        </div>

        {/* Full-Width Interactive Deep Diagnostics Panel */}
        <DiagnosticsPanel
          state={panelStates.diagnostics}
          onStateChange={handlePanelStateChange}
        />
      </main>
      )}
    </div>
  );
}
