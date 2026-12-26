export type PanelId =
  | 'system'
  | 'weather'
  | 'memory'
  | 'apps'
  | 'timers'
  | 'todos'
  | 'routines'
  | 'log'
  | 'diagnostics';

export type PanelState = 'open' | 'minimized' | 'closed';

export type PanelStates = Record<PanelId, PanelState>;

export type PanelActionType = 'open' | 'minimize' | 'close';

export type HudTheme = 'cyan' | 'ironman' | 'stealth' | 'ultron';

export type PersonaMode = 'jarvis' | 'study_buddy' | 'roast' | 'ultron';

export type ResponseStyle = 'concise' | 'balanced' | 'detailed' | 'eli5' | 'code';

export interface VisionAttachment {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataBase64: string;
  source: 'webcam' | 'screen' | 'upload';
}

export interface AttachedFileMeta {
  name: string;
  kind: 'image' | 'text';
  sizeBytes: number;
}

export interface AppEntry {
  id: string;
  name: string;
  url: string;
  aliases: string[];
  category: string;
  isCustom?: boolean;
}

export interface MemoryItem {
  key: string;
  value: string;
  createdAt: string;
  updatedAt: string;
}

export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
  createdAt: string;
}

export interface RoutineEntry {
  id: string;
  name: string;
  description: string;
  theme?: HudTheme;
  openApps: string[];
  openPanels: PanelId[];
  closePanels: PanelId[];
  startPomodoroMinutes?: number;
  isBuiltIn?: boolean;
}

export interface SystemStatsSnapshot {
  platform: string;
  userAgent: string;
  cpuCores: number | null;
  deviceMemoryGb: number | null;
  batteryLevel: number | null;
  batteryCharging: boolean | null;
  batterySupported: boolean;
  networkOnline: boolean;
  connectionType: string | null;
  downlinkMbps: number | null;
  screenResolution: string;
  viewportSize: string;
  timezone: string;
  language: string;
}

export interface WeatherSnapshot {
  locationName: string;
  latitude: number;
  longitude: number;
  temperatureC: number;
  apparentTemperatureC: number;
  humidityPercent: number;
  windSpeedKmh: number;
  pressureHpa: number | null;
  conditionLabel: string;
  weatherCode: number;
  isDay: boolean;
  updatedAt: string;
  source: 'geolocation' | 'manual' | 'fallback';
}

export interface LogEntry {
  id: string;
  timestamp: string;
  source: 'user' | 'voice' | 'gemini' | 'system' | 'tool';
  intent: string;
  detail: string;
  status: 'ok' | 'warning' | 'error';
}

export interface LaunchSuggestion {
  query: string;
  matched: boolean;
  app?: AppEntry;
  suggestions: Array<{ app: AppEntry; score: number }>;
}

export type JarvisClientAction =
  | { type: 'SET_MEMORY'; memory: MemoryItem; replaced: boolean }
  | { type: 'DELETE_MEMORY'; key: string; existed: boolean }
  | { type: 'CLEAR_MEMORIES'; removedCount: number }
  | { type: 'OPEN_APPS'; results: LaunchSuggestion[] }
  | { type: 'CONTROL_PANEL'; panel: PanelId | 'all'; action: PanelActionType }
  | { type: 'ADD_APP_ALIAS'; app: AppEntry }
  | { type: 'SET_THEME'; theme: HudTheme }
  | { type: 'SET_PERSONA'; persona: PersonaMode }
  | { type: 'HOUSE_PARTY_PROTOCOL' }
  | { type: 'ACTIVATE_ROUTINE'; routine: RoutineEntry }
  | { type: 'START_TIMER'; label: string; durationSeconds: number; mode: 'timer' | 'pomodoro' }
  | { type: 'STOP_TIMER' }
  | { type: 'ADD_TODO'; todo: TodoItem }
  | { type: 'COMPLETE_TODO'; id: string; text: string; done: boolean }
  | { type: 'DELETE_TODO'; id: string; text: string }
  | { type: 'REFRESH_SYSTEM_STATS' }
  | { type: 'REFRESH_WEATHER'; query?: string }
  | { type: 'PLAY_VIDEO'; query: string }
  | { type: 'CONTROL_VIDEO'; action: 'close' | 'next' }
  | { type: 'ADD_LOG'; entry: Omit<LogEntry, 'id' | 'timestamp'> };

export interface ChatTurnMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  text: string;
  timestamp: string;
  actions?: JarvisClientAction[];
  toolsCalled?: string[];
  sources?: Array<{ url: string; title?: string }>;
  inputMode?: 'text' | 'voice';
  imagePreviewUrl?: string;
  attachedFiles?: AttachedFileMeta[];
  model?: 'gemini-helium' | 'gemini-3.5-flash-lite';
}

export interface ApiChatRequest {
  message: string;
  model?: 'gemini-helium' | 'gemini-3.5-flash-lite';
  image?: VisionAttachment;
  webSearch?: boolean;
  responseStyle?: ResponseStyle;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  memories: MemoryItem[];
  apps: AppEntry[];
  todos: TodoItem[];
  routines: RoutineEntry[];
  theme: HudTheme;
  persona: PersonaMode;
  systemStats: SystemStatsSnapshot;
  weather: WeatherSnapshot | null;
  panelStates: PanelStates;
  currentTimeIso: string;
}

export interface ApiChatResponse {
  reply: string;
  actions: JarvisClientAction[];
  toolsCalled: string[];
  sources?: Array<{ url: string; title?: string }>;
  intentSummary: string;
  model?: 'gemini-helium' | 'gemini-3.5-flash-lite';
}
