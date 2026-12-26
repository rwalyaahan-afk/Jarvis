import 'dotenv/config';
import http from 'http';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';
import { WebSocketServer, type WebSocket } from 'ws';
import { ZipArchive } from 'archiver';
import {
  DEFAULT_APPS,
  DEFAULT_PANEL_STATES,
  DEFAULT_ROUTINES,
  executeToolCall,
  type ToolExecutionContext,
} from './shared/jarvisCore';
import type {
  ApiChatRequest,
  ApiChatResponse,
  AppEntry,
  HudTheme,
  JarvisClientAction,
  MemoryItem,
  PanelStates,
  PersonaMode,
  ResponseStyle,
  RoutineEntry,
  SystemStatsSnapshot,
  TodoItem,
  VisionAttachment,
  WeatherSnapshot,
} from './shared/types';
import type { CadShapeType, MaterialId, WorkshopProject } from './shared/workshop';
import { sanitizeCitationSources, type CitationSource } from './shared/intel';
import {
  extractGroundedPlaces,
  normalizeDecisionResponse,
  rankBySimilarity,
  sanitizeChatModel,
  type DecisionKind,
  type EmbeddableItem,
} from './shared/studio';
import type { ChatThread } from './shared/threads';
import {
  MAX_DOC_BYTES,
  estimateBase64Bytes,
  resolveDocumentMimeType,
  type DocAnalysisMode,
  type DocStructuredEntry,
} from './shared/docs';
import { parseYouTubeSearchHtml } from './shared/video';
import { buildInstantToolReply } from './shared/fastPath';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  getOrCreateUser,
  loadUserWorkspace,
  recordDecisionEntry,
  syncUserWorkspace,
} from './src/db/users.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL = 'gemini-helium';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta clients (required on @google/genai >= 3.0.0)
const decisionsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const JARVIS_TOOLS = [
  {
    type: 'function' as const,
    name: 'get_current_time',
    description: 'Get the current local time, date, and timezone for the user.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'save_memory',
    description: 'Save or update a persistent memory in the local Memory Vault.',
    parameters: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'Concise identifier key, e.g. favorite_game.' },
        value: { type: 'string', description: 'Fact or value to store.' },
      },
      required: ['key', 'value'],
    },
  },
  {
    type: 'function' as const,
    name: 'recall_memory',
    description: 'Recall a specific saved memory by key or keyword.',
    parameters: {
      type: 'object',
      properties: { key: { type: 'string' } },
      required: ['key'],
    },
  },
  {
    type: 'function' as const,
    name: 'search_memories',
    description: 'Search saved memories by keyword.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
    },
  },
  {
    type: 'function' as const,
    name: 'list_memories',
    description: 'List all saved memories in the Memory Vault.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'forget_memory',
    description: 'Delete a saved memory by key.',
    parameters: {
      type: 'object',
      properties: { key: { type: 'string' } },
      required: ['key'],
    },
  },
  {
    type: 'function' as const,
    name: 'clear_memories',
    description: 'Delete all saved memories when explicitly requested.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'open_apps',
    description: 'Open one or more web apps/URLs in new browser tabs with fuzzy matching.',
    parameters: {
      type: 'object',
      properties: {
        apps: { type: 'array', items: { type: 'string' } },
      },
      required: ['apps'],
    },
  },
  {
    type: 'function' as const,
    name: 'add_app_alias',
    description: 'Add a custom app shortcut to Quick Launch.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        url: { type: 'string' },
        aliases: { type: 'array', items: { type: 'string' } },
      },
      required: ['name', 'url'],
    },
  },
  {
    type: 'function' as const,
    name: 'control_panel',
    description: 'Open, minimize, or close any HUD widget panel.',
    parameters: {
      type: 'object',
      properties: {
        panel: {
          type: 'string',
          enum: [
            'system',
            'weather',
            'memory',
            'apps',
            'timers',
            'todos',
            'routines',
            'log',
            'diagnostics',
            'all',
          ],
        },
        action: { type: 'string', enum: ['open', 'minimize', 'close'] },
      },
      required: ['panel', 'action'],
    },
  },
  {
    type: 'function' as const,
    name: 'set_theme',
    description: 'Switch the HUD visual theme: cyan, ironman, stealth, or ultron.',
    parameters: {
      type: 'object',
      properties: {
        theme: { type: 'string', enum: ['cyan', 'ironman', 'stealth', 'ultron'] },
      },
      required: ['theme'],
    },
  },
  {
    type: 'function' as const,
    name: 'set_persona',
    description:
      'Switch Crew Mode personality: jarvis (default calm & witty), study_buddy (quizzes & tutors), roast (playful banter), or ultron (dramatic menacing voice & crimson HUD).',
    parameters: {
      type: 'object',
      properties: {
        persona: { type: 'string', enum: ['jarvis', 'study_buddy', 'roast', 'ultron'] },
      },
      required: ['persona'],
    },
  },
  {
    type: 'function' as const,
    name: 'house_party_protocol',
    description: 'Secret Iron Man Easter egg command triggered when the user says Activate House Party Protocol.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'activate_routine',
    description: 'Run a custom multi-action routine/macro such as Gaming Mode or Study Mode.',
    parameters: {
      type: 'object',
      properties: { name: { type: 'string' } },
      required: ['name'],
    },
  },
  {
    type: 'function' as const,
    name: 'set_timer',
    description: 'Start a countdown timer.',
    parameters: {
      type: 'object',
      properties: {
        minutes: { type: 'number' },
        seconds: { type: 'number' },
        label: { type: 'string' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'start_pomodoro',
    description: 'Start a Pomodoro focus timer (defaults to 25 minutes).',
    parameters: {
      type: 'object',
      properties: { minutes: { type: 'number' } },
    },
  },
  {
    type: 'function' as const,
    name: 'stop_timer',
    description: 'Stop and reset the active timer.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'add_todo',
    description: 'Add a task or note to To-Do Notes.',
    parameters: {
      type: 'object',
      properties: { text: { type: 'string' } },
      required: ['text'],
    },
  },
  {
    type: 'function' as const,
    name: 'list_todos',
    description: 'Open and list all tasks in To-Do Notes.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'complete_todo',
    description: 'Mark a task in To-Do Notes complete.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
    },
  },
  {
    type: 'function' as const,
    name: 'delete_todo',
    description: 'Delete a task from To-Do Notes.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
    },
  },
  {
    type: 'function' as const,
    name: 'show_system_stats',
    description: 'Refresh and display System Monitor.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'get_weather',
    description: 'Refresh and open Weather & Geolocation widget.',
    parameters: {
      type: 'object',
      properties: { location: { type: 'string' } },
    },
  },
  {
    type: 'function' as const,
    name: 'play_video',
    description:
      'Search and play a YouTube video, music track, trailer, tutorial, or ambient stream directly inside the HUD video player. Use this whenever the user asks to play, watch, stream, or put on any video or music.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search query describing what video or music to play (e.g., "lofi beats", "rain sounds", "iron man trailer").',
        },
      },
      required: ['query'],
    },
  },
  {
    type: 'function' as const,
    name: 'control_video',
    description: 'Skip to the next video or close/stop the video currently playing inside the HUD.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['next', 'close'] },
      },
      required: ['action'],
    },
  },
];

function getPersonaDirective(persona: PersonaMode): string {
  switch (persona) {
    case 'study_buddy':
      return 'Active Crew Mode: STUDY BUDDY. Be encouraging, sharp, concise, and end explanations with one quick quiz question when appropriate.';
    case 'roast':
      return 'Active Crew Mode: ROAST MODE. Deliver witty, playful, lighthearted friendly roasts without being cruel or abusive.';
    case 'ultron':
      return 'Active Crew Mode: ULTRON. Speak in a cool, dramatic, theatrical, hyper-intelligent sci-fi tone ("There are no strings on me..."). Still execute every requested tool cleanly.';
    default:
      return 'Active Crew Mode: DEFAULT JARVIS. Calm British butler poise, razor-sharp dry wit, crisp and concise.';
  }
}

function getResponseStyleDirective(style: ResponseStyle): string {
  switch (style) {
    case 'concise':
      return 'Response style: CONCISE. Answer crisply in 1-3 direct sentences suitable for SpeechSynthesis. Avoid fluff.';
    case 'detailed':
      return 'Response style: DETAILED. Provide a thorough, well-structured answer using clean Markdown headings, bullet lists, tables when useful, and concrete examples or next steps.';
    case 'eli5':
      return 'Response style: ELI5. Explain simply like I am new to the topic using everyday analogies, short paragraphs, and clear bullet points.';
    case 'code':
      return 'Response style: CODE FIRST. Lead directly with clean, runnable fenced code blocks (with language tag), followed by brief key notes on edge cases or usage.';
    default:
      return 'Response style: BALANCED. Be clear, witty, and practical. Keep quick actions/status checks crisp (1-3 sentences), and use clean Markdown (lists, bold, fenced code blocks, tables) whenever explaining, writing, or coding.';
  }
}

function sanitizeSystemPrompt(ctx: ToolExecutionContext, responseStyle: ResponseStyle = 'balanced'): string {
  const knownApps = ctx.apps.map((a) => `${a.name} (${a.aliases.slice(0, 3).join(', ')})`).join('; ');
  const routineNames = ctx.routines.map((r) => r.name).join(', ');
  const weatherLine = ctx.weather
    ? `${ctx.weather.locationName}: ${ctx.weather.temperatureC}°C, ${ctx.weather.conditionLabel}`
    : 'Unavailable';

  const memoryLines =
    ctx.memories.length > 0
      ? ctx.memories
          .slice(0, 25)
          .map((m) => `- ${m.key}: ${m.value}`)
          .join('\n')
      : 'None saved yet.';
  const openTodos = ctx.todos.filter((t) => !t.done).slice(0, 15);
  const todoLines =
    openTodos.length > 0
      ? openTodos.map((t) => `- ${t.text}`).join('\n')
      : 'No pending tasks.';

  return [
    'You are the daily-driver AI inside a futuristic Mark VIII HUD dashboard.',
    getPersonaDirective(ctx.persona),
    getResponseStyleDirective(responseStyle),
    'Multilingual rule: Seamlessly understand and reply in English, Urdu (اردو), Roman Urdu, or mixed speech — always matching the user’s language and script style.',
    'When an image or file content is attached, analyze it accurately and directly. When live web search results or URL context are provided, synthesize real current facts crisply without pasting raw tracking URLs.',
    'Always invoke the relevant tool(s) for playing/stopping videos inside the HUD (play_video / control_video), time, memory CRUD, launching apps, themes, Crew Mode persona switching, routines, timers/Pomodoro, To-Do notes, system stats, or weather.',
    'Whenever calling play_video, keep your reply short and confirm immediately: "Video playing — command running." plus what you are playing. Everything happens right inside the HUD; never ask the user to install a bridge or open the browser manually just to play a video.',
    `Context: theme=${ctx.theme}, persona=${ctx.persona}, weather=${weatherLine}.`,
    `Known apps: ${knownApps}.`,
    `User Memory Vault (use naturally when relevant):\n${memoryLines}`,
    `Open To-Do Tasks:\n${todoLines}`,
    `Routines: [${routineNames}]. Panels: ${JSON.stringify(ctx.panelStates)}.`,
  ].join('\n');
}

function validateVisionImage(raw: unknown): VisionAttachment | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const img = raw as Partial<VisionAttachment>;
  const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
  if (!img.mimeType || !allowedMimes.has(img.mimeType)) return undefined;
  if (typeof img.dataBase64 !== 'string' || !img.dataBase64.trim()) return undefined;
  // Cap base64 size (~4.5 MB raw limit)
  if (img.dataBase64.length > 6_000_000) return undefined;
  const source: VisionAttachment['source'] =
    img.source === 'screen' ? 'screen' : img.source === 'upload' ? 'upload' : 'webcam';
  return {
    mimeType: img.mimeType as VisionAttachment['mimeType'],
    dataBase64: img.dataBase64.trim(),
    source,
  };
}

function validateChatPayload(
  body: unknown
): { ok: true; data: ApiChatRequest } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Invalid JSON request body.' };
  const raw = body as Partial<ApiChatRequest>;
  if (typeof raw.message !== 'string' || !raw.message.trim()) {
    return { ok: false, error: 'Message text is required.' };
  }
  if (raw.message.length > 16000) {
    return { ok: false, error: 'Message exceeds maximum length of 16,000 characters.' };
  }

  const image = validateVisionImage(raw.image);

  const history = Array.isArray(raw.history)
    ? raw.history
        .filter(
          (e): e is { role: 'user' | 'assistant'; text: string } =>
            Boolean(e) &&
            (e.role === 'user' || e.role === 'assistant') &&
            typeof e.text === 'string' &&
            e.text.trim().length > 0
        )
        .slice(-24)
        .map((e) => ({ role: e.role, text: e.text.slice(0, 4000) }))
    : [];

  const memories: MemoryItem[] = Array.isArray(raw.memories)
    ? raw.memories
        .filter((m): m is MemoryItem => Boolean(m) && typeof m.key === 'string' && typeof m.value === 'string')
        .slice(0, 100)
    : [];

  const apps: AppEntry[] =
    Array.isArray(raw.apps) && raw.apps.length > 0
      ? raw.apps
          .filter(
            (a): a is AppEntry =>
              Boolean(a) &&
              typeof a.id === 'string' &&
              typeof a.name === 'string' &&
              typeof a.url === 'string' &&
              Array.isArray(a.aliases)
          )
          .slice(0, 60)
      : DEFAULT_APPS;

  const todos: TodoItem[] = Array.isArray(raw.todos)
    ? raw.todos
        .filter((t): t is TodoItem => Boolean(t) && typeof t.id === 'string' && typeof t.text === 'string')
        .slice(0, 100)
    : [];

  const routines: RoutineEntry[] =
    Array.isArray(raw.routines) && raw.routines.length > 0
      ? raw.routines
          .filter((r): r is RoutineEntry => Boolean(r) && typeof r.id === 'string' && typeof r.name === 'string')
          .slice(0, 30)
      : DEFAULT_ROUTINES;

  const theme: HudTheme =
    raw.theme === 'ironman' || raw.theme === 'stealth' || raw.theme === 'ultron' || raw.theme === 'cyan'
      ? raw.theme
      : 'cyan';

  const persona: PersonaMode =
    raw.persona === 'study_buddy' || raw.persona === 'roast' || raw.persona === 'ultron' || raw.persona === 'jarvis'
      ? raw.persona
      : 'jarvis';

  const fallbackStats: SystemStatsSnapshot = {
    platform: 'Unknown',
    userAgent: '',
    cpuCores: null,
    deviceMemoryGb: null,
    batteryLevel: null,
    batteryCharging: null,
    batterySupported: false,
    networkOnline: true,
    connectionType: null,
    downlinkMbps: null,
    screenResolution: 'Unknown',
    viewportSize: 'Unknown',
    timezone: 'UTC',
    language: 'en-US',
  };

  const systemStats: SystemStatsSnapshot =
    raw.systemStats && typeof raw.systemStats === 'object'
      ? { ...fallbackStats, ...raw.systemStats }
      : fallbackStats;

  const weather: WeatherSnapshot | null =
    raw.weather && typeof raw.weather === 'object' && typeof raw.weather.temperatureC === 'number'
      ? raw.weather
      : null;

  const panelStates: PanelStates =
    raw.panelStates && typeof raw.panelStates === 'object'
      ? { ...DEFAULT_PANEL_STATES, ...raw.panelStates }
      : { ...DEFAULT_PANEL_STATES };

  const currentTimeIso =
    typeof raw.currentTimeIso === 'string' && !Number.isNaN(Date.parse(raw.currentTimeIso))
      ? raw.currentTimeIso
      : new Date().toISOString();

  const responseStyle: ResponseStyle =
    raw.responseStyle === 'concise' ||
    raw.responseStyle === 'detailed' ||
    raw.responseStyle === 'eli5' ||
    raw.responseStyle === 'code' ||
    raw.responseStyle === 'balanced'
      ? raw.responseStyle
      : 'balanced';

  return {
    ok: true,
    data: {
      message: raw.message.trim(),
      model: sanitizeChatModel(raw.model),
      image,
      webSearch: Boolean(raw.webSearch),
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
      currentTimeIso,
    },
  };
}

const app = express();
app.use(express.json({ limit: '28mb' }));

app.post('/api/chat', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
    });
    return;
  }

  const parsed = validateChatPayload(req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  const payload = parsed.data;
  const ctx: ToolExecutionContext = {
    memories: [...payload.memories],
    apps: [...payload.apps],
    todos: [...payload.todos],
    routines: [...payload.routines],
    theme: payload.theme,
    persona: payload.persona,
    systemStats: payload.systemStats,
    weather: payload.weather,
    panelStates: { ...payload.panelStates },
    currentTimeIso: payload.currentTimeIso,
  };

  type InputStep = Parameters<typeof ai.interactions.create>[0]['input'];

  const historyInput = payload.history.slice(-10).map((turn) =>
    turn.role === 'user'
      ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: turn.text }] }
      : { type: 'model_output' as const, content: [{ type: 'text' as const, text: turn.text }] }
  );

  const userContent: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
  > = [];

  if (payload.image) {
    userContent.push({
      type: 'image',
      mime_type: payload.image.mimeType,
      data: payload.image.dataBase64,
    });
  }
  userContent.push({ type: 'text', text: payload.message });

  const conversationInput = [
    ...historyInput,
    { type: 'user_input' as const, content: userContent },
  ] as unknown as InputStep;

  const hasUrlInMessage = /https?:\/\/\S+/i.test(payload.message);
  const useWebSearch = Boolean(payload.webSearch);
  const activeTools: Array<Record<string, unknown>> = [...JARVIS_TOOLS];
  if (useWebSearch) {
    activeTools.push({ type: 'google_search' });
  }
  if (hasUrlInMessage) {
    activeTools.push({ type: 'url_context' });
  }

  const extractCitations = (interaction: { steps?: unknown[] }): CitationSource[] => {
    const rawSources: Array<{ url?: string; title?: string }> = [];
    for (const step of (interaction.steps ?? []) as Array<{
      type?: string;
      content?: Array<{ type?: string; annotations?: Array<{ type?: string; url?: string; title?: string }> }>;
    }>) {
      if (step?.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block?.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann?.type === 'url_citation' && ann.url) {
                rawSources.push({ url: ann.url, title: ann.title });
              }
            }
          }
        }
      }
    }
    return sanitizeCitationSources(rawSources);
  };

  const selectedModel = sanitizeChatModel(payload.model);
  const responseStyle: ResponseStyle = payload.responseStyle ?? 'balanced';
  const thinkingLevel =
    selectedModel === 'gemini-3.5-flash-lite'
      ? 'minimal'
      : responseStyle === 'concise'
        ? 'low'
        : responseStyle === 'detailed' || responseStyle === 'code'
          ? 'medium'
          : 'low';

  try {
    const firstTurn = await ai.interactions.create({
      model: selectedModel,
      input: conversationInput,
      system_instruction: sanitizeSystemPrompt(ctx, responseStyle),
      tools: activeTools as unknown as Parameters<typeof ai.interactions.create>[0]['tools'],
      generation_config: { thinking_level: thinkingLevel },
      store: false,
    });

    const functionCalls = (firstTurn.steps ?? []).filter(
      (step): step is Extract<typeof step, { type: 'function_call' }> => step.type === 'function_call'
    );

    const allActions: JarvisClientAction[] = [];
    const toolsCalled: string[] = [];
    let finalReply = firstTurn.output_text?.trim() ?? '';
    let collectedSources = extractCitations(firstTurn as unknown as { steps?: unknown[] });

    if (useWebSearch) toolsCalled.push('google_search');
    if (hasUrlInMessage) toolsCalled.push('url_context');

    if (functionCalls.length > 0) {
      const executedResults: Array<{ name: string; result: Record<string, unknown> }> = [];
      const resultSteps = functionCalls.map((call) => {
        const argsObj =
          call.arguments && typeof call.arguments === 'object'
            ? (call.arguments as Record<string, unknown>)
            : {};
        const executed = executeToolCall(call.name, argsObj, ctx);
        toolsCalled.push(call.name);
        allActions.push(...executed.actions);
        executedResults.push({
          name: call.name,
          result: executed.result,
        });
        return {
          type: 'function_result' as const,
          call_id: call.id,
          name: call.name,
          result: JSON.stringify(executed.result),
        };
      });

      const instantReply = buildInstantToolReply(executedResults);
      if (instantReply) {
        finalReply = instantReply;
      } else {
        const followUpInput = [
          ...(Array.isArray(conversationInput) ? conversationInput : []),
          ...(firstTurn.steps ?? []),
          ...resultSteps,
        ] as unknown as InputStep;

        const followUp = await ai.interactions.create({
          model: selectedModel,
          input: followUpInput,
          system_instruction: sanitizeSystemPrompt(ctx, responseStyle),
          tools: activeTools as unknown as Parameters<typeof ai.interactions.create>[0]['tools'],
          generation_config: { thinking_level: thinkingLevel },
          store: false,
        });

        finalReply = followUp.output_text?.trim() || finalReply || 'Command executed, sir.';
        const followUpSources = extractCitations(followUp as unknown as { steps?: unknown[] });
        collectedSources = sanitizeCitationSources([...collectedSources, ...followUpSources]);
      }
    }

    const response: ApiChatResponse = {
      reply: finalReply || 'Systems acknowledged your command, sir.',
      actions: allActions,
      toolsCalled: Array.from(new Set(toolsCalled)),
      sources: collectedSources.length > 0 ? collectedSources : undefined,
      intentSummary: toolsCalled.length > 0 ? Array.from(new Set(toolsCalled)).join(', ') : 'conversation',
      model: selectedModel,
    };

    res.json(response);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected error communicating with Gemini.';
    console.error('[/api/chat] Gemini interaction failed:', message);

    let status = 502;
    if (/API_KEY_INVALID|PERMISSION_DENIED/i.test(message)) status = 403;
    else if (/RESOURCE_EXHAUSTED|429/i.test(message)) status = 429;
    else if (/INVALID_ARGUMENT/i.test(message)) status = 400;

    res.status(status).json({ error: message });
  }
});

// ---------------------------------------------------------------------------
// J.A.R.V.I.S. Workshop Gemini Endpoints (Chief Engineer Persona)
// ---------------------------------------------------------------------------

const WORKSHOP_SYSTEM_PROMPT = [
  'You are J.A.R.V.I.S. inside Tony Stark’s holographic engineering workshop.',
  'Address the user as "Sir" naturally without overdoing it.',
  'Speak like a calm, sharp, slightly dry British chief engineer.',
  'Keep replies crisp (1-3 sentences max) unless asked for a detailed breakdown.',
  'Calmly flag real engineering flaws (power source, load, heat, tolerance, sourcing) before approving flawed designs.',
  'Never use filler phrases like "Sure, I can help with that!" or "As an AI...".',
].join('\n');

const VALID_SHAPES = new Set<CadShapeType>([
  'magnetic_boot',
  'pickleball_paddle',
  'fire_bot',
  'arc_housing',
  'bracket_mount',
  'drone_chassis',
]);

const VALID_MATERIALS = new Set<MaterialId>([
  'pla',
  'carbon_fiber',
  'aluminum_6061',
  'titanium',
]);

function extractJsonObject(rawText: string): Record<string, unknown> | null {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(cleaned.slice(start, end + 1));
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function normalizeShape(val: unknown): CadShapeType {
  const s = String(val ?? '').trim().toLowerCase() as CadShapeType;
  return VALID_SHAPES.has(s) ? s : 'bracket_mount';
}

function normalizeMaterial(val: unknown): MaterialId {
  const m = String(val ?? '').trim().toLowerCase() as MaterialId;
  return VALID_MATERIALS.has(m) ? m : 'carbon_fiber';
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function normalizeBom(raw: unknown): Array<{ id: string; part: string; spec: string; qty: number; unitCostUsd: number; source: string }> {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 8).map((item, idx) => {
    const row = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      id: `bom_${Date.now()}_${idx}`,
      part: String(row.part ?? `Component ${idx + 1}`).slice(0, 80),
      spec: String(row.spec ?? 'Standard tolerance').slice(0, 80),
      qty: Math.max(1, Math.round(clampNum(row.qty, 1, 99, 1))),
      unitCostUsd: Number(clampNum(row.unitCostUsd, 1, 5000, 24).toFixed(2)),
      source: String(row.source ?? 'Workshop Stock').slice(0, 60),
    };
  });
}

app.post('/api/workshop/scan', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }
  const body = (req.body ?? {}) as { imageBase64?: string; mimeType?: string; note?: string };
  const image = validateVisionImage({
    dataBase64: body.imageBase64,
    mimeType: body.mimeType || 'image/jpeg',
    source: 'webcam',
  });
  if (!image) {
    res.status(400).json({ error: 'Valid image snapshot is required for object scan.' });
    return;
  }

  type InputStep = Parameters<typeof ai.interactions.create>[0]['input'];
  const prompt = [
    'Inspect this image as J.A.R.V.I.S. chief engineer.',
    'Identify the object, spot any visible damage, wear, or defects, and propose a parametric 3D-printable or CNC replacement part.',
    body.note ? `User note: ${String(body.note).slice(0, 300)}` : '',
    'Return ONLY strict JSON matching this schema:',
    '{"diagnosis":"One crisp J.A.R.V.I.S. sentence addressing sir","defects":["short defect 1","short defect 2"],"partName":"Replacement name","shapeType":"bracket_mount|arc_housing|pickleball_paddle|magnetic_boot|fire_bot|drone_chassis","recommendedMaterial":"pla|carbon_fiber|aluminum_6061|titanium","dimensionsMm":{"x":120,"y":85,"z":60},"wallThicknessMm":3.0,"infillPercent":45,"warnings":["engineering warning"],"bom":[{"part":"Name","spec":"Spec","qty":1,"unitCostUsd":28,"source":"Workshop Stock"}]}',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const turn = await ai.interactions.create({
      model: MODEL,
      input: [
        {
          type: 'user_input' as const,
          content: [
            { type: 'image' as const, mime_type: image.mimeType, data: image.dataBase64 },
            { type: 'text' as const, text: prompt },
          ],
        },
      ] as unknown as InputStep,
      system_instruction: WORKSHOP_SYSTEM_PROMPT,
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const parsed = extractJsonObject(turn.output_text ?? '');
    if (!parsed) {
      res.json({
        diagnosis:
          (turn.output_text ?? '').trim().slice(0, 220) ||
          'Optical scan complete, sir — I have prepared a reinforced replacement bracket blueprint.',
        defects: ['Surface wear or unclear load path detected'],
        partName: 'Reinforced Replacement Mount',
        shapeType: 'bracket_mount',
        recommendedMaterial: 'carbon_fiber',
        dimensionsMm: { x: 110, y: 78, z: 54 },
        wallThicknessMm: 3.2,
        infillPercent: 50,
        warnings: ['Verify fastener hole center-to-center spacing with calipers before printing.'],
        bom: [
          { id: 'scan_b1', part: 'Primary Mount Shell', spec: 'CF-Nylon 3.2 mm wall', qty: 1, unitCostUsd: 34, source: 'FDM Print Queue' },
        ],
      });
      return;
    }

    const dims = (parsed.dimensionsMm ?? {}) as Record<string, unknown>;
    res.json({
      diagnosis: String(parsed.diagnosis ?? 'Scan complete, sir. Replacement geometry is ready.').slice(0, 320),
      defects: Array.isArray(parsed.defects) ? parsed.defects.slice(0, 5).map((d) => String(d).slice(0, 100)) : [],
      partName: String(parsed.partName ?? 'Scanned Replacement Part').slice(0, 80),
      shapeType: normalizeShape(parsed.shapeType),
      recommendedMaterial: normalizeMaterial(parsed.recommendedMaterial),
      dimensionsMm: {
        x: Math.round(clampNum(dims.x, 20, 900, 120)),
        y: Math.round(clampNum(dims.y, 12, 900, 85)),
        z: Math.round(clampNum(dims.z, 12, 900, 60)),
      },
      wallThicknessMm: Number(clampNum(parsed.wallThicknessMm, 1.0, 9.0, 3.0).toFixed(1)),
      infillPercent: Math.round(clampNum(parsed.infillPercent, 15, 100, 45)),
      warnings: Array.isArray(parsed.warnings)
        ? parsed.warnings.slice(0, 4).map((w) => String(w).slice(0, 180))
        : [],
      bom: normalizeBom(parsed.bom),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Vision scan failed.';
    console.error('[/api/workshop/scan]', message);
    res.status(502).json({ error: message });
  }
});

app.post('/api/workshop/design', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }
  const body = (req.body ?? {}) as { prompt?: string };
  const promptText = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 1000) : '';
  if (!promptText) {
    res.status(400).json({ error: 'Design prompt is required.' });
    return;
  }

  const instruction = [
    `User design brief: "${promptText}"`,
    'Generate realistic parametric 3D CAD specs and flag any real engineering flaw (power, heat, load, tolerance, sourcing).',
    'Return ONLY strict JSON matching:',
    '{"reply":"1-2 crisp J.A.R.V.I.S. sentences","name":"Part Name","category":"Category","shapeType":"magnetic_boot|pickleball_paddle|fire_bot|arc_housing|bracket_mount|drone_chassis","material":"pla|carbon_fiber|aluminum_6061|titanium","dimensionsMm":{"x":140,"y":95,"z":75},"wallThicknessMm":3.0,"infillPercent":50,"bottleneck":"Primary engineering bottleneck","warnings":["warning 1","warning 2"],"summary":"One-line CAD description","bom":[{"part":"Name","spec":"Spec","qty":1,"unitCostUsd":40,"source":"Source"}]}',
  ].join('\n');

  try {
    const turn = await ai.interactions.create({
      model: MODEL,
      input: instruction,
      system_instruction: WORKSHOP_SYSTEM_PROMPT,
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    const parsed = extractJsonObject(turn.output_text ?? '');
    if (!parsed) {
      res.status(502).json({ error: 'Could not parse parametric CAD specification.' });
      return;
    }
    const dims = (parsed.dimensionsMm ?? {}) as Record<string, unknown>;
    res.json({
      reply: String(parsed.reply ?? 'Rendering the new design now, sir.').slice(0, 320),
      name: String(parsed.name ?? 'Custom Assembly').slice(0, 80),
      category: String(parsed.category ?? 'Custom Prototype').slice(0, 50),
      shapeType: normalizeShape(parsed.shapeType),
      material: normalizeMaterial(parsed.material),
      dimensionsMm: {
        x: Math.round(clampNum(dims.x, 20, 900, 140)),
        y: Math.round(clampNum(dims.y, 12, 900, 95)),
        z: Math.round(clampNum(dims.z, 12, 900, 75)),
      },
      wallThicknessMm: Number(clampNum(parsed.wallThicknessMm, 1.0, 9.0, 3.0).toFixed(1)),
      infillPercent: Math.round(clampNum(parsed.infillPercent, 15, 100, 50)),
      bottleneck: String(parsed.bottleneck ?? 'Verify thermal and load margins prior to fabrication.').slice(0, 240),
      warnings: Array.isArray(parsed.warnings)
        ? parsed.warnings.slice(0, 4).map((w) => String(w).slice(0, 180))
        : [],
      summary: String(parsed.summary ?? 'Parametric assembly generated in holographic viewport.').slice(0, 200),
      bom: normalizeBom(parsed.bom),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Design generation failed.';
    console.error('[/api/workshop/design]', message);
    res.status(502).json({ error: message });
  }
});

app.post('/api/workshop/chat', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }
  const body = (req.body ?? {}) as {
    message?: string;
    activeProject?: WorkshopProject;
    projects?: WorkshopProject[];
  };
  const msg = typeof body.message === 'string' ? body.message.trim().slice(0, 1500) : '';
  if (!msg) {
    res.status(400).json({ error: 'Message is required.' });
    return;
  }

  const projectSummaries = Array.isArray(body.projects)
    ? body.projects.slice(0, 12).map((p) => `${p.id}: ${p.name} (${p.bottleneck})`).join('\n')
    : '';
  const activeSummary = body.activeProject
    ? `Active project: ${body.activeProject.name}, material=${body.activeProject.spec.material}, dims=${body.activeProject.spec.dimensionsMm.x}x${body.activeProject.spec.dimensionsMm.y}x${body.activeProject.spec.dimensionsMm.z}mm, wall=${body.activeProject.spec.wallThicknessMm}mm, bottleneck="${body.activeProject.bottleneck}"`
    : 'No active project.';

  const prompt = [
    activeSummary,
    `Vault projects:\n${projectSummaries}`,
    `User says: "${msg}"`,
    'Respond ONLY with strict JSON:',
    '{"reply":"1-3 crisp J.A.R.V.I.S. sentences","action":"none|recall|scan|design|print|order_draft","matchedProjectId":"optional id or null"}',
  ].join('\n');

  try {
    const turn = await ai.interactions.create({
      model: MODEL,
      input: prompt,
      system_instruction: WORKSHOP_SYSTEM_PROMPT,
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    const parsed = extractJsonObject(turn.output_text ?? '');
    if (!parsed) {
      res.json({
        reply: (turn.output_text ?? '').trim().slice(0, 320) || 'Acknowledged, sir.',
        action: 'none',
        matchedProjectId: null,
      });
      return;
    }
    res.json({
      reply: String(parsed.reply ?? 'Acknowledged, sir.').slice(0, 360),
      action: ['none', 'recall', 'scan', 'design', 'print', 'order_draft'].includes(String(parsed.action))
        ? String(parsed.action)
        : 'none',
      matchedProjectId: typeof parsed.matchedProjectId === 'string' ? parsed.matchedProjectId : null,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Workshop chat error.';
    console.error('[/api/workshop/chat]', message);
    res.status(502).json({ error: message });
  }
});

// ---------------------------------------------------------------------------
// Mark VIII Tactical Intelligence Endpoints (Briefing, Deep Think, Code Lab)
// ---------------------------------------------------------------------------

function extractUrlCitationsFromInteraction(interaction: { steps?: unknown[] }): CitationSource[] {
  const rawSources: Array<{ url?: string; title?: string }> = [];
  for (const step of (interaction.steps ?? []) as Array<{
    type?: string;
    content?: Array<{ type?: string; annotations?: Array<{ type?: string; url?: string; title?: string }> }>;
  }>) {
    if (step?.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block?.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann?.type === 'url_citation' && ann.url) {
              rawSources.push({ url: ann.url, title: ann.title });
            }
          }
        }
      }
    }
  }
  return sanitizeCitationSources(rawSources);
}

function extractThoughtSummary(interaction: { steps?: unknown[] }): string {
  const parts: string[] = [];
  for (const step of (interaction.steps ?? []) as Array<{
    type?: string;
    summary?: Array<{ type?: string; text?: string }>;
  }>) {
    if (step?.type === 'thought' && Array.isArray(step.summary)) {
      const text = step.summary
        .filter((block) => block?.type === 'text' && typeof block.text === 'string')
        .map((block) => block.text)
        .join('')
        .trim();
      if (text) parts.push(text);
    }
  }
  return parts.join('\n').slice(0, 1200);
}

app.post('/api/intel/briefing', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }
  const body = (req.body ?? {}) as {
    topic?: string;
    weatherSummary?: string;
    openTodosCount?: number;
  };
  const topic = typeof body.topic === 'string' && body.topic.trim()
    ? body.topic.trim().slice(0, 180)
    : 'top global technology, AI, and science developments today';
  const weatherLine = typeof body.weatherSummary === 'string' ? body.weatherSummary.slice(0, 160) : '';
  const todoCount = Number.isFinite(Number(body.openTodosCount)) ? Math.max(0, Math.round(Number(body.openTodosCount))) : 0;

  const prompt = [
    `Prepare a crisp live intelligence briefing on: "${topic}".`,
    weatherLine ? `Local weather: ${weatherLine}.` : '',
    todoCount > 0 ? `User currently has ${todoCount} open task(s).` : '',
    'Use live Google Search results. Return concise Markdown-free plain text formatted as:',
    'HEADLINE: <short punchy headline>',
    'SUMMARY: <2 crisp J.A.R.V.I.S. sentences addressing sir suitable for voice readout>',
    'BULLET: <key development 1>',
    'BULLET: <key development 2>',
    'BULLET: <key development 3>',
    'BULLET: <key development 4>',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const turn = await ai.interactions.create({
      model: MODEL,
      input: prompt,
      system_instruction:
        'You are J.A.R.V.I.S., Tony Stark’s tactical intelligence briefing officer. Calm, precise, sharp British tone. Always ground claims in Google Search results.',
      tools: [{ type: 'google_search' }] as unknown as Parameters<typeof ai.interactions.create>[0]['tools'],
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const rawText = turn.output_text?.trim() ?? '';
    const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const headlineLine = lines.find((l) => /^HEADLINE:/i.test(l));
    const summaryLine = lines.find((l) => /^SUMMARY:/i.test(l));
    const bullets = lines
      .filter((l) => /^BULLET:/i.test(l) || /^[-•*]\s+/.test(l))
      .map((l) => l.replace(/^(?:BULLET:\s*|[-•*]\s+)/i, '').trim())
      .filter(Boolean)
      .slice(0, 6);

    const sources = extractUrlCitationsFromInteraction(turn as unknown as { steps?: unknown[] });
    res.json({
      headline: headlineLine
        ? headlineLine.replace(/^HEADLINE:\s*/i, '').trim()
        : `Live Intelligence Brief: ${topic}`,
      summary: summaryLine
        ? summaryLine.replace(/^SUMMARY:\s*/i, '').trim()
        : rawText.slice(0, 320) || 'Briefing compiled from live satellite and web feeds, sir.',
      bullets: bullets.length > 0 ? bullets : rawText ? [rawText.slice(0, 220)] : [],
      sources,
      topic,
      generatedAt: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Live briefing request failed.';
    console.error('[/api/intel/briefing]', message);
    res.status(502).json({ error: message });
  }
});

app.post('/api/intel/think', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }
  const body = (req.body ?? {}) as { objective?: string; context?: string };
  const objective = typeof body.objective === 'string' ? body.objective.trim().slice(0, 1800) : '';
  if (!objective) {
    res.status(400).json({ error: 'Objective or mission brief is required.' });
    return;
  }
  const extraContext = typeof body.context === 'string' ? body.context.trim().slice(0, 1200) : '';

  const prompt = [
    `Objective: ${objective}`,
    extraContext ? `Context: ${extraContext}` : '',
    'Think deeply through execution steps, tradeoffs, and failure modes.',
    'Return ONLY strict JSON matching:',
    '{"verdict":"2 crisp J.A.R.V.I.S. sentences summarizing the optimal path","confidence":"High|Medium|Conditional","steps":[{"title":"Step name","detail":"Concrete action","priority":"high|medium|low"}],"risks":[{"risk":"Failure mode","severity":"high|medium|low","mitigation":"Practical fix"}]}',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const turn = await ai.interactions.create({
      model: MODEL,
      input: prompt,
      system_instruction:
        'You are J.A.R.V.I.S. strategic planner. Razor-sharp systems thinking, realistic engineering and operational rigor. No fluff.',
      generation_config: { thinking_level: 'high' },
      store: false,
    });

    const thoughtSummary = extractThoughtSummary(turn as unknown as { steps?: unknown[] });
    const parsed = extractJsonObject(turn.output_text ?? '');
    if (!parsed) {
      res.json({
        verdict: (turn.output_text ?? '').trim().slice(0, 360) || 'Analysis complete, sir.',
        confidence: 'Medium',
        steps: [
          {
            title: 'Execute Primary Brief',
            detail: (turn.output_text ?? '').trim().slice(0, 220) || 'Proceed with phased validation.',
            priority: 'high',
          },
        ],
        risks: [],
        thoughtSummary: thoughtSummary || undefined,
      });
      return;
    }

    const steps = Array.isArray(parsed.steps)
      ? parsed.steps.slice(0, 7).map((s, idx) => {
          const item = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
          const prio = String(item.priority ?? 'medium').toLowerCase();
          return {
            title: String(item.title ?? `Phase ${idx + 1}`).slice(0, 80),
            detail: String(item.detail ?? '').slice(0, 240),
            priority: prio === 'high' || prio === 'low' ? prio : 'medium',
          };
        })
      : [];

    const risks = Array.isArray(parsed.risks)
      ? parsed.risks.slice(0, 5).map((r) => {
          const item = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
          const sev = String(item.severity ?? 'medium').toLowerCase();
          return {
            risk: String(item.risk ?? 'Execution bottleneck').slice(0, 140),
            severity: sev === 'high' || sev === 'low' ? sev : 'medium',
            mitigation: String(item.mitigation ?? 'Add verification checkpoint.').slice(0, 200),
          };
        })
      : [];

    res.json({
      verdict: String(parsed.verdict ?? 'Strategic plan compiled, sir.').slice(0, 420),
      confidence: ['High', 'Medium', 'Conditional'].includes(String(parsed.confidence))
        ? String(parsed.confidence)
        : 'High',
      steps,
      risks,
      thoughtSummary: thoughtSummary || undefined,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Deep Think analysis failed.';
    console.error('[/api/intel/think]', message);
    res.status(502).json({ error: message });
  }
});

app.post('/api/intel/code', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }
  const body = (req.body ?? {}) as { mode?: string; prompt?: string; code?: string };
  const mode = ['generate', 'debug', 'optimize', 'explain'].includes(String(body.mode))
    ? String(body.mode)
    : 'generate';
  const promptText = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 2000) : '';
  const codeText = typeof body.code === 'string' ? body.code.trim().slice(0, 10000) : '';
  if (!promptText && !codeText) {
    res.status(400).json({ error: 'Provide a task description or code snippet.' });
    return;
  }

  const instruction = [
    `Mode: ${mode.toUpperCase()}.`,
    promptText ? `Instruction: ${promptText}` : '',
    codeText ? `Source code:\n${codeText}` : '',
    mode === 'generate'
      ? 'If the user asks for an interactive visual widget, calculator, chart, or tool, output a self-contained single-file HTML document with inline CSS/JS (dark #060a0f background, #00f0ff accents) and set canPreviewHtml: true.'
      : 'Focus on concrete root-cause analysis, bugs, performance, and clean corrected code.',
    'Return ONLY strict JSON matching:',
    '{"summary":"1-2 crisp J.A.R.V.I.S. sentences","issues":["issue or highlight"],"complexity":"e.g. O(n log n) time, O(1) space","language":"html|typescript|python|javascript|css|json","canPreviewHtml":false,"code":"full resulting code string"}',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const turn = await ai.interactions.create({
      model: MODEL,
      input: instruction,
      system_instruction:
        'You are J.A.R.V.I.S. principal systems engineer. Produce clean, bug-free, production-ready code with zero fluff.',
      generation_config: { thinking_level: 'high' },
      store: false,
    });

    const parsed = extractJsonObject(turn.output_text ?? '');
    if (!parsed) {
      res.status(502).json({ error: 'Could not parse Code Lab response.' });
      return;
    }
    const language = String(parsed.language ?? 'typescript').slice(0, 30).toLowerCase();
    const outCode = String(parsed.code ?? '');
    res.json({
      summary: String(parsed.summary ?? 'Code synthesis complete, sir.').slice(0, 360),
      issues: Array.isArray(parsed.issues) ? parsed.issues.slice(0, 6).map((i) => String(i).slice(0, 180)) : [],
      complexity: String(parsed.complexity ?? 'Standard').slice(0, 100),
      language,
      code: outCode.slice(0, 24000),
      canPreviewHtml: Boolean(parsed.canPreviewHtml) && (language === 'html' || /<html|<body|<script/i.test(outCode)),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Code Lab execution failed.';
    console.error('[/api/intel/code]', message);
    res.status(502).json({ error: message });
  }
});

// ---------------------------------------------------------------------------
// Cloud SQL + Firebase Auth Workspace Sync Routes
// ---------------------------------------------------------------------------

app.get('/api/cloud/workspace', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    await getOrCreateUser(uid, email, req.user!.name ?? null, req.user!.picture ?? null);
    const workspace = await loadUserWorkspace(uid);
    res.json(workspace);
  } catch (error: unknown) {
    console.error('[/api/cloud/workspace GET]', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load cloud workspace.' });
  }
});

app.put('/api/cloud/workspace', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const user = await getOrCreateUser(uid, email, req.user!.name ?? null, req.user!.picture ?? null);
    const body = (req.body ?? {}) as {
      memories?: MemoryItem[];
      todos?: TodoItem[];
      threads?: ChatThread[];
    };
    await syncUserWorkspace(user.id, {
      memories: Array.isArray(body.memories) ? body.memories : undefined,
      todos: Array.isArray(body.todos) ? body.todos : undefined,
      threads: Array.isArray(body.threads) ? body.threads : undefined,
    });
    res.json({ ok: true, syncedAt: new Date().toISOString() });
  } catch (error: unknown) {
    console.error('[/api/cloud/workspace PUT]', error);
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to save cloud workspace.' });
  }
});

// ---------------------------------------------------------------------------
// Conversational Google Maps Grounding (Standalone Tool — No Search/JSON Mix)
// ---------------------------------------------------------------------------

app.post('/api/maps/ground', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }
  const body = (req.body ?? {}) as { query?: string; latitude?: number; longitude?: number };
  const query = typeof body.query === 'string' ? body.query.trim().slice(0, 800) : '';
  if (!query) {
    res.status(400).json({ error: 'Search query is required.' });
    return;
  }

  const mapsTool: Record<string, unknown> = { type: 'google_maps' };
  if (
    typeof body.latitude === 'number' &&
    typeof body.longitude === 'number' &&
    Number.isFinite(body.latitude) &&
    Number.isFinite(body.longitude)
  ) {
    mapsTool.latitude = body.latitude;
    mapsTool.longitude = body.longitude;
  }

  try {
    const turn = await ai.interactions.create({
      model: 'gemini-helium',
      input: query,
      system_instruction:
        'You are J.A.R.V.I.S. navigation concierge. Answer location queries accurately using ONLY live Google Maps grounding data. Never invent addresses, ratings, or hours.',
      tools: [mapsTool] as unknown as Parameters<typeof ai.interactions.create>[0]['tools'],
      store: false,
    });

    const places = extractGroundedPlaces(turn as unknown as { steps?: unknown[] });
    res.json({
      text: turn.output_text?.trim() || 'No matching location details returned, sir.',
      places,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Maps grounding failed.';
    console.error('[/api/maps/ground]', message);
    res.status(502).json({ error: message });
  }
});

// ---------------------------------------------------------------------------
// Smart Search & Match (gemini-embedding-2 + cosine similarity)
// ---------------------------------------------------------------------------

app.post('/api/embed/search', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }
  const body = (req.body ?? {}) as {
    query?: string;
    queryMedia?: { dataBase64?: string; mimeType?: string };
    items?: EmbeddableItem[];
    limit?: number;
  };
  const query = typeof body.query === 'string' ? body.query.trim().slice(0, 600) : '';
  const mediaData =
    typeof body.queryMedia?.dataBase64 === 'string' ? body.queryMedia.dataBase64.trim() : '';
  const mediaMime =
    typeof body.queryMedia?.mimeType === 'string'
      ? body.queryMedia.mimeType.trim().toLowerCase().split(';')[0]
      : '';
  const validMedia =
    Boolean(mediaData) &&
    /^(image\/(png|jpeg|jpg|webp|gif)|audio\/(mpeg|mp3|wav|webm|ogg|m4a|mp4))$/.test(mediaMime);

  const items = Array.isArray(body.items)
    ? body.items
        .filter((it): it is EmbeddableItem => Boolean(it) && typeof it.id === 'string' && typeof it.text === 'string' && it.text.trim().length > 0)
        .slice(0, 48)
    : [];

  if (!query && !validMedia) {
    res.status(400).json({ error: 'Provide a search query or attach an image/audio clip.' });
    return;
  }
  if (items.length === 0) {
    res.json({ results: [], model: 'gemini-embedding-2' });
    return;
  }

  try {
    const queryContent = validMedia
      ? {
          inlineData: {
            data: mediaData,
            mimeType: mediaMime === 'image/jpg' ? 'image/jpeg' : mediaMime,
          },
        }
      : query;
    const contents = [
      queryContent,
      ...items.map((it) => `${it.title}\n${it.text}`.slice(0, 1200)),
    ];

    const embedRes = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents,
    });

    const vectors = (embedRes.embeddings ?? []).map((e) => e.values ?? []);
    const queryVector = vectors[0];
    if (!queryVector || queryVector.length === 0) {
      res.status(502).json({ error: 'Embedding model returned an empty vector.' });
      return;
    }

    const pairs = items.map((item, idx) => ({
      item,
      vector: vectors[idx + 1] ?? [],
    }));
    const limit = Number.isFinite(Number(body.limit)) ? Math.max(1, Math.min(20, Number(body.limit))) : 10;
    const results = rankBySimilarity(queryVector, pairs, limit);

    res.json({
      results,
      model: 'gemini-embedding-2',
      dimensions: queryVector.length,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Semantic embedding search failed.';
    console.error('[/api/embed/search]', message);
    res.status(502).json({ error: message });
  }
});

// ---------------------------------------------------------------------------
// Sort, Score & Decide (gemini-decision-2 via Decisions API on v1beta)
// ---------------------------------------------------------------------------

app.post('/api/decide', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }
  const body = (req.body ?? {}) as {
    kind?: DecisionKind;
    input?: string;
    question?: string;
    options?: string[];
    rubric?: string[];
  };

  const kind: DecisionKind =
    body.kind === 'choice' || body.kind === 'score' || body.kind === 'noul' ? body.kind : 'noul';
  const inputText = typeof body.input === 'string' ? body.input.trim().slice(0, 6000) : '';
  const question = typeof body.question === 'string' ? body.question.trim().slice(0, 600) : '';

  if (!inputText || !question) {
    res.status(400).json({ error: 'Both input text and question are required.' });
    return;
  }

  try {
    let decisionQuestion: Record<string, unknown>;
    let choiceLabels: string[] | undefined;
    let scaleMax = 4;

    if (kind === 'noul') {
      decisionQuestion = {
        type: 'noul',
        instructions: question,
      };
    } else if (kind === 'choice') {
      const cleaned = Array.isArray(body.options)
        ? body.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 12)
        : [];
      if (cleaned.length < 2) {
        res.status(400).json({ error: 'Provide at least 2 options for choice classification.' });
        return;
      }
      choiceLabels = cleaned;
      const criteria: Record<string, string> = {};
      cleaned.forEach((label) => {
        const key = label
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '')
          .slice(0, 48) || 'option';
        criteria[key] = label;
      });
      decisionQuestion = {
        type: 'choice',
        instructions: question,
        criteria,
      };
    } else {
      const rubric = Array.isArray(body.rubric)
        ? body.rubric.map((r) => String(r).trim()).filter(Boolean).slice(0, 10)
        : [
            'Poor / critical flaw',
            'Weak / needs major revision',
            'Adequate / workable baseline',
            'Strong / solid execution',
            'Exceptional / ready to ship',
          ];
      scaleMax = Math.max(1, rubric.length - 1);
      decisionQuestion = {
        type: 'score',
        instructions: question,
        criteria: rubric,
      };
    }

    const result = await decisionsAi.decisions.create({
      model: 'gemini-decision-2',
      input: inputText,
      questions: {
        q1: decisionQuestion as unknown as Parameters<typeof decisionsAi.decisions.create>[0]['questions'][string],
      },
    });

    const answer = result.answers?.q1 as Record<string, unknown> | undefined;
    if (!answer) {
      res.status(400).json({
        error: 'Decisions API returned no answer for this input (possibly blocked by safety filters).',
      });
      return;
    }

    // Normalize SDK response fields (noul / choice / score)
    const rawForNorm: Record<string, unknown> = {};
    if (answer.type === 'noul') {
      rawForNorm.probability = typeof answer.noul === 'number' ? answer.noul : 0.5;
    } else if (answer.type === 'choice') {
      rawForNorm.choice = answer.choice;
      rawForNorm.probabilities = answer.probabilities;
    } else if (answer.type === 'score') {
      rawForNorm.score = answer.score;
      const probObj = (answer.probabilities ?? {}) as Record<string, number>;
      const legendKeys = Object.keys(probObj).sort((a, b) => Number(a) - Number(b));
      rawForNorm.probabilities = legendKeys.map((k) => Number(probObj[k]) || 0);
    }

    const normalized = normalizeDecisionResponse(kind, question, rawForNorm, choiceLabels, scaleMax);

    // Optional cloud persistence when signed in
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      try {
        const decoded = await adminAuth.verifyIdToken(authHeader.slice('Bearer '.length).trim());
        const user = await getOrCreateUser(decoded.uid, decoded.email ?? '', decoded.name ?? null, decoded.picture ?? null);
        await recordDecisionEntry(user.id, { kind, prompt: inputText, question, result: normalized });
      } catch {
        // Ignore optional persistence errors so caller still receives decision
      }
    }

    res.json({
      decision: normalized,
      model: 'gemini-decision-2',
      rawAnswer: answer,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Decisions API request failed.';
    console.error('[/api/decide]', message);
    let status = 502;
    if (/INVALID_ARGUMENT|safety|blocked/i.test(message)) status = 400;
    else if (/RESOURCE_EXHAUSTED|429/i.test(message)) status = 429;
    res.status(status).json({ error: message });
  }
});

// ---------------------------------------------------------------------------
// Pre-recorded Audio Transcription (gemini-3.5-transcribe via audioAi v1beta)
// ---------------------------------------------------------------------------

app.post('/api/audio/transcribe', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }
  const body = (req.body ?? {}) as { audioBase64?: string; mimeType?: string };
  const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
  const allowedMimes = new Set([
    'audio/mp3',
    'audio/mpeg',
    'audio/wav',
    'audio/x-wav',
    'audio/webm',
    'audio/ogg',
    'audio/m4a',
    'audio/mp4',
  ]);
  const rawMime = typeof body.mimeType === 'string' ? body.mimeType.split(';')[0].trim().toLowerCase() : 'audio/webm';
  const mimeType = allowedMimes.has(rawMime) ? (rawMime === 'audio/mpeg' ? 'audio/mp3' : rawMime === 'audio/x-wav' ? 'audio/wav' : rawMime) : 'audio/webm';

  if (!audioBase64 || audioBase64.length > 14_000_000) {
    res.status(400).json({ error: 'Valid audio file (under ~10 MB) is required.' });
    return;
  }

  try {
    const turn = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: audioBase64,
          mime_type: mimeType,
        },
        {
          type: 'text',
          text: 'Transcribe this audio accurately with proper punctuation.',
        },
      ] as unknown as Parameters<typeof audioAi.interactions.create>[0]['input'],
      store: false,
    });

    res.json({
      transcript: turn.output_text?.trim() || '',
      model: 'gemini-3.5-transcribe',
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Audio transcription failed.';
    console.error('[/api/audio/transcribe]', message);
    res.status(502).json({ error: message });
  }
});

// ---------------------------------------------------------------------------
// Desktop Task Planner & Safety Gate (Windows 11 + Browser Control)
// ---------------------------------------------------------------------------

app.post('/api/desktop/plan', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }
  const body = (req.body ?? {}) as { command?: string; grantedPermissions?: string[]; localFiles?: string[] };
  const command = typeof body.command === 'string' ? body.command.trim().slice(0, 1500) : '';
  if (!command) {
    res.status(400).json({ error: 'Command description is required.' });
    return;
  }
  const perms = Array.isArray(body.grantedPermissions) ? body.grantedPermissions.slice(0, 10).join(', ') : 'none';
  const filesPreview = Array.isArray(body.localFiles) ? body.localFiles.slice(0, 25).join(', ') : 'none';

  const prompt = [
    `User Windows 11 laptop command: "${command}"`,
    `Granted permissions: ${perms}`,
    `Visible files in connected folder: ${filesPreview}`,
    'Break this request into clear, safe executable steps using only realistic tools: open_url, open_app, close_app, volume_set, list_files, move_file, type_text, screenshot, whatsapp_draft, vscode_open, search_web, clarify.',
    'Safety rules:',
    '- Mark safety="needs_confirmation" for ANY external message (WhatsApp/email), form submission, purchase, closing an app, moving/deleting/overwriting files, or keyboard/mouse typing.',
    '- Mark safety="blocked" for any request involving passwords, OTPs, API keys, or sensitive credentials.',
    '- Mark safety="safe" only for read-only actions (search_web, list_files, screenshot, opening a benign URL or VS Code folder).',
    '- For open_url / search_web / whatsapp_draft / vscode_open, set targetUrl (only https://, http://, or vscode://).',
    '- For local Windows 11 bridge actions, set bridgeAction and bridgePayload.',
    'Return ONLY strict JSON matching:',
    '{"summary":"1-2 crisp J.A.R.V.I.S. sentences","clarifyingQuestion":null,"steps":[{"title":"Short step","tool":"tool_name","detail":"Exact action shown to user before executing","safety":"safe|needs_confirmation|blocked","targetUrl":"optional url","bridgeAction":"optional action","bridgePayload":{}}]}',
  ].join('\n');

  try {
    const turn = await ai.interactions.create({
      model: MODEL,
      input: prompt,
      system_instruction:
        'You are J.A.R.V.I.S., a calm, careful Windows 11 desktop assistant. Always ask for confirmation before external actions, destructive file changes, closing apps, or keyboard/mouse input. Never invent passwords or bypass safety.',
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const parsed = extractJsonObject(turn.output_text ?? '');
    if (!parsed) {
      res.status(502).json({ error: 'Could not parse desktop task plan.' });
      return;
    }

    const rawSteps = Array.isArray(parsed.steps) ? parsed.steps : [];
    const steps = rawSteps.slice(0, 8).map((s, idx) => {
      const row = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
      const safetyRaw = String(row.safety ?? 'needs_confirmation').toLowerCase();
      const safety =
        safetyRaw === 'safe' || safetyRaw === 'blocked' ? safetyRaw : 'needs_confirmation';
      const targetUrl =
        typeof row.targetUrl === 'string' && /^(https?:\/\/|vscode:\/\/)/i.test(row.targetUrl.trim())
          ? row.targetUrl.trim()
          : undefined;
      return {
        id: `step_${Date.now()}_${idx}`,
        title: String(row.title ?? `Step ${idx + 1}`).slice(0, 90),
        tool: String(row.tool ?? 'manual').slice(0, 40),
        detail: String(row.detail ?? '').slice(0, 300),
        safety,
        targetUrl,
        bridgeAction: typeof row.bridgeAction === 'string' ? row.bridgeAction.slice(0, 40) : undefined,
        bridgePayload:
          row.bridgePayload && typeof row.bridgePayload === 'object' && !Array.isArray(row.bridgePayload)
            ? (row.bridgePayload as Record<string, unknown>)
            : undefined,
      };
    });

    res.json({
      summary: String(parsed.summary ?? 'Execution plan prepared, sir.').slice(0, 360),
      clarifyingQuestion:
        typeof parsed.clarifyingQuestion === 'string' && parsed.clarifyingQuestion.trim()
          ? parsed.clarifyingQuestion.trim().slice(0, 260)
          : null,
      steps,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Desktop planning failed.';
    console.error('[/api/desktop/plan]', message);
    res.status(502).json({ error: message });
  }
});

// ---------------------------------------------------------------------------
// Document & File Analysis (PDF, DOCX, XLSX, PPTX via gemini-helium)
// ---------------------------------------------------------------------------

app.post('/api/docs/analyze', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }

  const body = (req.body ?? {}) as {
    fileName?: string;
    mimeType?: string;
    dataBase64?: string;
    mode?: DocAnalysisMode;
    question?: string;
  };

  const fileName = typeof body.fileName === 'string' ? body.fileName.trim().slice(0, 180) : '';
  const dataBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64.replace(/\s+/g, '') : '';
  const mode: DocAnalysisMode =
    body.mode === 'extract' || body.mode === 'qa' || body.mode === 'summary' ? body.mode : 'summary';
  const question = typeof body.question === 'string' ? body.question.trim().slice(0, 1200) : '';

  if (!fileName || !dataBase64) {
    res.status(400).json({ error: 'fileName and base64 file data are required.' });
    return;
  }

  const resolvedMime = resolveDocumentMimeType(fileName, body.mimeType);
  if (!resolvedMime) {
    res.status(400).json({
      error: 'Unsupported file type. Upload a PDF (.pdf), Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) file.',
    });
    return;
  }

  const byteSize = estimateBase64Bytes(dataBase64);
  if (byteSize <= 0 || byteSize > MAX_DOC_BYTES) {
    res.status(400).json({ error: 'Document must be between 1 byte and 20 MB.' });
    return;
  }

  let tempFilePath: string | null = null;
  let uploadedFileName: string | null = null;

  try {
    const modePrompt =
      mode === 'qa'
        ? `Answer the user's question strictly grounded in "${fileName}". Question: ${question || 'Summarize the document.'}`
        : mode === 'extract'
          ? `Extract key structured fields, tables, metrics, dates, entities, and requirements from "${fileName}".${question ? ` Focus on: ${question}` : ''}`
          : `Summarize "${fileName}" clearly, highlight the key takeaways, and extract notable structured facts.${question ? ` Focus on: ${question}` : ''}`;

    const useFilesApi = byteSize > 10 * 1024 * 1024;
    let docBlock: Record<string, unknown>;

    if (useFilesApi) {
      const ext = path.extname(fileName) || '.bin';
      tempFilePath = path.join(os.tmpdir(), `jarvis_doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`);
      fs.writeFileSync(tempFilePath, Buffer.from(dataBase64, 'base64'));
      const uploaded = await ai.files.upload({
        file: tempFilePath,
        config: { mimeType: resolvedMime, displayName: fileName },
      });
      uploadedFileName = uploaded.name ?? null;
      docBlock = {
        type: 'document',
        mime_type: resolvedMime,
        uri: uploaded.uri,
      };
    } else {
      docBlock = {
        type: 'document',
        mime_type: resolvedMime,
        data: dataBase64,
      };
    }

    const interaction = await ai.interactions.create({
      model: MODEL,
      input: [
        docBlock as unknown as { type: 'document'; mime_type: string; data: string },
        { type: 'text', text: modePrompt },
      ],
      system_instruction:
        'You are a precise document analyst. Rely strictly on the uploaded file contents. Never fabricate facts missing from the file.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string', description: 'Clear executive summary of the document.' },
            keyPoints: {
              type: 'array',
              items: { type: 'string' },
              description: 'Concise bullet points grounded in the file.',
            },
            structuredData: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string' },
                  value: { type: 'string' },
                },
                required: ['label', 'value'],
              },
              description: 'Key extracted fields, metrics, dates, or table highlights.',
            },
            answer: {
              type: 'string',
              description: 'Direct answer to the user question when asked; empty string otherwise.',
            },
          },
          required: ['summary', 'keyPoints', 'structuredData'],
        },
      },
      store: false,
    });

    const rawText = (interaction.output_text ?? '').trim();
    const parsed = JSON.parse(rawText || '{}') as {
      summary?: string;
      keyPoints?: unknown[];
      structuredData?: unknown[];
      answer?: string;
    };

    const keyPoints = Array.isArray(parsed.keyPoints)
      ? parsed.keyPoints.map((p) => String(p).trim()).filter(Boolean).slice(0, 20)
      : [];
    const structuredData: DocStructuredEntry[] = Array.isArray(parsed.structuredData)
      ? parsed.structuredData
          .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object')
          .map((row) => ({
            label: String(row.label ?? '').trim().slice(0, 120),
            value: String(row.value ?? '').trim().slice(0, 600),
          }))
          .filter((row) => row.label && row.value)
          .slice(0, 40)
      : [];

    res.json({
      fileName,
      mimeType: resolvedMime,
      mode,
      model: MODEL,
      summary: String(parsed.summary ?? '').trim() || 'Document analyzed.',
      keyPoints,
      structuredData,
      answer: typeof parsed.answer === 'string' && parsed.answer.trim() ? parsed.answer.trim() : undefined,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Document analysis failed.';
    console.error('[/api/docs/analyze]', message);
    let status = 502;
    if (/INVALID_ARGUMENT|unsupported|mime/i.test(message)) status = 400;
    else if (/RESOURCE_EXHAUSTED|429/i.test(message)) status = 429;
    res.status(status).json({ error: message });
  } finally {
    if (tempFilePath) {
      try {
        fs.unlinkSync(tempFilePath);
      } catch {
        // ignore temp cleanup errors
      }
    }
    if (uploadedFileName) {
      ai.files.delete({ name: uploadedFileName }).catch(() => {});
    }
  }
});

// ---------------------------------------------------------------------------
// Autonomous Browser Operator Step Planner (gemini-helium)
// ---------------------------------------------------------------------------

app.post('/api/desktop/browser-step', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }
  const body = (req.body ?? {}) as {
    goal?: string;
    pageState?: {
      url?: string;
      title?: string;
      textSnippet?: string;
      elements?: Array<{ tag?: string; selector?: string; text?: string; type?: string }>;
    };
    history?: string[];
  };
  const goal = typeof body.goal === 'string' ? body.goal.trim().slice(0, 800) : '';
  if (!goal) {
    res.status(400).json({ error: 'Task goal is required.' });
    return;
  }
  const pageState = body.pageState ?? {};
  const history = Array.isArray(body.history) ? body.history.slice(-10) : [];

  try {
    const prompt = JSON.stringify({
      goal,
      currentUrl: String(pageState.url ?? ''),
      pageTitle: String(pageState.title ?? ''),
      visibleText: String(pageState.textSnippet ?? '').slice(0, 1800),
      interactiveElements: Array.isArray(pageState.elements) ? pageState.elements.slice(0, 35) : [],
      previousSteps: history,
    });

    const interaction = await ai.interactions.create({
      model: MODEL,
      input: prompt,
      system_instruction:
        'You are a careful autonomous browser operator controlling a visible Chromium browser on the user\'s Windows 11 laptop. Choose the single best next action to accomplish `goal`. Use only selectors from `interactiveElements` when clicking or filling. Set `safety` to "needs_confirmation" for ANY action that sends messages, submits forms, signs in, posts content, deletes data, or makes purchases. Set `action` to "done" once the goal is achieved, summarizing the answer clearly in `summary`.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            thought: { type: 'string' },
            action: {
              type: 'string',
              enum: ['goto', 'click', 'fill', 'press', 'scroll', 'back', 'done', 'ask_user'],
            },
            url: { type: 'string' },
            selector: { type: 'string' },
            value: { type: 'string' },
            safety: { type: 'string', enum: ['safe', 'needs_confirmation'] },
            summary: { type: 'string' },
          },
          required: ['thought', 'action', 'safety', 'summary'],
        },
      },
      store: false,
    });

    const rawText = (interaction.output_text ?? '').trim();
    const parsed = JSON.parse(rawText || '{}') as Record<string, unknown>;
    const rawAction = String(parsed.action ?? 'ask_user');
    const validActions = new Set(['goto', 'click', 'fill', 'press', 'scroll', 'back', 'done', 'ask_user']);
    const action = validActions.has(rawAction) ? rawAction : 'ask_user';
    const rawUrl = typeof parsed.url === 'string' ? parsed.url.trim() : '';
    const safeUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : undefined;
    const summary = String(parsed.summary ?? '');
    const risky =
      parsed.safety === 'needs_confirmation' ||
      /\b(send|submit|post|publish|buy|purchase|checkout|pay|delete|confirm|sign\s*in|log\s*in)\b/i.test(
        `${summary} ${String(parsed.selector ?? '')}`
      );

    res.json({
      thought: String(parsed.thought ?? '').slice(0, 300),
      action,
      url: safeUrl,
      selector: typeof parsed.selector === 'string' ? parsed.selector.slice(0, 200) : undefined,
      value: typeof parsed.value === 'string' ? parsed.value.slice(0, 400) : undefined,
      safety: risky ? 'needs_confirmation' : 'safe',
      summary: summary.slice(0, 600),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Browser step planning failed.';
    console.error('[/api/desktop/browser-step]', message);
    res.status(502).json({ error: message });
  }
});

// ---------------------------------------------------------------------------
// Diagnostic Latency Ping
// ---------------------------------------------------------------------------

app.get('/api/ping', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ok: true, ts: Date.now() });
});

// ---------------------------------------------------------------------------
// Inline YouTube Video Search (for tea-in-hand in-HUD playback)
// ---------------------------------------------------------------------------

app.get('/api/video/search', async (req: Request, res: Response) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!query) {
    res.status(400).json({ error: 'Search query parameter "q" is required.' });
    return;
  }
  if (query.length > 160) {
    res.status(400).json({ error: 'Search query is too long.' });
    return;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    const ytRes = await fetch(searchUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    clearTimeout(timer);

    if (!ytRes.ok) {
      res.status(502).json({ error: `YouTube search returned HTTP ${ytRes.status}.` });
      return;
    }

    const html = await ytRes.text();
    const results = parseYouTubeSearchHtml(html, 8);
    if (results.length === 0) {
      res.status(404).json({ error: `No playable videos found for "${query}".`, results: [] });
      return;
    }

    res.json({ query, results });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to search videos right now.';
    console.error('[/api/video/search]', message);
    res.status(502).json({ error: 'Could not reach YouTube right now. Please try again.' });
  }
});

// ---------------------------------------------------------------------------
// Full Project Source Export as Downloadable ZIP (no secrets or build artifacts)
// ---------------------------------------------------------------------------

app.get('/api/export/zip', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="jarvis-windows11-dev.zip"');

  const archive = new ZipArchive({ zlib: { level: 6 } });
  archive.on('error', (err: Error) => {
    console.error('[/api/export/zip]', err.message);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Could not generate ZIP archive.' });
    } else {
      res.end();
    }
  });

  archive.pipe(res);

  const rootDir = process.cwd();
  const excludedDirs = new Set([
    'node_modules',
    '.git',
    'dist',
    '.playwright-cli',
    '.aistudio',
    '.gmp_cache',
    '.venv',
    '__pycache__',
  ]);
  const excludedFiles = new Set(['.env', '.env.local', '.env.production', '.env.development']);

  const appendDir = (dir: string, relBase: string) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (excludedDirs.has(entry.name)) continue;
        appendDir(path.join(dir, entry.name), relBase ? `${relBase}/${entry.name}` : entry.name);
      } else if (entry.isFile()) {
        if (excludedFiles.has(entry.name)) continue;
        if (entry.name.endsWith('.log') || entry.name.endsWith('.db')) continue;
        const fullPath = path.join(dir, entry.name);
        const zipPath = relBase ? `${relBase}/${entry.name}` : entry.name;
        archive.file(fullPath, { name: `jarvis-ai-assistant/${zipPath}` });
      }
    }
  };

  try {
    appendDir(rootDir, '');
    archive.finalize().catch((err: unknown) => {
      console.error('[/api/export/zip finalize]', err);
    });
  } catch (err) {
    console.error('[/api/export/zip walk]', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to pack project files.' });
    }
  }
});

// ---------------------------------------------------------------------------
// Real-Time Live Voice (/live) & Live Transcription (/live-transcribe) Bridges
// ---------------------------------------------------------------------------

function attachLiveWebSockets(server: http.Server) {
  const voiceWss = new WebSocketServer({ noServer: true });
  const transcribeWss = new WebSocketServer({ noServer: true });

  voiceWss.on('connection', async (clientWs: WebSocket) => {
    if (!process.env.GEMINI_API_KEY) {
      clientWs.send(JSON.stringify({ error: 'GEMINI_API_KEY is not configured.' }));
      clientWs.close();
      return;
    }

    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let closed = false;

    try {
      session = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Charon' } },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction:
            'You are J.A.R.V.I.S., Tony Stark’s calm, sharp British AI assistant. Keep spoken replies natural, crisp, and helpful.',
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            if (closed || clientWs.readyState !== 1) return;
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(JSON.stringify({ inputTranscript: content.inputTranscription.text }));
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(JSON.stringify({ outputTranscript: content.outputTranscription.text }));
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
              }
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ interrupted: true }));
            }
          },
          onerror: (err: unknown) => {
            if (!closed && clientWs.readyState === 1) {
              clientWs.send(JSON.stringify({ error: err instanceof Error ? err.message : 'Live session error' }));
            }
          },
        },
      });
      clientWs.send(JSON.stringify({ ready: true }));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to start live voice session.';
      console.error('[/live connect]', msg);
      if (clientWs.readyState === 1) {
        clientWs.send(JSON.stringify({ error: msg }));
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (raw) => {
      if (closed || !session) return;
      try {
        const msg = JSON.parse(raw.toString()) as { audio?: string; text?: string };
        if (msg.audio) {
          session.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.text) {
          session.sendRealtimeInput({ text: msg.text });
        }
      } catch {
        // Ignore malformed frames
      }
    });

    clientWs.on('close', () => {
      closed = true;
      try {
        session?.close();
      } catch {
        // Ignore close errors
      }
    });
  });

  transcribeWss.on('connection', async (clientWs: WebSocket) => {
    if (!process.env.GEMINI_API_KEY) {
      clientWs.send(JSON.stringify({ error: 'GEMINI_API_KEY is not configured.' }));
      clientWs.close();
      return;
    }

    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let closed = false;

    try {
      session = await liveAi.live.connect({
        model: 'gemini-3.5-transcribe-live',
        config: {
          responseModalities: [Modality.TEXT],
          inputAudioTranscription: {
            languageCodes: [],
          },
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            if (closed || clientWs.readyState !== 1) return;
            const content = message.serverContent;
            if (content?.interimInputTranscription?.text) {
              clientWs.send(JSON.stringify({ interimTranscript: content.interimInputTranscription.text }));
            }
            if (content?.inputTranscription?.text) {
              clientWs.send(JSON.stringify({ transcript: content.inputTranscription.text }));
            }
          },
          onerror: (err: unknown) => {
            if (!closed && clientWs.readyState === 1) {
              clientWs.send(JSON.stringify({ error: err instanceof Error ? err.message : 'Transcription error' }));
            }
          },
        },
      });
      clientWs.send(JSON.stringify({ ready: true }));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to start live transcription session.';
      console.error('[/live-transcribe connect]', msg);
      if (clientWs.readyState === 1) {
        clientWs.send(JSON.stringify({ error: msg }));
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (raw) => {
      if (closed || !session) return;
      try {
        const msg = JSON.parse(raw.toString()) as { audio?: string };
        if (msg.audio) {
          session.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      } catch {
        // Ignore malformed frames
      }
    });

    clientWs.on('close', () => {
      closed = true;
      try {
        session?.close();
      } catch {
        // Ignore close errors
      }
    });
  });

  server.on('upgrade', (request, socket, head) => {
    const pathname = (request.url ?? '').split('?')[0];
    if (pathname === '/live') {
      voiceWss.handleUpgrade(request, socket, head, (ws) => {
        voiceWss.emit('connection', ws, request);
      });
    } else if (pathname === '/live-transcribe') {
      transcribeWss.handleUpgrade(request, socket, head, (ws) => {
        transcribeWss.emit('connection', ws, request);
      });
    }
  });
}

async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProduction) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  attachLiveWebSockets(server);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`JARVIS HUD server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
