import {
  DEFAULT_APPS,
  DEFAULT_MEMORIES,
  DEFAULT_PANEL_STATES,
  DEFAULT_ROUTINES,
  DEFAULT_TODOS,
  sanitizeExternalUrl,
} from '../../shared/jarvisCore';
import type { BiometricProfile } from '../../shared/biometrics';
import type {
  AppEntry,
  HudTheme,
  LogEntry,
  MemoryItem,
  PanelStates,
  PersonaMode,
  ResponseStyle,
  RoutineEntry,
  TodoItem,
} from '../../shared/types';
import {
  DEFAULT_ACCESSIBILITY_PREFS,
  sanitizeAccessibilityPrefs,
  sanitizeThreads,
  type AccessibilityPrefs,
  type ChatThread,
} from '../../shared/threads';

import {
  DEFAULT_WORKSHOP_PROJECTS,
  type PartOrderSpec,
  type WorkshopProject,
} from '../../shared/workshop';
import {
  sanitizeQuickActions,
  type QuickActionItem,
} from '../../shared/quickActions';
import type { SfxVolumeLevel } from './sfxEngine';

const STORAGE_KEYS = {
  memories: 'jarvis_sqlite_memories_v1',
  apps: 'jarvis_sqlite_apps_v1',
  todos: 'jarvis_sqlite_todos_v1',
  routines: 'jarvis_sqlite_routines_v1',
  logs: 'jarvis_sqlite_logs_v1',
  panels: 'jarvis_hud_panels_v1',
  theme: 'jarvis_hud_theme_v1',
  persona: 'jarvis_hud_persona_v1',
  sfx: 'jarvis_hud_sfx_v1',
  sfxVolume: 'jarvis_hud_sfx_volume_v1',
  quickActions: 'jarvis_hud_quick_actions_v1',
  voiceSettings: 'jarvis_voice_settings_v1',
  biometrics: 'jarvis_biometric_profile_v1',
  workshopProjects: 'jarvis_workshop_projects_v1',
  workshopOrders: 'jarvis_workshop_orders_v1',
  chatThreads: 'jarvis_chat_threads_v1',
  activeThreadId: 'jarvis_active_thread_id_v1',
  responseStyle: 'jarvis_response_style_v1',
  accessibility: 'jarvis_accessibility_prefs_v1',
} as const;

export interface VoiceSettings {
  muted: boolean;
  voiceURI: string;
  rate: number;
  wakeWordEnabled: boolean;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private browsing errors cleanly.
  }
}

export function loadMemories(): MemoryItem[] {
  const stored = readJson<MemoryItem[] | null>(STORAGE_KEYS.memories, null);
  if (!Array.isArray(stored)) return DEFAULT_MEMORIES;
  return stored.filter(
    (item): item is MemoryItem =>
      Boolean(item) &&
      typeof item.key === 'string' &&
      typeof item.value === 'string' &&
      typeof item.updatedAt === 'string'
  );
}

export function saveMemories(memories: MemoryItem[]): void {
  writeJson(STORAGE_KEYS.memories, memories);
}

export function loadApps(): AppEntry[] {
  const stored = readJson<AppEntry[] | null>(STORAGE_KEYS.apps, null);
  if (!Array.isArray(stored) || stored.length === 0) return DEFAULT_APPS;
  const sanitized = stored.filter(
    (app): app is AppEntry =>
      Boolean(app) &&
      typeof app.id === 'string' &&
      typeof app.name === 'string' &&
      Boolean(sanitizeExternalUrl(app.url))
  );
  return sanitized.length > 0 ? sanitized : DEFAULT_APPS;
}

export function saveApps(apps: AppEntry[]): void {
  writeJson(STORAGE_KEYS.apps, apps);
}

export function loadTodos(): TodoItem[] {
  const stored = readJson<TodoItem[] | null>(STORAGE_KEYS.todos, null);
  if (!Array.isArray(stored)) return DEFAULT_TODOS;
  return stored.filter(
    (t): t is TodoItem =>
      Boolean(t) && typeof t.id === 'string' && typeof t.text === 'string'
  );
}

export function saveTodos(todos: TodoItem[]): void {
  writeJson(STORAGE_KEYS.todos, todos);
}

export function loadRoutines(): RoutineEntry[] {
  const stored = readJson<RoutineEntry[] | null>(STORAGE_KEYS.routines, null);
  if (!Array.isArray(stored) || stored.length === 0) return DEFAULT_ROUTINES;
  return stored.filter(
    (r): r is RoutineEntry =>
      Boolean(r) && typeof r.id === 'string' && typeof r.name === 'string'
  );
}

export function saveRoutines(routines: RoutineEntry[]): void {
  writeJson(STORAGE_KEYS.routines, routines);
}

export function loadLogs(): LogEntry[] {
  const stored = readJson<LogEntry[] | null>(STORAGE_KEYS.logs, null);
  if (!Array.isArray(stored)) return [];
  return stored.slice(0, 120);
}

export function saveLogs(logs: LogEntry[]): void {
  writeJson(STORAGE_KEYS.logs, logs.slice(0, 120));
}

export function loadPanelStates(): PanelStates {
  const stored = readJson<Partial<PanelStates> | null>(STORAGE_KEYS.panels, null);
  if (!stored || typeof stored !== 'object') return { ...DEFAULT_PANEL_STATES };
  return { ...DEFAULT_PANEL_STATES, ...stored };
}

export function savePanelStates(states: PanelStates): void {
  writeJson(STORAGE_KEYS.panels, states);
}

export function loadTheme(): HudTheme {
  const stored = readJson<string | null>(STORAGE_KEYS.theme, null);
  if (stored === 'ironman' || stored === 'stealth' || stored === 'ultron' || stored === 'cyan') {
    return stored;
  }
  return 'cyan';
}

export function saveTheme(theme: HudTheme): void {
  writeJson(STORAGE_KEYS.theme, theme);
}

export function loadPersona(): PersonaMode {
  const stored = readJson<string | null>(STORAGE_KEYS.persona, null);
  if (stored === 'study_buddy' || stored === 'roast' || stored === 'ultron' || stored === 'jarvis') {
    return stored;
  }
  return 'jarvis';
}

export function savePersona(persona: PersonaMode): void {
  writeJson(STORAGE_KEYS.persona, persona);
}

export function loadSfxEnabled(): boolean {
  return readJson<boolean>(STORAGE_KEYS.sfx, true);
}

export function saveSfxEnabled(enabled: boolean): void {
  writeJson(STORAGE_KEYS.sfx, enabled);
}

export function loadVoiceSettings(): VoiceSettings {
  const stored = readJson<Partial<VoiceSettings> | null>(STORAGE_KEYS.voiceSettings, null);
  return {
    muted: Boolean(stored?.muted ?? false),
    voiceURI: typeof stored?.voiceURI === 'string' ? stored.voiceURI : '',
    rate: typeof stored?.rate === 'number' ? Math.max(0.75, Math.min(1.4, stored.rate)) : 1.02,
    wakeWordEnabled: Boolean(stored?.wakeWordEnabled ?? false),
  };
}

export function saveVoiceSettings(settings: VoiceSettings): void {
  writeJson(STORAGE_KEYS.voiceSettings, settings);
}

export function loadBiometricProfile(): BiometricProfile | null {
  const stored = readJson<BiometricProfile | null>(STORAGE_KEYS.biometrics, null);
  if (!stored || typeof stored !== 'object') return null;
  if (!Array.isArray(stored.faceSignature) || stored.faceSignature.length === 0) return null;
  if (!Array.isArray(stored.faceHistogram) || stored.faceHistogram.length === 0) return null;
  return stored;
}

export function saveBiometricProfile(profile: BiometricProfile): void {
  writeJson(STORAGE_KEYS.biometrics, profile);
}

export function clearBiometricProfile(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEYS.biometrics);
  } catch {
    // Ignore storage removal errors.
  }
}

export function loadWorkshopProjects(): WorkshopProject[] {
  const stored = readJson<WorkshopProject[] | null>(STORAGE_KEYS.workshopProjects, null);
  if (!Array.isArray(stored) || stored.length === 0) return DEFAULT_WORKSHOP_PROJECTS;
  const valid = stored.filter(
    (p): p is WorkshopProject => Boolean(p) && typeof p.id === 'string' && typeof p.name === 'string' && Boolean(p.spec)
  );
  return valid.length > 0 ? valid : DEFAULT_WORKSHOP_PROJECTS;
}

export function saveWorkshopProjects(projects: WorkshopProject[]): void {
  writeJson(STORAGE_KEYS.workshopProjects, projects.slice(0, 40));
}

export function loadWorkshopOrders(): PartOrderSpec[] {
  const stored = readJson<PartOrderSpec[] | null>(STORAGE_KEYS.workshopOrders, null);
  if (!Array.isArray(stored)) return [];
  return stored.slice(0, 40);
}

export function saveWorkshopOrders(orders: PartOrderSpec[]): void {
  writeJson(STORAGE_KEYS.workshopOrders, orders.slice(0, 40));
}

export function loadQuickActions(): QuickActionItem[] {
  const stored = readJson<unknown>(STORAGE_KEYS.quickActions, null);
  return sanitizeQuickActions(stored);
}

export function saveQuickActions(actions: QuickActionItem[]): void {
  writeJson(STORAGE_KEYS.quickActions, actions.slice(0, 10));
}

export function loadSfxVolume(): SfxVolumeLevel {
  const stored = readJson<string | null>(STORAGE_KEYS.sfxVolume, null);
  if (stored === 'low' || stored === 'medium' || stored === 'high') return stored;
  return 'medium';
}

export function saveSfxVolume(volume: SfxVolumeLevel): void {
  writeJson(STORAGE_KEYS.sfxVolume, volume);
}

export function loadChatThreads(): ChatThread[] {
  return sanitizeThreads(readJson<unknown>(STORAGE_KEYS.chatThreads, []));
}

export function saveChatThreads(threads: ChatThread[]): void {
  writeJson(STORAGE_KEYS.chatThreads, threads.slice(0, 50));
}

export function loadActiveThreadId(): string {
  const stored = readJson<string | null>(STORAGE_KEYS.activeThreadId, null);
  return typeof stored === 'string' ? stored : '';
}

export function saveActiveThreadId(id: string): void {
  writeJson(STORAGE_KEYS.activeThreadId, id);
}

export function loadResponseStyle(): ResponseStyle {
  const stored = readJson<string | null>(STORAGE_KEYS.responseStyle, null);
  if (
    stored === 'concise' ||
    stored === 'detailed' ||
    stored === 'eli5' ||
    stored === 'code' ||
    stored === 'balanced'
  ) {
    return stored;
  }
  return 'balanced';
}

export function saveResponseStyle(style: ResponseStyle): void {
  writeJson(STORAGE_KEYS.responseStyle, style);
}

export function loadAccessibilityPrefs(): AccessibilityPrefs {
  const stored = readJson<unknown>(STORAGE_KEYS.accessibility, DEFAULT_ACCESSIBILITY_PREFS);
  return sanitizeAccessibilityPrefs(stored);
}

export function saveAccessibilityPrefs(prefs: AccessibilityPrefs): void {
  writeJson(STORAGE_KEYS.accessibility, prefs);
}
