import type {
  AppEntry,
  HudTheme,
  JarvisClientAction,
  LaunchSuggestion,
  MemoryItem,
  PanelActionType,
  PanelId,
  PanelStates,
  PersonaMode,
  RoutineEntry,
  SystemStatsSnapshot,
  TodoItem,
  WeatherSnapshot,
} from './types';

export const DEFAULT_PANEL_STATES: PanelStates = {
  system: 'open',
  weather: 'open',
  apps: 'open',
  routines: 'open',
  memory: 'open',
  timers: 'open',
  todos: 'open',
  log: 'open',
  diagnostics: 'open',
};

export const PANEL_LABELS: Record<PanelId, string> = {
  system: 'System Monitor',
  weather: 'Weather & Geo',
  apps: 'Quick Launch',
  routines: 'Routines',
  memory: 'Memory Vault',
  timers: 'Timers',
  todos: 'To-Do Notes',
  log: 'Command Log',
  diagnostics: 'Deep Diagnostics',
};

export const THEME_LABELS: Record<HudTheme, string> = {
  cyan: 'Cyan Default',
  ironman: 'Iron Man Red/Gold',
  stealth: 'Stealth Dark',
  ultron: 'Ultron Crimson',
};

export const PERSONA_LABELS: Record<PersonaMode, string> = {
  jarvis: 'JARVIS',
  study_buddy: 'Study Buddy',
  roast: 'Roast Mode',
  ultron: 'Ultron',
};

export const DEFAULT_APPS: AppEntry[] = [
  {
    id: 'youtube',
    name: 'YouTube',
    url: 'https://www.youtube.com',
    aliases: ['yt', 'you tube', 'video', 'videos'],
    category: 'Media',
  },
  {
    id: 'spotify',
    name: 'Spotify',
    url: 'https://open.spotify.com',
    aliases: ['music', 'spoti', 'songs'],
    category: 'Media',
  },
  {
    id: 'gmail',
    name: 'Gmail',
    url: 'https://mail.google.com',
    aliases: ['mail', 'email', 'google mail', 'inbox'],
    category: 'Comms',
  },
  {
    id: 'github',
    name: 'GitHub',
    url: 'https://github.com',
    aliases: ['git', 'gh', 'repo', 'repos', 'code'],
    category: 'Dev',
  },
  {
    id: 'discord',
    name: 'Discord',
    url: 'https://discord.com/app',
    aliases: ['chat', 'voice chat', 'disc'],
    category: 'Comms',
  },
  {
    id: 'google',
    name: 'Google',
    url: 'https://www.google.com',
    aliases: ['search', 'web', 'browser'],
    category: 'Utility',
  },
  {
    id: 'netflix',
    name: 'Netflix',
    url: 'https://www.netflix.com',
    aliases: ['movies', 'shows', 'streaming', 'nflx'],
    category: 'Media',
  },
  {
    id: 'maps',
    name: 'Google Maps',
    url: 'https://maps.google.com',
    aliases: ['maps', 'navigation', 'directions'],
    category: 'Utility',
  },
];

export const DEFAULT_MEMORIES: MemoryItem[] = [
  {
    key: 'assistant_protocol',
    value: 'Mark VII HUD Diagnostics',
    createdAt: '2026-12-19T08:00:00.000Z',
    updatedAt: '2026-12-19T08:00:00.000Z',
  },
  {
    key: 'preferred_theme',
    value: 'Arc Cyan Telemetry',
    createdAt: '2026-12-19T08:05:00.000Z',
    updatedAt: '2026-12-19T08:05:00.000Z',
  },
];

export const DEFAULT_TODOS: TodoItem[] = [
  {
    id: 'todo_demo_1',
    text: 'Run arc reactor diagnostics check',
    done: false,
    createdAt: '2026-12-19T08:10:00.000Z',
  },
  {
    id: 'todo_demo_2',
    text: 'Review telemetry notes for evening session',
    done: false,
    createdAt: '2026-12-19T08:15:00.000Z',
  },
];

export const DEFAULT_ROUTINES: RoutineEntry[] = [
  {
    id: 'gaming_mode',
    name: 'Gaming Mode',
    description: 'Opens Discord, Spotify & YouTube · Iron Man theme · trims clutter panels',
    theme: 'ironman',
    openApps: ['Discord', 'Spotify', 'YouTube'],
    openPanels: ['apps', 'system'],
    closePanels: ['memory', 'todos', 'weather', 'log'],
    isBuiltIn: true,
  },
  {
    id: 'study_mode',
    name: 'Study Mode',
    description: 'Starts 25m Pomodoro · opens To-Do Notes · switches to Stealth Dark',
    theme: 'stealth',
    openApps: [],
    openPanels: ['timers', 'todos', 'memory'],
    closePanels: ['apps', 'weather'],
    startPomodoroMinutes: 25,
    isBuiltIn: true,
  },
];

export function sanitizeExternalUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  if (hasScheme && !/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  const candidate = hasScheme ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function normalizeKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function normalizeQuery(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractWakeWordCommand(transcript: string, wakeWord = 'jarvis'): string | null {
  const lower = transcript.toLowerCase();
  const idx = lower.indexOf(wakeWord.toLowerCase());
  if (idx < 0) return null;
  const after = transcript.slice(idx + wakeWord.length).replace(/^[\s,.:;!?-]+/, '').trim();
  return after;
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) {
    prev[j] = j;
  }

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j += 1) {
      prev[j] = curr[j];
    }
  }
  return prev[b.length];
}

export function similarityScore(query: string, target: string): number {
  const q = normalizeQuery(query);
  const t = normalizeQuery(target);
  if (!q || !t) return 0;
  if (q === t) return 1;
  if (t.includes(q) && q.length >= 2) {
    return Math.min(0.95, 0.72 + (q.length / t.length) * 0.22);
  }
  if (q.includes(t) && t.length >= 2) {
    return Math.min(0.9, 0.68 + (t.length / q.length) * 0.2);
  }
  const dist = levenshteinDistance(q, t);
  const maxLen = Math.max(q.length, t.length);
  return Math.max(0, 1 - dist / maxLen);
}

export function matchApp(
  query: string,
  apps: AppEntry[],
  exactThreshold = 0.86,
  suggestionThreshold = 0.42
): LaunchSuggestion {
  const cleaned = normalizeQuery(query);
  if (!cleaned) {
    return { query, matched: false, suggestions: [] };
  }

  const scored = apps
    .map((app) => {
      const candidates = [app.name, app.id, ...app.aliases];
      let best = 0;
      for (const candidate of candidates) {
        const s = similarityScore(cleaned, candidate);
        if (s > best) best = s;
      }
      return { app, score: Number(best.toFixed(3)) };
    })
    .sort((a, b) => b.score - a.score);

  const top = scored[0];
  if (top && top.score >= exactThreshold) {
    return {
      query,
      matched: true,
      app: top.app,
      suggestions: scored.slice(0, 3).filter((item) => item.score >= suggestionThreshold),
    };
  }

  return {
    query,
    matched: false,
    suggestions: scored.filter((item) => item.score >= suggestionThreshold).slice(0, 3),
  };
}

export function matchRoutine(query: string, routines: RoutineEntry[]): RoutineEntry | null {
  const q = normalizeQuery(query);
  if (!q) return null;
  let best: { routine: RoutineEntry; score: number } | null = null;
  for (const routine of routines) {
    const score = Math.max(
      similarityScore(q, routine.name),
      similarityScore(q, routine.id.replace(/_/g, ' '))
    );
    if (score >= 0.58 && (!best || score > best.score)) {
      best = { routine, score };
    }
  }
  return best ? best.routine : null;
}

export function resolveTheme(raw: string): HudTheme | null {
  const q = normalizeQuery(raw);
  if (!q) return null;
  if (/\b(ultron|crimson|villain|evil)\b/.test(q)) return 'ultron';
  if (/\b(iron\s*man|ironman|red|gold|mark|stark)\b/.test(q)) return 'ironman';
  if (/\b(stealth|dark|shadow|night|black|minimal|noir)\b/.test(q)) return 'stealth';
  if (/\b(cyan|blue|default|arc|neon|classic|jarvis)\b/.test(q)) return 'cyan';
  return null;
}

export function resolvePersona(raw: string): PersonaMode | null {
  const q = normalizeQuery(raw);
  if (!q) return null;
  if (/\b(ultron|villain|menacing|deep)\b/.test(q)) return 'ultron';
  if (/\b(roast|banter|savage|insult|funny)\b/.test(q)) return 'roast';
  if (/\b(study|buddy|tutor|quiz|teacher)\b/.test(q)) return 'study_buddy';
  if (/\b(jarvis|default|normal|classic|calm)\b/.test(q)) return 'jarvis';
  return null;
}

export function upsertMemory(
  memories: MemoryItem[],
  rawKey: string,
  rawValue: string,
  nowIso = new Date().toISOString()
): { memories: MemoryItem[]; item: MemoryItem; replaced: boolean } {
  const key = normalizeKey(rawKey);
  const value = rawValue.trim();
  const existingIndex = memories.findIndex((m) => normalizeKey(m.key) === key);

  if (existingIndex >= 0) {
    const existing = memories[existingIndex];
    const updated: MemoryItem = {
      key: existing.key,
      value,
      createdAt: existing.createdAt,
      updatedAt: nowIso,
    };
    const next = [...memories];
    next.splice(existingIndex, 1);
    next.unshift(updated);
    return { memories: next, item: updated, replaced: true };
  }

  const item: MemoryItem = {
    key,
    value,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  return { memories: [item, ...memories], item, replaced: false };
}

export function recallMemory(memories: MemoryItem[], rawKey: string): MemoryItem | null {
  const key = normalizeKey(rawKey);
  if (!key) return null;
  const exact = memories.find((m) => normalizeKey(m.key) === key);
  if (exact) return exact;

  let best: { item: MemoryItem; score: number } | null = null;
  for (const item of memories) {
    const score = Math.max(
      similarityScore(rawKey, item.key.replace(/_/g, ' ')),
      similarityScore(rawKey, item.value)
    );
    if (score >= 0.55 && (!best || score > best.score)) {
      best = { item, score };
    }
  }
  return best ? best.item : null;
}

export function searchMemories(memories: MemoryItem[], query: string): MemoryItem[] {
  const q = normalizeQuery(query);
  if (!q) return memories;
  return memories.filter((item) => {
    const k = normalizeQuery(item.key.replace(/_/g, ' '));
    const v = normalizeQuery(item.value);
    return k.includes(q) || v.includes(q) || similarityScore(q, k) >= 0.55;
  });
}

export function deleteMemoryByKey(
  memories: MemoryItem[],
  rawKey: string
): { memories: MemoryItem[]; removed: MemoryItem | null } {
  const key = normalizeKey(rawKey);
  const idx = memories.findIndex((m) => normalizeKey(m.key) === key);
  if (idx < 0) return { memories, removed: null };
  const removed = memories[idx];
  const next = memories.filter((_, i) => i !== idx);
  return { memories: next, removed };
}

export function resolvePanelId(raw: string): PanelId | 'all' | null {
  const q = normalizeQuery(raw);
  if (!q) return null;
  if (/\b(all|everything|panels|widgets|hud|workspace)\b/.test(q)) return 'all';
  if (/\b(system|stats|monitor|cpu|battery|hardware|diagnostics|info)\b/.test(q)) return 'system';
  if (/\b(weather|forecast|climate|temperature|geo|geolocation|location|radar)\b/.test(q)) {
    return 'weather';
  }
  if (/\b(memory|memories|vault|storage|sqlite)\b/.test(q)) return 'memory';
  if (/\b(app|apps|dock|launch|launcher|quick launch|shortcut|shortcuts)\b/.test(q)) return 'apps';
  if (/\b(timer|timers|pomodoro|countdown|clock|focus)\b/.test(q)) return 'timers';
  if (/\b(todo|to do|task|tasks|note|notes|checklist|list)\b/.test(q)) return 'todos';
  if (/\b(routine|routines|macro|macros|mode|modes)\b/.test(q)) return 'routines';
  if (/\b(log|logs|history|activity|command log|audit)\b/.test(q)) return 'log';
  if (/\b(diag|diagnostics|packet|packets|satellite|uplink|thermal|core temp)\b/.test(q)) return 'diagnostics';
  return null;
}

export function applyPanelAction(
  states: PanelStates,
  panel: PanelId | 'all',
  action: PanelActionType
): PanelStates {
  const nextValue = action === 'open' ? 'open' : action === 'minimize' ? 'minimized' : 'closed';
  if (panel === 'all') {
    return {
      system: nextValue,
      weather: nextValue,
      memory: nextValue,
      apps: nextValue,
      timers: nextValue,
      todos: nextValue,
      routines: nextValue,
      log: nextValue,
      diagnostics: nextValue,
    };
  }
  return {
    ...states,
    [panel]: nextValue,
  };
}

export function describeWeatherCode(code: number): string {
  if (code === 0) return 'Clear Sky';
  if (code === 1) return 'Mainly Clear';
  if (code === 2) return 'Partly Cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 55) return 'Drizzle';
  if (code === 56 || code === 57) return 'Freezing Drizzle';
  if (code >= 61 && code <= 65) return 'Rain';
  if (code === 66 || code === 67) return 'Freezing Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain Showers';
  if (code >= 85 && code <= 86) return 'Snow Showers';
  if (code === 95) return 'Thunderstorm';
  if (code === 96 || code === 99) return 'Severe Thunderstorm';
  return 'Atmospheric Drift';
}

export function computeWaveformSimilarity(target: number[], user: number[]): number {
  const len = Math.min(target.length, user.length);
  if (len === 0) return 0;

  let diffSum = 0;
  for (let i = 0; i < len; i += 1) {
    diffSum += Math.abs(target[i] - user[i]);
  }
  const avgDiff = diffSum / len;
  return Math.max(0, Math.min(100, Math.round((1 - avgDiff * 3.1) * 100)));
}

export function findTodoMatch(todos: TodoItem[], query: string): TodoItem | null {
  const q = normalizeQuery(query);
  if (!q) return null;
  let best: { item: TodoItem; score: number } | null = null;
  for (const item of todos) {
    const t = normalizeQuery(item.text);
    if (t === q) return item;
    if (t.includes(q)) return item;
    const score = similarityScore(q, t);
    if (score >= 0.48 && (!best || score > best.score)) {
      best = { item, score };
    }
  }
  return best ? best.item : null;
}

export interface ToolExecutionContext {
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

export function executeToolCall(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolExecutionContext
): {
  result: Record<string, unknown>;
  actions: JarvisClientAction[];
} {
  const actions: JarvisClientAction[] = [];

  switch (name) {
    case 'get_current_time': {
      const now = new Date(ctx.currentTimeIso || Date.now());
      const tz = ctx.systemStats.timezone || 'UTC';
      const formattedTime = new Intl.DateTimeFormat('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
        timeZone: safeTimeZone(tz),
      }).format(now);
      const formattedDate = new Intl.DateTimeFormat('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        timeZone: safeTimeZone(tz),
      }).format(now);
      return {
        result: { time: formattedTime, date: formattedDate, timezone: tz, iso: now.toISOString() },
        actions,
      };
    }

    case 'save_memory': {
      const rawKey = typeof args.key === 'string' ? args.key : '';
      const rawValue = typeof args.value === 'string' ? args.value : '';
      if (!rawKey.trim() || !rawValue.trim()) {
        return {
          result: { ok: false, error: 'Both key and value are required to store a memory.' },
          actions,
        };
      }
      const { memories, item, replaced } = upsertMemory(
        ctx.memories,
        rawKey,
        rawValue,
        ctx.currentTimeIso
      );
      ctx.memories = memories;
      actions.push({ type: 'SET_MEMORY', memory: item, replaced });
      actions.push({ type: 'CONTROL_PANEL', panel: 'memory', action: 'open' });
      return { result: { ok: true, action: replaced ? 'updated' : 'saved', memory: item }, actions };
    }

    case 'recall_memory': {
      const rawKey = typeof args.key === 'string' ? args.key : '';
      const found = recallMemory(ctx.memories, rawKey);
      if (!found) {
        return {
          result: {
            ok: false,
            query: rawKey,
            message: 'No matching memory found in vault.',
            availableKeys: ctx.memories.map((m) => m.key),
          },
          actions,
        };
      }
      actions.push({ type: 'CONTROL_PANEL', panel: 'memory', action: 'open' });
      return { result: { ok: true, memory: found }, actions };
    }

    case 'search_memories': {
      const query = typeof args.query === 'string' ? args.query : '';
      const matches = searchMemories(ctx.memories, query);
      actions.push({ type: 'CONTROL_PANEL', panel: 'memory', action: 'open' });
      return { result: { ok: true, query, count: matches.length, matches }, actions };
    }

    case 'list_memories': {
      actions.push({ type: 'CONTROL_PANEL', panel: 'memory', action: 'open' });
      return { result: { ok: true, count: ctx.memories.length, memories: ctx.memories }, actions };
    }

    case 'forget_memory': {
      const rawKey = typeof args.key === 'string' ? args.key : '';
      const { memories, removed } = deleteMemoryByKey(ctx.memories, rawKey);
      if (!removed) {
        return { result: { ok: false, key: rawKey, message: 'No memory with that key exists.' }, actions };
      }
      ctx.memories = memories;
      actions.push({ type: 'DELETE_MEMORY', key: removed.key, existed: true });
      return { result: { ok: true, removed }, actions };
    }

    case 'clear_memories': {
      const count = ctx.memories.length;
      ctx.memories = [];
      actions.push({ type: 'CLEAR_MEMORIES', removedCount: count });
      return { result: { ok: true, removedCount: count }, actions };
    }

    case 'open_apps': {
      const rawApps = Array.isArray(args.apps) ? args.apps : [];
      const names = rawApps
        .filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
        .slice(0, 6);

      if (names.length === 0) {
        return { result: { ok: false, error: 'No application names were provided.' }, actions };
      }

      const results = names.map((q) => matchApp(q, ctx.apps));
      actions.push({ type: 'OPEN_APPS', results });
      actions.push({ type: 'CONTROL_PANEL', panel: 'apps', action: 'open' });

      return {
        result: {
          ok: true,
          launched: results
            .filter((r) => r.matched && r.app)
            .map((r) => ({ query: r.query, name: r.app!.name, url: r.app!.url })),
          unmatched: results
            .filter((r) => !r.matched)
            .map((r) => ({
              query: r.query,
              suggestions: r.suggestions.map((s) => ({
                name: s.app.name,
                url: s.app.url,
                score: s.score,
              })),
            })),
        },
        actions,
      };
    }

    case 'add_app_alias': {
      const rawName = typeof args.name === 'string' ? args.name.trim() : '';
      const rawUrl = typeof args.url === 'string' ? args.url.trim() : '';
      const rawAliases = Array.isArray(args.aliases)
        ? args.aliases.filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
        : [];
      const safeUrl = sanitizeExternalUrl(rawUrl);

      if (!rawName || !safeUrl) {
        return { result: { ok: false, error: 'Valid app name and http/https URL are required.' }, actions };
      }

      const app: AppEntry = {
        id: normalizeKey(rawName) || `custom_${Date.now()}`,
        name: rawName,
        url: safeUrl,
        aliases: Array.from(new Set([rawName.toLowerCase(), ...rawAliases.map((a) => a.toLowerCase())])),
        category: 'Custom',
        isCustom: true,
      };
      ctx.apps = [...ctx.apps.filter((existing) => existing.id !== app.id), app];
      actions.push({ type: 'ADD_APP_ALIAS', app });
      actions.push({ type: 'CONTROL_PANEL', panel: 'apps', action: 'open' });
      return { result: { ok: true, app }, actions };
    }

    case 'control_panel': {
      const rawPanel = typeof args.panel === 'string' ? args.panel : '';
      const rawAction = typeof args.action === 'string' ? args.action.toLowerCase() : 'open';
      const panel = resolvePanelId(rawPanel);
      const action: PanelActionType =
        rawAction === 'close' || rawAction === 'hide'
          ? 'close'
          : rawAction === 'minimize' || rawAction === 'collapse'
            ? 'minimize'
            : 'open';

      if (!panel) {
        return {
          result: {
            ok: false,
            error: `Unknown panel "${rawPanel}". Valid panels: system, weather, memory, apps, timers, todos, routines, log, all.`,
          },
          actions,
        };
      }

      ctx.panelStates = applyPanelAction(ctx.panelStates, panel, action);
      actions.push({ type: 'CONTROL_PANEL', panel, action });
      return { result: { ok: true, panel, action, panelStates: ctx.panelStates }, actions };
    }

    case 'set_theme': {
      const rawTheme = typeof args.theme === 'string' ? args.theme : '';
      const resolved = resolveTheme(rawTheme);
      if (!resolved) {
        return {
          result: { ok: false, error: `Unknown theme "${rawTheme}". Choose cyan, ironman, stealth, or ultron.` },
          actions,
        };
      }
      ctx.theme = resolved;
      actions.push({ type: 'SET_THEME', theme: resolved });
      return { result: { ok: true, theme: resolved, label: THEME_LABELS[resolved] }, actions };
    }

    case 'set_persona': {
      const rawPersona = typeof args.persona === 'string' ? args.persona : '';
      const resolved = resolvePersona(rawPersona);
      if (!resolved) {
        return {
          result: {
            ok: false,
            error: `Unknown persona "${rawPersona}". Choose jarvis, study_buddy, roast, or ultron.`,
          },
          actions,
        };
      }
      ctx.persona = resolved;
      actions.push({ type: 'SET_PERSONA', persona: resolved });
      if (resolved === 'ultron') {
        ctx.theme = 'ultron';
        actions.push({ type: 'SET_THEME', theme: 'ultron' });
      }
      return { result: { ok: true, persona: resolved, label: PERSONA_LABELS[resolved] }, actions };
    }

    case 'house_party_protocol': {
      actions.push({ type: 'HOUSE_PARTY_PROTOCOL' });
      return {
        result: {
          ok: true,
          protocol: 'House Party Protocol',
          suitsDeployed: 42,
          message: 'Deploying all autonomous Iron Legion suits.',
        },
        actions,
      };
    }

    case 'activate_routine': {
      const query = typeof args.name === 'string' ? args.name : '';
      const routine = matchRoutine(query, ctx.routines);
      if (!routine) {
        return {
          result: {
            ok: false,
            error: `Routine "${query}" not found.`,
            availableRoutines: ctx.routines.map((r) => r.name),
          },
          actions,
        };
      }
      actions.push({ type: 'ACTIVATE_ROUTINE', routine });
      if (routine.theme) {
        ctx.theme = routine.theme;
        actions.push({ type: 'SET_THEME', theme: routine.theme });
      }
      if (routine.openApps.length > 0) {
        const launchResults = routine.openApps.map((a) => matchApp(a, ctx.apps));
        actions.push({ type: 'OPEN_APPS', results: launchResults });
      }
      for (const p of routine.closePanels) {
        ctx.panelStates = applyPanelAction(ctx.panelStates, p, 'close');
      }
      for (const p of routine.openPanels) {
        ctx.panelStates = applyPanelAction(ctx.panelStates, p, 'open');
      }
      if (routine.startPomodoroMinutes && routine.startPomodoroMinutes > 0) {
        actions.push({
          type: 'START_TIMER',
          label: `${routine.name} Pomodoro`,
          durationSeconds: routine.startPomodoroMinutes * 60,
          mode: 'pomodoro',
        });
      }
      return { result: { ok: true, activated: routine }, actions };
    }

    case 'set_timer': {
      const minutes = typeof args.minutes === 'number' ? args.minutes : 0;
      const seconds = typeof args.seconds === 'number' ? args.seconds : 0;
      const totalSeconds = Math.max(5, Math.min(24 * 3600, Math.round(minutes * 60 + seconds)));
      const label =
        typeof args.label === 'string' && args.label.trim() ? args.label.trim() : 'Countdown Timer';
      actions.push({ type: 'START_TIMER', label, durationSeconds: totalSeconds, mode: 'timer' });
      actions.push({ type: 'CONTROL_PANEL', panel: 'timers', action: 'open' });
      return { result: { ok: true, label, durationSeconds: totalSeconds }, actions };
    }

    case 'start_pomodoro': {
      const minutes =
        typeof args.minutes === 'number' && args.minutes > 0 ? Math.min(90, Math.round(args.minutes)) : 25;
      actions.push({
        type: 'START_TIMER',
        label: 'Pomodoro Focus',
        durationSeconds: minutes * 60,
        mode: 'pomodoro',
      });
      actions.push({ type: 'CONTROL_PANEL', panel: 'timers', action: 'open' });
      return { result: { ok: true, mode: 'pomodoro', minutes }, actions };
    }

    case 'stop_timer': {
      actions.push({ type: 'STOP_TIMER' });
      return { result: { ok: true, stopped: true }, actions };
    }

    case 'add_todo': {
      const text = typeof args.text === 'string' ? args.text.trim() : '';
      if (!text) {
        return { result: { ok: false, error: 'Task text is required.' }, actions };
      }
      const todo: TodoItem = {
        id: `todo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        text,
        done: false,
        createdAt: ctx.currentTimeIso,
      };
      ctx.todos = [todo, ...ctx.todos];
      actions.push({ type: 'ADD_TODO', todo });
      actions.push({ type: 'CONTROL_PANEL', panel: 'todos', action: 'open' });
      return { result: { ok: true, todo }, actions };
    }

    case 'list_todos': {
      actions.push({ type: 'CONTROL_PANEL', panel: 'todos', action: 'open' });
      return { result: { ok: true, count: ctx.todos.length, todos: ctx.todos }, actions };
    }

    case 'complete_todo': {
      const query = typeof args.query === 'string' ? args.query : '';
      const target = findTodoMatch(ctx.todos, query);
      if (!target) {
        return { result: { ok: false, error: `No task matched "${query}".` }, actions };
      }
      ctx.todos = ctx.todos.map((t) => (t.id === target.id ? { ...t, done: true } : t));
      actions.push({ type: 'COMPLETE_TODO', id: target.id, text: target.text, done: true });
      actions.push({ type: 'CONTROL_PANEL', panel: 'todos', action: 'open' });
      return { result: { ok: true, completed: target.text }, actions };
    }

    case 'delete_todo': {
      const query = typeof args.query === 'string' ? args.query : '';
      const target = findTodoMatch(ctx.todos, query);
      if (!target) {
        return { result: { ok: false, error: `No task matched "${query}".` }, actions };
      }
      ctx.todos = ctx.todos.filter((t) => t.id !== target.id);
      actions.push({ type: 'DELETE_TODO', id: target.id, text: target.text });
      return { result: { ok: true, deleted: target.text }, actions };
    }

    case 'show_system_stats': {
      actions.push({ type: 'REFRESH_SYSTEM_STATS' });
      actions.push({ type: 'CONTROL_PANEL', panel: 'system', action: 'open' });
      return { result: { ok: true, systemStats: ctx.systemStats }, actions };
    }

    case 'get_weather': {
      const query =
        typeof args.location === 'string' && args.location.trim() ? args.location.trim() : undefined;
      actions.push({ type: 'CONTROL_PANEL', panel: 'weather', action: 'open' });
      actions.push({ type: 'REFRESH_WEATHER', query });
      return {
        result: {
          ok: true,
          requestedLocation: query ?? 'current_geolocation',
          currentReading: ctx.weather,
        },
        actions,
      };
    }

    case 'play_video': {
      const query = typeof args.query === 'string' ? args.query.trim() : '';
      if (!query) {
        return { result: { ok: false, error: 'A video search query is required.' }, actions };
      }
      actions.push({ type: 'PLAY_VIDEO', query });
      return {
        result: {
          ok: true,
          status: 'Video playing — command running.',
          query,
        },
        actions,
      };
    }

    case 'control_video': {
      const rawAction = typeof args.action === 'string' ? args.action.toLowerCase() : 'close';
      const action: 'close' | 'next' = rawAction === 'next' ? 'next' : 'close';
      actions.push({ type: 'CONTROL_VIDEO', action });
      return { result: { ok: true, action }, actions };
    }

    default:
      return { result: { ok: false, error: `Unknown tool: ${name}` }, actions };
  }
}

function safeTimeZone(tz: string): string {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return tz;
  } catch {
    return 'UTC';
  }
}
