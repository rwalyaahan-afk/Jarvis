import type { ChatTurnMessage, PersonaMode, ResponseStyle } from './types';

export type FontScale = 'normal' | 'large' | 'xlarge';

export interface AccessibilityPrefs {
  fontScale: FontScale;
  highContrast: boolean;
  reducedMotion: boolean;
  autoSpeak: boolean;
}

export const DEFAULT_ACCESSIBILITY_PREFS: AccessibilityPrefs = {
  fontScale: 'normal',
  highContrast: false,
  reducedMotion: false,
  autoSpeak: true,
};

export interface ChatThread {
  id: string;
  title: string;
  messages: ChatTurnMessage[];
  pinned: boolean;
  persona: PersonaMode;
  responseStyle: ResponseStyle;
  createdAt: string;
  updatedAt: string;
}

export interface PromptTemplate {
  id: string;
  label: string;
  prompt: string;
  style: ResponseStyle;
  category: 'Writing' | 'Coding' | 'Study' | 'Daily';
}

export const WELCOME_MESSAGE_TEXT =
  'All systems are online. Use me like your daily AI — ask anything, paste code, drop images or text files, toggle live Web search, switch styles (Concise / Balanced / Detailed / ELI5 / Code), or open **Chat** for full-screen focus with saved history.';

export const RESPONSE_STYLE_META: Record<
  ResponseStyle,
  { label: string; short: string; description: string }
> = {
  concise: {
    label: 'Concise',
    short: 'Fast',
    description: '1–3 direct sentences ideal for voice & quick actions.',
  },
  balanced: {
    label: 'Balanced',
    short: 'Auto',
    description: 'Brief for commands, structured Markdown for explanations.',
  },
  detailed: {
    label: 'Detailed',
    short: 'Deep',
    description: 'Thorough breakdown with headings, bullets, and tables.',
  },
  eli5: {
    label: 'ELI5',
    short: 'Simple',
    description: 'Plain language with everyday analogies.',
  },
  code: {
    label: 'Code First',
    short: 'Code',
    description: 'Runnable fenced code blocks first, brief notes after.',
  },
};

export const PROMPT_TEMPLATES: PromptTemplate[] = [
  {
    id: 'tpl_summarize',
    label: 'Summarize',
    prompt: 'Summarize this into clear bullet points with key takeaways and action items:\n\n',
    style: 'balanced',
    category: 'Daily',
  },
  {
    id: 'tpl_write_code',
    label: 'Write Code',
    prompt: 'Write clean, well-typed code with brief usage notes for: ',
    style: 'code',
    category: 'Coding',
  },
  {
    id: 'tpl_debug',
    label: 'Debug Error',
    prompt: 'Find the root cause of this bug, explain it briefly, and give the fixed code:\n\n',
    style: 'code',
    category: 'Coding',
  },
  {
    id: 'tpl_eli5',
    label: 'Explain Simply',
    prompt: 'Explain this topic like I am completely new to it, using one simple analogy: ',
    style: 'eli5',
    category: 'Study',
  },
  {
    id: 'tpl_email',
    label: 'Draft Email',
    prompt: 'Draft a clear, natural, professional email about: ',
    style: 'balanced',
    category: 'Writing',
  },
  {
    id: 'tpl_quiz',
    label: 'Quiz Me',
    prompt: 'Create a 5-question interactive quiz (with answers hidden at the bottom) on: ',
    style: 'detailed',
    category: 'Study',
  },
];

export const TEXT_FILE_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'json',
  'csv',
  'tsv',
  'js',
  'jsx',
  'ts',
  'tsx',
  'py',
  'html',
  'css',
  'scss',
  'sql',
  'xml',
  'yaml',
  'yml',
  'sh',
  'log',
]);

export function isSupportedTextFile(filename: string): boolean {
  const parts = filename.toLowerCase().split('.');
  if (parts.length < 2) return false;
  return TEXT_FILE_EXTENSIONS.has(parts[parts.length - 1]);
}

export function createWelcomeMessage(): ChatTurnMessage {
  return {
    id: `welcome_${Date.now()}`,
    role: 'assistant',
    text: WELCOME_MESSAGE_TEXT,
    timestamp: new Date().toISOString(),
  };
}

export function createThread(
  persona: PersonaMode = 'jarvis',
  responseStyle: ResponseStyle = 'balanced',
  title = 'New Chat'
): ChatThread {
  const now = new Date().toISOString();
  return {
    id: `thr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title,
    messages: [createWelcomeMessage()],
    pinned: false,
    persona,
    responseStyle,
    createdAt: now,
    updatedAt: now,
  };
}

export function deriveThreadTitle(text: string): string {
  const cleaned = text
    .replace(/\s+/g, ' ')
    .replace(/[#*`>]/g, '')
    .trim();
  if (!cleaned) return 'New Chat';
  if (cleaned.length <= 44) return cleaned;
  return `${cleaned.slice(0, 41).trimEnd()}...`;
}

export function upsertThread(threads: ChatThread[], updated: ChatThread, maxThreads = 50): ChatThread[] {
  const without = threads.filter((t) => t.id !== updated.id);
  const next = [updated, ...without];
  next.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });
  return next.slice(0, maxThreads);
}

export function renameThread(threads: ChatThread[], id: string, title: string): ChatThread[] {
  const clean = title.trim().slice(0, 64);
  if (!clean) return threads;
  return threads.map((t) =>
    t.id === id ? { ...t, title: clean, updatedAt: new Date().toISOString() } : t
  );
}

export function togglePinThread(threads: ChatThread[], id: string): ChatThread[] {
  const next = threads.map((t) => (t.id === id ? { ...t, pinned: !t.pinned } : t));
  next.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });
  return next;
}

export function deleteThread(threads: ChatThread[], id: string): ChatThread[] {
  return threads.filter((t) => t.id !== id);
}

export function filterThreads(threads: ChatThread[], query: string): ChatThread[] {
  const q = query.trim().toLowerCase();
  if (!q) return threads;
  return threads.filter(
    (t) =>
      t.title.toLowerCase().includes(q) ||
      t.messages.some((m) => m.text.toLowerCase().includes(q))
  );
}

export function formatThreadAsMarkdown(thread: ChatThread): string {
  const lines: string[] = [
    `# ${thread.title}`,
    '',
    `- **Updated:** ${new Date(thread.updatedAt).toLocaleString()}`,
    `- **Persona:** ${thread.persona}`,
    `- **Style:** ${thread.responseStyle}`,
    '',
    '---',
    '',
  ];
  for (const msg of thread.messages) {
    const label = msg.role === 'user' ? 'You' : msg.role === 'error' ? 'Alert' : 'JARVIS';
    lines.push(`### ${label} (${new Date(msg.timestamp).toLocaleTimeString()})`);
    lines.push('');
    lines.push(msg.text);
    lines.push('');
  }
  return lines.join('\n');
}

export function sanitizeThreads(raw: unknown): ChatThread[] {
  if (!Array.isArray(raw)) return [];
  const valid: ChatThread[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const t = item as Partial<ChatThread>;
    if (typeof t.id !== 'string' || !Array.isArray(t.messages)) continue;
    const messages = t.messages.filter(
      (m): m is ChatTurnMessage =>
        Boolean(m) &&
        typeof m.id === 'string' &&
        typeof m.text === 'string' &&
        (m.role === 'user' || m.role === 'assistant' || m.role === 'error')
    );
    valid.push({
      id: t.id,
      title: typeof t.title === 'string' && t.title.trim() ? t.title.trim() : 'Saved Chat',
      messages: messages.length > 0 ? messages.slice(-120) : [createWelcomeMessage()],
      pinned: Boolean(t.pinned),
      persona:
        t.persona === 'study_buddy' || t.persona === 'roast' || t.persona === 'ultron'
          ? t.persona
          : 'jarvis',
      responseStyle:
        t.responseStyle === 'concise' ||
        t.responseStyle === 'detailed' ||
        t.responseStyle === 'eli5' ||
        t.responseStyle === 'code'
          ? t.responseStyle
          : 'balanced',
      createdAt: typeof t.createdAt === 'string' ? t.createdAt : new Date().toISOString(),
      updatedAt: typeof t.updatedAt === 'string' ? t.updatedAt : new Date().toISOString(),
    });
  }
  return valid.slice(0, 50);
}

export function sanitizeAccessibilityPrefs(raw: unknown): AccessibilityPrefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_ACCESSIBILITY_PREFS };
  const p = raw as Partial<AccessibilityPrefs>;
  return {
    fontScale: p.fontScale === 'large' || p.fontScale === 'xlarge' ? p.fontScale : 'normal',
    highContrast: Boolean(p.highContrast),
    reducedMotion: Boolean(p.reducedMotion),
    autoSpeak: typeof p.autoSpeak === 'boolean' ? p.autoSpeak : true,
  };
}
