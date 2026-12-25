import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Globe,
  MessageSquarePlus,
  Mic,
  MicOff,
  PanelLeft,
  Paperclip,
  Pencil,
  Pin,
  RotateCcw,
  Search,
  Send,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { PERSONA_LABELS, sanitizeExternalUrl } from '../../shared/jarvisCore';
import {
  PROMPT_TEMPLATES,
  RESPONSE_STYLE_META,
  filterThreads,
  formatThreadAsMarkdown,
  isSupportedTextFile,
  type ChatThread,
} from '../../shared/threads';
import type {
  AttachedFileMeta,
  ChatTurnMessage,
  JarvisClientAction,
  PersonaMode,
  ResponseStyle,
  VisionAttachment,
} from '../../shared/types';
import {
  CHAT_MODELS,
  type ChatModelId,
} from '../../shared/studio';
import { MarkdownMessage } from './MarkdownMessage';

interface PendingTextFile {
  name: string;
  content: string;
  sizeBytes: number;
}

interface DailyChatViewProps {
  threads: ChatThread[];
  activeThreadId: string;
  messages: ChatTurnMessage[];
  busy: boolean;
  persona: PersonaMode;
  responseStyle: ResponseStyle;
  webSearchEnabled: boolean;
  isListening: boolean;
  liveTranscript: string;
  recognitionSupported: boolean;
  ttsSupported: boolean;
  isSpeaking: boolean;
  autoSpeak: boolean;
  onSelectThread: (id: string) => void;
  onNewThread: () => void;
  onRenameThread: (id: string, title: string) => void;
  onTogglePinThread: (id: string) => void;
  onDeleteThread: (id: string) => void;
  onPersonaChange: (persona: PersonaMode) => void;
  onResponseStyleChange: (style: ResponseStyle) => void;
  chatModel: ChatModelId;
  onChatModelChange: (model: ChatModelId) => void;
  onToggleWebSearch: () => void;
  onToggleAutoSpeak: () => void;
  onSendMessage: (
    text: string,
    mode?: 'text' | 'voice',
    image?: { attachment: VisionAttachment; previewUrl: string },
    extraFiles?: AttachedFileMeta[]
  ) => void;
  onRegenerateLast: () => void;
  onEditResend: (messageId: string, text: string) => void;
  onSpeakMessage: (text: string) => void;
  onStopSpeaking: () => void;
  onStartPushToTalk: () => void;
  onStopListening: () => void;
  onError: (msg: string) => void;
}

function renderActionBadges(actions: JarvisClientAction[]) {
  const launch = actions.find((a) => a.type === 'OPEN_APPS');
  if (!launch || launch.type !== 'OPEN_APPS') return null;
  return (
    <div className="mt-2.5 flex flex-wrap gap-1.5">
      {launch.results.map((r, i) => {
        if (!r.matched || !r.app) return null;
        const safeUrl = sanitizeExternalUrl(r.app.url);
        if (!safeUrl) return null;
        return (
          <a
            key={`${r.app.id}-${i}`}
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded border border-white/25 bg-white/10 px-2 py-0.5 text-xs hud-accent-text hover:bg-white/15"
          >
            <ExternalLink className="h-3 w-3" />
            Open {r.app.name}
          </a>
        );
      })}
    </div>
  );
}

const STYLE_ORDER: ResponseStyle[] = ['concise', 'balanced', 'detailed', 'eli5', 'code'];

export function DailyChatView({
  threads,
  activeThreadId,
  messages,
  busy,
  persona,
  responseStyle,
  webSearchEnabled,
  isListening,
  liveTranscript,
  recognitionSupported,
  ttsSupported,
  isSpeaking,
  autoSpeak,
  onSelectThread,
  onNewThread,
  onRenameThread,
  onTogglePinThread,
  onDeleteThread,
  onPersonaChange,
  onResponseStyleChange,
  chatModel,
  onChatModelChange,
  onToggleWebSearch,
  onToggleAutoSpeak,
  onSendMessage,
  onRegenerateLast,
  onEditResend,
  onSpeakMessage,
  onStopSpeaking,
  onStartPushToTalk,
  onStopListening,
  onError,
}: DailyChatViewProps) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [editingThreadId, setEditingThreadId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingMsgText, setEditingMsgText] = useState('');
  const [dragActive, setDragActive] = useState(false);

  const [pendingVision, setPendingVision] = useState<{
    attachment: VisionAttachment;
    previewUrl: string;
    name: string;
    sizeBytes: number;
  } | null>(null);
  const [pendingFiles, setPendingFiles] = useState<PendingTextFile[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? threads[0];
  const visibleThreads = filterThreads(threads, searchQuery);
  const isFreshThread = messages.length <= 1;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || messages.length <= 1) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length, busy]);

  // Auto-grow textarea cleanly
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [draft]);

  const ingestFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    for (const file of files) {
      if (file.type.startsWith('image/')) {
        if (file.size > 4_000_000) {
          onError(`${file.name} exceeds the 4 MB image limit.`);
          continue;
        }
        const mime =
          file.type === 'image/png'
            ? 'image/png'
            : file.type === 'image/webp'
              ? 'image/webp'
              : 'image/jpeg';
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read image.'));
          reader.readAsDataURL(file);
        }).catch(() => '');
        if (dataUrl) {
          const base64 = dataUrl.split(',')[1] || '';
          setPendingVision({
            attachment: { mimeType: mime, dataBase64: base64, source: 'upload' },
            previewUrl: dataUrl,
            name: file.name,
            sizeBytes: file.size,
          });
        }
      } else if (isSupportedTextFile(file.name) || file.type.startsWith('text/')) {
        if (file.size > 200_000) {
          onError(`${file.name} is too large (max 200 KB text/code file).`);
          continue;
        }
        const text = await file.text().catch(() => '');
        if (text) {
          setPendingFiles((prev) => [
            ...prev.filter((f) => f.name !== file.name).slice(-2),
            { name: file.name, content: text.slice(0, 8000), sizeBytes: file.size },
          ]);
        }
      } else {
        onError(`Unsupported file type: ${file.name}. Attach images, code, Markdown, CSV, or TXT.`);
      }
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files?.length) {
      ingestFiles(e.dataTransfer.files).catch(() => {});
    }
  };

  const submitDraft = () => {
    if (busy) return;
    const baseText = draft.trim();
    if (!baseText && !pendingVision && pendingFiles.length === 0) return;

    const fileSections = pendingFiles.map(
      (f) => `\n\n--- Attached file: ${f.name} ---\n\`\`\`\n${f.content}\n\`\`\``
    );
    const combinedPrompt = (
      baseText || (pendingVision ? 'Analyze this attached image clearly.' : 'Review these attached files.')
    ) + fileSections.join('');

    const attachedMeta: AttachedFileMeta[] = [
      ...(pendingVision ? [{ name: pendingVision.name, kind: 'image' as const, sizeBytes: pendingVision.sizeBytes }] : []),
      ...pendingFiles.map((f) => ({ name: f.name, kind: 'text' as const, sizeBytes: f.sizeBytes })),
    ];

    onSendMessage(
      combinedPrompt.slice(0, 15800),
      'text',
      pendingVision ? { attachment: pendingVision.attachment, previewUrl: pendingVision.previewUrl } : undefined,
      attachedMeta.length > 0 ? attachedMeta : undefined
    );
    setDraft('');
    setPendingVision(null);
    setPendingFiles([]);
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitDraft();
  };

  const handleExportMarkdown = () => {
    if (!activeThread) return;
    const md = formatThreadAsMarkdown(activeThread);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeThread.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 36) || 'jarvis-chat'}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const lastUserIndex = (() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') return i;
    }
    return -1;
  })();

  return (
    <div
      className="relative flex min-h-[calc(100vh-110px)] gap-3"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragActive(false);
      }}
      onDrop={handleDrop}
    >
      {dragActive && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-md border-2 border-dashed border-[#00f0ff] bg-[#04070d]/80 backdrop-blur-sm">
          <div className="rounded-md border border-[#00f0ff]/40 bg-slate-950/90 px-6 py-4 text-center">
            <Paperclip className="mx-auto mb-2 h-6 w-6 text-[#00f0ff]" />
            <p className="font-display text-sm font-semibold text-white">Drop image, code, or text file</p>
            <p className="text-xs text-slate-400">PNG/JPG/WEBP up to 4 MB · Code/MD/TXT/CSV up to 200 KB</p>
          </div>
        </div>
      )}

      {/* Collapsible Thread History Sidebar */}
      {sidebarOpen && (
        <aside
          aria-label="Saved conversations"
          className="hud-panel hidden w-64 shrink-0 flex-col rounded-md md:flex lg:w-72"
        >
          <div className="flex items-center gap-2 border-b border-white/10 p-3">
            <button
              type="button"
              onClick={onNewThread}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold hud-accent-btn transition-opacity hover:opacity-90"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              New Chat
            </button>
          </div>

          <div className="border-b border-white/10 p-2.5">
            <label htmlFor="thread-search-input" className="sr-only">
              Search saved chats
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                id="thread-search-input"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search chats..."
                className="w-full rounded border border-white/15 bg-slate-950/75 py-1.5 pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-white/40 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            {visibleThreads.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-slate-500">No matching chats.</p>
            ) : (
              visibleThreads.map((t) => {
                const isActive = t.id === activeThreadId;
                const isEditing = editingThreadId === t.id;
                return (
                  <div
                    key={t.id}
                    className={`group rounded-md border transition-colors ${
                      isActive
                        ? 'border-white/30 bg-white/12'
                        : 'border-transparent hover:border-white/15 hover:bg-white/5'
                    }`}
                  >
                    {isEditing ? (
                      <form
                        className="flex items-center gap-1 p-1.5"
                        onSubmit={(e) => {
                          e.preventDefault();
                          onRenameThread(t.id, editingTitle);
                          setEditingThreadId(null);
                        }}
                      >
                        <input
                          type="text"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          autoFocus
                          aria-label="Rename conversation title"
                          className="min-w-0 flex-1 rounded border border-white/30 bg-slate-950 px-1.5 py-0.5 text-xs text-white focus:outline-none"
                        />
                        <button
                          type="submit"
                          aria-label="Save title"
                          className="rounded p-1 text-emerald-300 hover:bg-white/10"
                        >
                          <Check className="h-3 w-3" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-1 px-2 py-2">
                        <button
                          type="button"
                          onClick={() => onSelectThread(t.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            {t.pinned && <Pin className="h-3 w-3 shrink-0 hud-accent-text" />}
                            <span
                              className={`truncate text-xs font-medium ${
                                isActive ? 'text-white' : 'text-slate-200'
                              }`}
                            >
                              {t.title}
                            </span>
                          </div>
                          <span className="mt-0.5 block font-mono text-[10px] text-slate-500">
                            {Math.max(0, t.messages.filter((m) => m.role === 'user').length)} msgs ·{' '}
                            {new Date(t.updatedAt).toLocaleDateString([], {
                              month: 'short',
                              day: 'numeric',
                            })}
                          </span>
                        </button>
                        <div className="flex shrink-0 items-center gap-0.5 opacity-60 group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={() => onTogglePinThread(t.id)}
                            aria-label={t.pinned ? 'Unpin chat' : 'Pin chat'}
                            className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                          >
                            <Pin className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingThreadId(t.id);
                              setEditingTitle(t.title);
                            }}
                            aria-label="Rename chat"
                            className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteThread(t.id)}
                            aria-label="Delete chat"
                            className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-200"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="border-t border-white/10 px-3 py-2 font-mono text-[10px] text-slate-500">
            {threads.length} saved locally on device
          </div>
        </aside>
      )}

      {/* Main Full-Height Daily Chat Panel */}
      <section className="hud-panel flex min-w-0 flex-1 flex-col rounded-md">
        {/* Top Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setSidebarOpen((p) => !p)}
              aria-label={sidebarOpen ? 'Hide chat history' : 'Show chat history'}
              className="hidden rounded border border-white/15 bg-slate-950/70 p-1.5 text-slate-300 hover:bg-white/10 md:inline-flex"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onNewThread}
              aria-label="Start new chat"
              className="inline-flex items-center gap-1 rounded border border-white/15 bg-slate-950/70 px-2 py-1 text-xs text-slate-200 hover:bg-white/10 md:hidden"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              New
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-display text-sm font-semibold tracking-wide text-white">
                {activeThread?.title || 'Focus Chat'}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Free-Tier Model Picker */}
            <div className="flex items-center rounded border border-white/15 bg-slate-950/75 p-0.5">
              {CHAT_MODELS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={chatModel === m.id}
                  title={m.tagline}
                  onClick={() => onChatModelChange(m.id)}
                  className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    chatModel === m.id
                      ? 'bg-[#ffb020] text-[#060a0f] font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Response Style Picker */}
            <div className="flex items-center rounded border border-white/15 bg-slate-950/75 p-0.5">
              {STYLE_ORDER.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={responseStyle === s}
                  title={RESPONSE_STYLE_META[s].description}
                  onClick={() => onResponseStyleChange(s)}
                  className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    responseStyle === s
                      ? 'hud-accent-btn font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {RESPONSE_STYLE_META[s].label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportMarkdown}
              aria-label="Export conversation as Markdown"
              title="Export .md"
              className="inline-flex items-center gap-1 rounded border border-white/15 bg-slate-950/75 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Export</span>
            </button>
          </div>
        </div>

        {/* Persona + Voice Quick Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/35 px-4 py-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {(['jarvis', 'study_buddy', 'roast', 'ultron'] as PersonaMode[]).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={persona === p}
                onClick={() => onPersonaChange(p)}
                className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  persona === p
                    ? 'border border-white/25 bg-white/15 hud-accent-text'
                    : 'text-slate-400 hover:bg-white/10 hover:text-white'
                }`}
              >
                {PERSONA_LABELS[p]}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {ttsSupported && (
              <button
                type="button"
                aria-pressed={autoSpeak}
                onClick={onToggleAutoSpeak}
                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                  autoSpeak
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                    : 'border-white/15 bg-slate-950/60 text-slate-400 hover:text-white'
                }`}
              >
                <Volume2 className="h-3 w-3" />
                Auto-Read {autoSpeak ? 'ON' : 'OFF'}
              </button>
            )}
            {isSpeaking && (
              <button
                type="button"
                onClick={onStopSpeaking}
                className="inline-flex items-center gap-1 rounded border border-rose-400/50 bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] text-rose-100"
              >
                <Square className="h-2.5 w-2.5 fill-current" />
                Stop Voice
              </button>
            )}
          </div>
        </div>

        {/* Message Stream */}
        <div
          ref={scrollRef}
          className="flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-6 max-h-[calc(100vh-300px)] min-h-[340px]"
        >
          {isFreshThread && (
            <div className="mx-auto mb-4 max-w-3xl rounded-md border border-white/10 bg-slate-950/45 p-4">
              <p className="mb-2.5 font-mono text-[10px] uppercase tracking-widest hud-accent-text">
                Daily Quick Starters
              </p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {PROMPT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      onResponseStyleChange(tpl.style);
                      setDraft(tpl.prompt);
                      composerRef.current?.focus();
                    }}
                    className="rounded-md border border-white/15 bg-slate-950/75 p-2.5 text-left transition-colors hover:border-white/35 hover:bg-white/5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">{tpl.label}</span>
                      <span className="font-mono text-[10px] text-slate-400">{tpl.category}</span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">
                      {tpl.prompt.trim()}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mx-auto max-w-3xl space-y-4">
            {messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              const isEditingThis = editingMsgId === msg.id;
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div className="mb-1 flex items-center gap-2 font-mono text-[10px] text-slate-500 tabular-nums">
                    <span>
                      {isUser ? 'You' : msg.role === 'error' ? 'Alert' : PERSONA_LABELS[persona]}
                    </span>
                    {msg.toolsCalled && msg.toolsCalled.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="hud-accent-text opacity-85">
                          {msg.toolsCalled.join(', ')}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>
                      {new Date(msg.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  <div
                    className={`w-full rounded-md border px-4 py-3 text-sm ${
                      isUser
                        ? 'max-w-[85%] border-white/25 bg-white/10 text-white'
                        : msg.role === 'error'
                          ? 'border-amber-400/40 bg-amber-500/10 text-amber-100'
                          : 'border-white/12 bg-slate-950/75 text-slate-100'
                    }`}
                  >
                    {msg.imagePreviewUrl && (
                      <img
                        src={msg.imagePreviewUrl}
                        alt="Attached image"
                        className="mb-2.5 max-h-56 rounded border border-white/15 object-contain"
                      />
                    )}
                    {msg.attachedFiles && msg.attachedFiles.length > 0 && (
                      <div className="mb-2 flex flex-wrap gap-1.5">
                        {msg.attachedFiles.map((f, fIdx) => (
                          <span
                            key={`${f.name}-${fIdx}`}
                            className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-slate-300"
                          >
                            <FileText className="h-3 w-3 hud-accent-text" />
                            {f.name}
                          </span>
                        ))}
                      </div>
                    )}

                    {isEditingThis ? (
                      <div className="space-y-2">
                        <textarea
                          value={editingMsgText}
                          onChange={(e) => setEditingMsgText(e.target.value)}
                          rows={3}
                          aria-label="Edit message text"
                          className="w-full rounded border border-white/30 bg-slate-950 p-2 text-sm text-white focus:outline-none"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="rounded border border-white/15 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/10"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const cleaned = editingMsgText.trim();
                              if (cleaned) onEditResend(msg.id, cleaned);
                              setEditingMsgId(null);
                            }}
                            className="rounded px-3 py-1 text-xs font-semibold hud-accent-btn"
                          >
                            Save & Resend
                          </button>
                        </div>
                      </div>
                    ) : isUser ? (
                      <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                    ) : (
                      <MarkdownMessage text={msg.text} />
                    )}

                    {msg.actions && renderActionBadges(msg.actions)}

                    {msg.sources && msg.sources.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/10 pt-2">
                        {msg.sources.map((src) => {
                          const safeUrl = sanitizeExternalUrl(src.url);
                          if (!safeUrl) return null;
                          return (
                            <a
                              key={safeUrl}
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded border border-[#00f0ff]/30 bg-[#00f0ff]/10 px-2 py-0.5 text-[10px] text-[#00f0ff] hover:bg-[#00f0ff]/20"
                            >
                              <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                              <span className="max-w-[180px] truncate">{src.title || safeUrl}</span>
                            </a>
                          );
                        })}
                      </div>
                    )}

                    {/* Message action bar */}
                    {!isEditingThis && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-white/5 pt-2 opacity-80 hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(msg.text).catch(() => {});
                            setCopiedId(msg.id);
                            window.setTimeout(
                              () => setCopiedId((prev) => (prev === msg.id ? null : prev)),
                              1400
                            );
                          }}
                          className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-0.5 font-mono text-[10px] text-slate-300 hover:bg-white/10"
                        >
                          {copiedId === msg.id ? (
                            <Check className="h-2.5 w-2.5 text-emerald-300" />
                          ) : (
                            <Copy className="h-2.5 w-2.5" />
                          )}
                          {copiedId === msg.id ? 'Copied' : 'Copy'}
                        </button>

                        {msg.role === 'assistant' && ttsSupported && (
                          <button
                            type="button"
                            onClick={() => onSpeakMessage(msg.text)}
                            className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-0.5 font-mono text-[10px] text-slate-300 hover:bg-white/10"
                          >
                            <Volume2 className="h-2.5 w-2.5" />
                            Speak
                          </button>
                        )}

                        {msg.role === 'assistant' && idx === messages.length - 1 && lastUserIndex !== -1 && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={onRegenerateLast}
                            className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-0.5 font-mono text-[10px] text-slate-300 hover:bg-white/10 disabled:opacity-45"
                          >
                            <RotateCcw className="h-2.5 w-2.5" />
                            Regenerate
                          </button>
                        )}

                        {isUser && !busy && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(msg.id);
                              setEditingMsgText(msg.text);
                            }}
                            className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-0.5 font-mono text-[10px] text-slate-300 hover:bg-white/10"
                          >
                            <Pencil className="h-2.5 w-2.5" />
                            Edit
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {busy && (
              <div className="flex items-start">
                <div className="rounded-md border border-white/15 bg-slate-950/75 px-4 py-2.5 font-mono text-xs hud-accent-text">
                  Thinking ({RESPONSE_STYLE_META[responseStyle].label})...
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Pending Attachments Strip */}
        {(pendingVision || pendingFiles.length > 0) && (
          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 bg-slate-950/60 px-4 py-2">
            {pendingVision && (
              <div className="flex items-center gap-2 rounded border border-white/20 bg-white/5 p-1 pr-2">
                <img
                  src={pendingVision.previewUrl}
                  alt="Attached preview"
                  className="h-8 w-8 rounded object-cover"
                />
                <span className="max-w-[140px] truncate font-mono text-[10px] text-slate-200">
                  {pendingVision.name}
                </span>
                <button
                  type="button"
                  onClick={() => setPendingVision(null)}
                  aria-label="Remove image attachment"
                  className="text-slate-400 hover:text-rose-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            {pendingFiles.map((f) => (
              <div
                key={f.name}
                className="flex items-center gap-1.5 rounded border border-white/20 bg-white/5 px-2 py-1"
              >
                <FileText className="h-3.5 w-3.5 hud-accent-text" />
                <span className="max-w-[160px] truncate font-mono text-[10px] text-slate-200">
                  {f.name}
                </span>
                <button
                  type="button"
                  onClick={() => setPendingFiles((prev) => prev.filter((p) => p.name !== f.name))}
                  aria-label={`Remove ${f.name}`}
                  className="text-slate-400 hover:text-rose-200"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleFormSubmit}
          className="border-t border-white/10 px-4 py-3 sm:px-6"
        >
          <div className="mx-auto max-w-3xl">
            {(isListening || liveTranscript) && (
              <div className="mb-2 rounded border border-white/15 bg-white/5 px-3 py-1.5 font-mono text-xs hud-accent-text">
                {liveTranscript ? `Transcript: "${liveTranscript}"` : 'Listening...'}
              </div>
            )}
            <div className="flex items-end gap-2 rounded-md border border-white/20 bg-slate-950/85 p-2 focus-within:border-white/45">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,.txt,.md,.json,.csv,.js,.jsx,.ts,.tsx,.py,.html,.css,.sql,.yml,.yaml"
                className="sr-only"
                onChange={(e) => {
                  if (e.target.files?.length) ingestFiles(e.target.files).catch(() => {});
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Attach image or text file"
                title="Attach image, code, or text file"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-white/15 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <Paperclip className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onToggleWebSearch}
                aria-pressed={webSearchEnabled}
                aria-label={webSearchEnabled ? 'Disable live web search' : 'Enable live web search'}
                title="Live Web Search"
                className={`inline-flex h-9 shrink-0 items-center gap-1 rounded border px-2.5 text-[11px] font-medium transition-colors ${
                  webSearchEnabled
                    ? 'border-[#00f0ff]/60 bg-[#00f0ff]/15 text-[#00f0ff]'
                    : 'border-white/15 text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Web</span>
              </button>

              <textarea
                ref={composerRef}
                id="daily-chat-composer"
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    submitDraft();
                  }
                }}
                placeholder="Ask anything, paste code, or drop a file... (Shift+Enter for new line)"
                className="max-h-[200px] min-h-[36px] min-w-0 flex-1 resize-none bg-transparent py-1.5 text-sm text-white placeholder:text-slate-500 focus:outline-none"
              />

              {recognitionSupported && (
                <button
                  type="button"
                  onClick={isListening ? onStopListening : onStartPushToTalk}
                  aria-label={isListening ? 'Stop voice input' : 'Speak prompt'}
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded border transition-colors ${
                    isListening
                      ? 'border-rose-400/60 bg-rose-500/20 text-rose-100'
                      : 'border-white/15 text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
              )}

              <button
                type="submit"
                disabled={busy || (!draft.trim() && !pendingVision && pendingFiles.length === 0)}
                aria-label="Send message"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded px-3.5 text-xs font-semibold hud-accent-btn transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                Send
              </button>
            </div>
            <p className="mt-1.5 text-center font-mono text-[10px] text-slate-500">
              Drag & drop files · Enter to send · ⌘K commands · Saved automatically in browser
            </p>
          </div>
        </form>
      </section>
    </div>
  );
}
