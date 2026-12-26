import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Bell,
  Command,
  Play,
  RotateCcw,
  ScanFace,
  SlidersHorizontal,
  Timer,
  Volume2,
  VolumeX,
  X,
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
  TACTICAL_PROTOCOLS,
  type TacticalProtocol,
} from '../shared/intel';
import {
  detectVideoCommand,
  type VideoResult,
} from '../shared/video';
import { detectDiagnosticsCommand } from '../shared/selfTest';
import { matchFastPathCommand } from '../shared/fastPath';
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
import { MemoryVaultPanel } from './components/MemoryVaultPanel';
import { QuickLaunchPanel } from './components/QuickLaunchPanel';
import { RoutinesPanel } from './components/RoutinesPanel';
import { SystemMonitorPanel } from './components/SystemMonitorPanel';
import { TimersPanel, type ActiveTimerState } from './components/TimersPanel';
import { TodoNotesPanel } from './components/TodoNotesPanel';
import { VideoPlayerStage } from './components/VideoPlayerStage';
import { SelfTestOverlay } from './components/SelfTestOverlay';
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

function getInitialWorkspace(): 'hud' | 'chat' | 'workshop' | 'labs' | 'desktop' {
  if (typeof window === 'undefined') return 'hud';
  const view = new URLSearchParams(window.location.search).get('view');
  if (view === 'workshop') return 'workshop';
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
  const [workspaceMode, setWorkspaceMode] = useState<'hud' | 'chat' | 'workshop' | 'labs' | 'desktop'>(() =>
    getInitialWorkspace()
  );
  const [desktopInitialSubTab, setDesktopInitialSubTab] = useState<'control' | 'files' | 'bridge' | 'permissions'>('control');
  const [permissionsModalOpen, setPermissionsModalOpen] = useState<boolean>(() =>
    shouldOpenPermissionsFromUrl()
  );
  const [askPermissionsOnEntry, setAskPermissionsOnEntry] = useState<boolean>(false);
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [selfTestOpen, setSelfTestOpen] = useState(false);
  const [videoState, setVideoState] = useState<{
    open: boolean;
    query: string;
    results: VideoResult[];
    activeIndex: number;
    loading: boolean;
    error: string | null;
  }>({
    open: false,
    query: '',
    results: [],
    activeIndex: 0,
    loading: false,
    error: null,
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
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [webSearchEnabled, setWebSearchEnabled] = useState(false);
  const [chatModel, setChatModel] = useState<ChatModelId>(() => {
    try {
      return sanitizeChatModel(localStorage.getItem('jarvis_chat_model_v2'));
    } catch {
      return 'gemini-3.5-flash-lite';
    }
  });
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [responseStyle, setResponseStyle] = useState<ResponseStyle>(() => loadResponseStyle());
  const [accessibilityPrefs, setAccessibilityPrefs] = useState<AccessibilityPrefs>(() =>
    loadAccessibilityPrefs()
  );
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
      localStorage.setItem('jarvis_chat_model_v2', chatModel);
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
          case 'PLAY_VIDEO':
            playVideoInHudRef.current(action.query, false).catch(() => {});
            break;
          case 'CONTROL_VIDEO':
            if (action.action === 'close') {
              setVideoState((prev) => ({ ...prev, open: false, loading: false }));
            } else {
              setVideoState((prev) =>
                prev.results.length > 1
                  ? { ...prev, activeIndex: (prev.activeIndex + 1) % prev.results.length }
                  : prev
              );
            }
            break;
          default:
            break;
        }
      }
    },
    [appendLog, refreshStats, refreshWeather, safeOpenAppTab, sfxEnabled, showToast, theme]
  );

  const playVideoInHudRef = useRef<(query: string, echoChat?: boolean) => Promise<void>>(async () => {});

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

  const playVideoInHud = useCallback(
    async (rawQuery: string, echoChat = true) => {
      const query = rawQuery.trim();
      if (!query) return;

      const startReply = `Video playing — command running. Pulling up "${query}" right here in the HUD.`;
      setWorkspaceMode('hud');
      setVideoState({
        open: true,
        query,
        results: [],
        activeIndex: 0,
        loading: true,
        error: null,
      });

      if (echoChat) {
        updateActiveThreadMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            text: startReply,
            timestamp: new Date().toISOString(),
            toolsCalled: ['play_video'],
          },
        ]);
      }

      speakWithPersona('Video playing — command running.');
      playHudChime('confirm', sfxEnabled);
      appendLog({
        source: 'tool',
        intent: 'play_video',
        detail: `Playing "${query}" inside HUD`,
        status: 'ok',
      });

      try {
        const res = await fetch(`/api/video/search?q=${encodeURIComponent(query)}`);
        const data = (await res.json()) as { results?: VideoResult[]; error?: string };
        if (!res.ok || !Array.isArray(data.results) || data.results.length === 0) {
          throw new Error(data.error || `No playable videos found for "${query}".`);
        }

        const first = data.results[0];
        setVideoState({
          open: true,
          query,
          results: data.results,
          activeIndex: 0,
          loading: false,
          error: null,
        });
        showToast('Video Playing', first.title);
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Unable to load video right now.';
        setVideoState((prev) => ({
          ...prev,
          loading: false,
          error: errMsg,
        }));
        appendLog({
          source: 'tool',
          intent: 'play_video_error',
          detail: errMsg,
          status: 'warning',
        });
      }
    },
    [appendLog, sfxEnabled, showToast, speakWithPersona, updateActiveThreadMessages]
  );

  useEffect(() => {
    playVideoInHudRef.current = playVideoInHud;
  }, [playVideoInHud]);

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

      // Instant fast-path for "run diagnostics" / "self-test" right inside the HUD
      if (!options?.skipAppendUser && !vision && detectDiagnosticsCommand(trimmed)) {
        updateActiveThreadMessages(
          (prev) => [
            ...prev,
            {
              id: `u_${Date.now()}`,
              role: 'user',
              text: trimmed,
              timestamp: new Date().toISOString(),
              inputMode: mode,
            },
            {
              id: `a_${Date.now() + 1}`,
              role: 'assistant',
              text: 'Initiating interactive diagnostic self-test protocol — checking memory, network latency, audio synthesis, and camera/mic permissions.',
              timestamp: new Date().toISOString(),
              toolsCalled: ['self_test'],
            },
          ],
          trimmed
        );
        playHudChime('protocol', sfxEnabled);
        setSelfTestOpen(true);
        appendLog({
          source: mode === 'voice' ? 'voice' : 'user',
          intent: 'run_diagnostics',
          detail: 'Launched interactive diagnostic self-test protocol.',
          status: 'ok',
        });
        return;
      }

      // Instant fast-path for "play ...", "next video", and "stop video" right inside the HUD
      if (!options?.skipAppendUser && !vision) {
        const videoCmd = detectVideoCommand(trimmed);
        if (videoCmd) {
          updateActiveThreadMessages(
            (prev) => [
              ...prev,
              {
                id: `u_${Date.now()}`,
                role: 'user',
                text: trimmed,
                timestamp: new Date().toISOString(),
                inputMode: mode,
              },
            ],
            trimmed
          );
          if (videoCmd.kind === 'play') {
            await playVideoInHud(videoCmd.query, true);
            return;
          }
          if (videoCmd.kind === 'close') {
            setVideoState((prev) => ({ ...prev, open: false, loading: false }));
            const reply = 'Video closed.';
            updateActiveThreadMessages((prev) => [
              ...prev,
              {
                id: `a_${Date.now()}`,
                role: 'assistant',
                text: reply,
                timestamp: new Date().toISOString(),
                toolsCalled: ['control_video'],
              },
            ]);
            speakWithPersona(reply);
            return;
          }
          if (videoCmd.kind === 'next') {
            setVideoState((prev) => {
              if (!prev.open || prev.results.length <= 1) return prev;
              const nextIdx = (prev.activeIndex + 1) % prev.results.length;
              showToast('Next Video', prev.results[nextIdx]?.title || 'Playing next');
              return { ...prev, activeIndex: nextIdx };
            });
            const reply = 'Switching to the next video — command running.';
            updateActiveThreadMessages((prev) => [
              ...prev,
              {
                id: `a_${Date.now()}`,
                role: 'assistant',
                text: reply,
                timestamp: new Date().toISOString(),
                toolsCalled: ['control_video'],
              },
            ]);
            speakWithPersona(reply);
            return;
          }
        }
      }

      // Instant local fast-path for everyday commands (time, date, weather, timers, to-dos, themes)
      if (!options?.skipAppendUser && !vision) {
        const fast = matchFastPathCommand(trimmed, { weather, todos });
        if (fast) {
          if (fast.actions.length > 0) applyClientActions(fast.actions);
          updateActiveThreadMessages(
            (prev) => [
              ...prev,
              {
                id: `u_${Date.now()}`,
                role: 'user',
                text: trimmed,
                timestamp: new Date().toISOString(),
                inputMode: mode,
              },
              {
                id: `a_${Date.now() + 1}`,
                role: 'assistant',
                text: fast.reply,
                timestamp: new Date().toISOString(),
                actions: fast.actions,
                toolsCalled: fast.toolsCalled,
              },
            ],
            trimmed
          );
          playHudChime('confirm', sfxEnabled);
          if (accessibilityPrefs.autoSpeak || mode === 'voice') {
            speakWithPersona(fast.reply);
          }
          appendLog({
            source: mode === 'voice' ? 'voice' : 'user',
            intent: fast.toolsCalled[0] || 'fast_path',
            detail: fast.reply.slice(0, 140),
            status: 'ok',
          });
          return;
        }
      }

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
          .slice(-10)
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
      .slice(-10)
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
        .slice(-10)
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
      playHudChime(protocol.actionType === 'house_party' ? 'house_party' : 'protocol', sfxEnabled);
      appendLog({
        source: 'system',
        intent: `protocol_${protocol.actionType}`,
        detail: `Activated ${protocol.label}`,
        status: 'ok',
      });

      if (protocol.actionType === 'morning_briefing') {
        setWorkspaceMode('hud');
        refreshWeather().catch(() => {});
        playVideoInHud('morning chill lofi beats', true).catch(() => {});
      } else if (protocol.actionType === 'house_party') {
        prePartyThemeRef.current = theme;
        setHousePartyActive(true);
      } else if (protocol.actionType === 'deep_work') {
        handleStartTimerPreset('Deep Work Focus', 25 * 60, 'pomodoro');
        setWorkspaceMode('hud');
        speakWithPersona('Focus mode engaged. Twenty-five minute timer running.');
      } else if (protocol.actionType === 'clean_slate') {
        setVideoState((prev) => ({ ...prev, open: false }));
        setExtrasOpen(false);
        showToast('Clean Slate', 'HUD cleared and ready.');
      } else {
        showToast(protocol.label, protocol.subtitle);
        speakWithPersona(`${protocol.label} engaged.`);
      }
    },
    [appendLog, handleStartTimerPreset, playVideoInHud, refreshWeather, sfxEnabled, showToast, speakWithPersona, theme]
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
            playHudChime('unlock', sfxEnabled);
            appendLog({
              source: 'system',
              intent: 'boot_complete',
              detail: `All systems online (authenticated via ${authMethod}).`,
              status: 'ok',
            });
            speakWithPersona('Ready whenever you are. Just ask me to play a video or help out.');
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

      <SelfTestOverlay
        open={selfTestOpen}
        onClose={() => setSelfTestOpen(false)}
        onSpeak={(text) => speakWithPersona(text)}
        onCompleteLog={(summary) =>
          appendLog({
            source: 'system',
            intent: 'self_test_complete',
            detail: summary,
            status: 'ok',
          })
        }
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

      {/* Calm, Minimal Top HUD Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#04070D]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-3 px-4 py-3 lg:px-6">
          <div className="flex items-center gap-3">
            {workspaceMode !== 'hud' && (
              <button
                type="button"
                onClick={() => {
                  setWorkspaceMode('hud');
                  playHudChime('ping', sfxEnabled);
                }}
                aria-label="Back to HUD"
                className="inline-flex h-8 items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 text-xs text-slate-200 hover:bg-white/15"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                HUD
              </button>
            )}
            <span className="font-display text-lg font-bold tracking-[0.2em] hud-accent-text hud-glow-cyan whitespace-nowrap">
              JARVIS
            </span>
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 font-mono text-[11px] tracking-wider whitespace-nowrap ${
                stage === 'online' ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  stage === 'online' ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              {stage === 'online' ? 'ONLINE' : 'LOCKED'}
            </span>
          </div>

          <div className="hidden md:flex items-center gap-2 font-mono text-xs tabular-nums text-slate-300">
            <span className="font-semibold hud-accent-text" data-testid="live-clock">
              {clockString}
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-slate-400">{dateString}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Subtle Theme Color Dots */}
            <div className="hidden sm:flex items-center gap-1.5 rounded-md border border-white/10 bg-slate-950/70 px-2 py-1.5">
              {(
                [
                  { id: 'cyan', swatch: 'bg-[#00f0ff]', label: 'Cyan theme' },
                  { id: 'ironman', swatch: 'bg-[#f59e0b]', label: 'Iron Man theme' },
                  { id: 'stealth', swatch: 'bg-slate-400', label: 'Stealth theme' },
                  { id: 'ultron', swatch: 'bg-rose-500', label: 'Ultron theme' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTheme(t.id);
                    playHudChime('ping', sfxEnabled);
                  }}
                  aria-label={t.label}
                  aria-pressed={theme === t.id}
                  className={`h-3.5 w-3.5 rounded-full transition-transform ${t.swatch} ${
                    theme === t.id ? 'scale-110 ring-2 ring-white/80' : 'opacity-50 hover:opacity-100'
                  }`}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={() => voice.setMuted(!voice.muted)}
              aria-pressed={voice.muted}
              aria-label={voice.muted ? 'Unmute JARVIS voice' : 'Mute JARVIS voice'}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${
                voice.muted
                  ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                  : 'border-white/15 bg-slate-950/70 hud-accent-text hover:bg-white/10'
              }`}
            >
              {voice.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setExtrasOpen(true)}
              aria-label="Open extras drawer"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/15 bg-slate-950/70 px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              More
            </button>
          </div>
        </div>
      </header>

      {/* Slide-Over Extras Drawer (keeps the main HUD uncluttered) */}
      {extrasOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="More tools and settings"
        >
          <button
            type="button"
            aria-label="Close extras drawer backdrop"
            onClick={() => setExtrasOpen(false)}
            className="flex-1 cursor-default"
          />
          <aside className="flex h-full w-full max-w-md flex-col border-l border-white/15 bg-[#060B14] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div>
                <h2 className="font-display text-sm font-semibold tracking-wider text-white">
                  Extras & Settings
                </h2>
                <p className="text-xs text-slate-400">
                  Optional tools — tucked away so your HUD stays calm.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExtrasOpen(false)}
                aria-label="Close extras drawer"
                className="rounded-md border border-white/15 p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
              {/* Quick Actions & Preferences */}
              <div className="space-y-2.5">
                <h3 className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  Preferences
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSfxEnabled((prev) => !prev)}
                    aria-pressed={sfxEnabled}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs ${
                      sfxEnabled
                        ? 'border-white/25 bg-white/10 hud-accent-text'
                        : 'border-white/10 bg-slate-950/60 text-slate-400'
                    }`}
                  >
                    {sfxEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                    UI Sounds: {sfxEnabled ? 'On' : 'Off'}
                  </button>
                  <AccessibilityMenu
                    prefs={accessibilityPrefs}
                    onChange={(next) => {
                      setAccessibilityPrefs(next);
                      playHudChime('ping', sfxEnabled);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setExtrasOpen(false);
                      setPaletteOpen(true);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/15 bg-slate-950/60 px-2.5 text-xs text-slate-200 hover:bg-white/10"
                  >
                    <Command className="h-3.5 w-3.5" />
                    Command Palette
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExtrasOpen(false);
                      setStage('auth');
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/15 bg-slate-950/60 px-2.5 text-xs text-slate-200 hover:bg-white/10"
                  >
                    <ScanFace className="h-3.5 w-3.5" />
                    Lock HUD
                  </button>
                </div>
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
              </div>

              {/* Optional Views */}
              <div className="space-y-2">
                <h3 className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  Optional Views
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'chat', label: 'Full Chat' },
                      { id: 'workshop', label: '3D Workshop' },
                      { id: 'labs', label: 'AI Labs' },
                      { id: 'desktop', label: 'Desktop ZIP & Bridge' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setWorkspaceMode(item.id);
                        setExtrasOpen(false);
                        playHudChime('panel_open', sfxEnabled);
                      }}
                      className="rounded-md border border-white/15 bg-white/5 px-3 py-2 text-left text-xs font-medium text-slate-200 hover:border-white/30 hover:bg-white/10"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tucked-away HUD widgets */}
              <SystemMonitorPanel
                stats={systemStats}
                state={panelStates.system}
                onStateChange={handlePanelStateChange}
                onRefresh={() => refreshStats().catch(() => {})}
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
                  return { ok: true };
                }}
                onRemoveApp={(id) => setApps((prev) => prev.filter((a) => a.id !== id))}
                onAppLaunched={(app) =>
                  appendLog({ source: 'user', intent: 'launch_app', detail: `Opened ${app.name}`, status: 'ok' })
                }
              />
              <MemoryVaultPanel
                memories={memories}
                state={panelStates.memory}
                onStateChange={handlePanelStateChange}
                onSaveMemory={(k, v) => {
                  const secretCheck = detectSensitiveSecret(k, v);
                  if (secretCheck.blocked) {
                    showToast('Secret Blocked', secretCheck.reason || 'Credentials cannot be saved in plain text.');
                    return;
                  }
                  const res = upsertMemory(memories, k, v);
                  setMemories(res.memories);
                }}
                onDeleteMemory={(k) => setMemories((prev) => deleteMemoryByKey(prev, k).memories)}
                onClearAll={() => setMemories([])}
              />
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
                }}
                onDeleteRoutine={(id) => setRoutines((prev) => prev.filter((r) => r.id !== id))}
              />
              <ActivityLogPanel
                logs={logs}
                state={panelStates.log}
                onStateChange={handlePanelStateChange}
                onClearLogs={() => setLogs([])}
              />
              <DiagnosticsPanel
                state={panelStates.diagnostics}
                onStateChange={handlePanelStateChange}
              />
            </div>
          </aside>
        </div>
      )}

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
      ) : (
      <main id="main-workspace" className="mx-auto max-w-[1380px] px-4 py-5 lg:px-6">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_316px]">
          {/* Primary Tea-in-Hand HUD Canvas: Video Stage + Arc Reactor + Chat */}
          <div className="space-y-4 min-w-0">
            {videoState.open && (
              <VideoPlayerStage
                query={videoState.query}
                results={videoState.results}
                activeIndex={videoState.activeIndex}
                loading={videoState.loading}
                error={videoState.error}
                onSelectIndex={(idx) =>
                  setVideoState((prev) => ({ ...prev, activeIndex: idx }))
                }
                onNext={() =>
                  setVideoState((prev) =>
                    prev.results.length > 1
                      ? { ...prev, activeIndex: (prev.activeIndex + 1) % prev.results.length }
                      : prev
                  )
                }
                onClose={() =>
                  setVideoState((prev) => ({ ...prev, open: false, loading: false }))
                }
              />
            )}

            <div className="hud-panel flex flex-col items-center justify-center rounded-lg px-5 py-5">
              <ArcReactorVisualizer
                mode={reactorMode}
                audioLevel={voice.audioLevel}
                theme={theme}
                size={videoState.open ? 112 : 168}
                onCoreClick={() => {
                  if (voice.isListening) voice.stopListening();
                  else voice.startListening({ continuous: false, wakeWord: false });
                }}
              />
              <p className="mt-2 text-center text-xs text-slate-400">
                {videoState.open
                  ? 'Video active inside your HUD — ask for another video or tap to talk.'
                  : 'Tap the core to speak — or just ask me to play a video right here.'}
              </p>

              {/* Simple one-tap tea-time actions */}
              <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSendMessage('play lofi beats', 'text').catch(() => {})}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#00f0ff]/35 bg-[#00f0ff]/10 px-3 py-1.5 text-xs font-medium hud-accent-text transition-colors hover:bg-[#00f0ff]/20"
                >
                  <Play className="h-3 w-3 fill-current" />
                  Play Lofi Beats
                </button>
                <button
                  type="button"
                  onClick={() => handleSendMessage('play relaxing rain sounds', 'text').catch(() => {})}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <Play className="h-3 w-3" />
                  Relaxing Rain
                </button>
                <button
                  type="button"
                  onClick={() => handleSendMessage('play space documentary', 'text').catch(() => {})}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <Play className="h-3 w-3" />
                  Space Video
                </button>
                <button
                  type="button"
                  onClick={() => handleStartTimerPreset('Tea Timer', 5 * 60, 'timer')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <Timer className="h-3.5 w-3.5" />
                  5m Timer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playHudChime('protocol', sfxEnabled);
                    setSelfTestOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-emerald-400/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-200 transition-colors hover:bg-emerald-500/20 hover:text-white"
                >
                  <Activity className="h-3.5 w-3.5" />
                  Run Diagnostics
                </button>
              </div>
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
          </div>

          {/* Calm Right Strip: Just Weather, Timer & To-Dos */}
          <div className="space-y-4">
            <WeatherGeoPanel
              weather={weather}
              loading={weatherLoading}
              error={weatherError}
              state="open"
              onStateChange={handlePanelStateChange}
              onRefreshCurrent={() => refreshWeather().catch(() => {})}
              onSearchCity={(city) => refreshWeather(city).catch(() => {})}
            />

            <TimersPanel
              timer={timer}
              state="open"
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
              state="open"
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
      </main>
      )}
    </div>
  );
}
