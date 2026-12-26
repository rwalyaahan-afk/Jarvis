import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Camera,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Maximize2,
  MessageSquarePlus,
  Mic,
  MicOff,
  MonitorUp,
  Radio,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { PERSONA_LABELS, sanitizeExternalUrl } from '../../shared/jarvisCore';
import { RESPONSE_STYLE_META } from '../../shared/threads';
import type {
  ChatTurnMessage,
  JarvisClientAction,
  PersonaMode,
  ResponseStyle,
  VisionAttachment,
} from '../../shared/types';
import { MarkdownMessage } from './MarkdownMessage';

interface ChatConsoleProps {
  messages: ChatTurnMessage[];
  busy: boolean;
  persona: PersonaMode;
  isListening: boolean;
  continuousMode: boolean;
  wakeArmed: boolean;
  liveTranscript: string;
  recognitionSupported: boolean;
  ttsSupported: boolean;
  isSpeaking?: boolean;
  muted: boolean;
  voiceURI: string;
  voices: SpeechSynthesisVoice[];
  responseStyle?: ResponseStyle;
  webSearchEnabled?: boolean;
  onToggleWebSearch?: () => void;
  onResponseStyleChange?: (style: ResponseStyle) => void;
  onNewChat?: () => void;
  onExpandChat?: () => void;
  onRegenerateLast?: () => void;
  onSpeakMessage?: (text: string) => void;
  onStopSpeaking?: () => void;
  onPersonaChange: (persona: PersonaMode) => void;
  onSendMessage: (
    text: string,
    mode?: 'text' | 'voice',
    image?: { attachment: VisionAttachment; previewUrl: string }
  ) => void;
  onStartPushToTalk: () => void;
  onStopListening: () => void;
  onToggleContinuous: () => void;
  onToggleWakeWord: () => void;
  onToggleMute: () => void;
  onVoiceChange: (uri: string) => void;
  onVisionError: (msg: string) => void;
}

const EXAMPLE_COMMANDS = [
  'Play lofi beats',
  'Play relaxing rain',
  'Play space documentary',
  'Set a 5 minute timer',
  "What's the weather?",
  'What time is it?',
];

function renderActionReceipts(actions: JarvisClientAction[]) {
  const launchAction = actions.find((a) => a.type === 'OPEN_APPS');
  if (!launchAction || launchAction.type !== 'OPEN_APPS') return null;

  return (
    <div className="mt-2.5 flex flex-wrap gap-2">
      {launchAction.results.map((result, idx) => {
        if (result.matched && result.app) {
          const safeUrl = sanitizeExternalUrl(result.app.url);
          if (!safeUrl) return null;
          return (
            <a
              key={`${result.app.id}-${idx}`}
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded border border-white/25 bg-white/10 px-2.5 py-1 text-xs font-medium hud-accent-text transition-colors hover:bg-white/15"
            >
              <ExternalLink className="h-3 w-3" />
              Open {result.app.name}
            </a>
          );
        }

        if (result.suggestions.length > 0) {
          return (
            <div key={`sug-${idx}`} className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-amber-200">
                Did you mean for &ldquo;{result.query}&rdquo;:
              </span>
              {result.suggestions.map(({ app }) => {
                const safeUrl = sanitizeExternalUrl(app.url);
                if (!safeUrl) return null;
                return (
                  <a
                    key={app.id}
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-amber-400/35 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-100 hover:bg-amber-500/20"
                  >
                    <ExternalLink className="h-2.5 w-2.5" />
                    {app.name}
                  </a>
                );
              })}
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}

async function captureSingleFrameFromStream(
  stream: MediaStream,
  source: 'webcam' | 'screen'
): Promise<{ attachment: VisionAttachment; previewUrl: string }> {
  try {
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();

    // Allow a brief frame warm-up
    await new Promise((r) => window.setTimeout(r, 180));

    const maxW = 960;
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 480;
    const scale = Math.min(1, maxW / vw);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vw * scale);
    canvas.height = Math.round(vh * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable.');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    const base64 = dataUrl.split(',')[1] || '';
    return {
      attachment: {
        mimeType: 'image/jpeg',
        dataBase64: base64,
        source,
      },
      previewUrl: dataUrl,
    };
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}

export function ChatConsole({
  messages,
  busy,
  persona,
  isListening,
  continuousMode,
  wakeArmed,
  liveTranscript,
  recognitionSupported,
  ttsSupported,
  isSpeaking = false,
  muted,
  voiceURI,
  voices,
  responseStyle = 'balanced',
  webSearchEnabled = false,
  onToggleWebSearch,
  onResponseStyleChange,
  onNewChat,
  onExpandChat,
  onRegenerateLast,
  onSpeakMessage,
  onStopSpeaking,
  onPersonaChange,
  onSendMessage,
  onStartPushToTalk,
  onStopListening,
  onToggleContinuous,
  onToggleWakeWord,
  onToggleMute,
  onVoiceChange,
  onVisionError,
}: ChatConsoleProps) {
  const [draft, setDraft] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pendingVision, setPendingVision] = useState<{
    attachment: VisionAttachment;
    previewUrl: string;
  } | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = listRef.current;
    if (!el || messages.length <= 1) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  const handleWebcamSnap = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      onVisionError('Webcam API is not available in this browser.');
      return;
    }
    setCapturing(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      const shot = await captureSingleFrameFromStream(stream, 'webcam');
      setPendingVision(shot);
    } catch {
      onVisionError('Webcam permission denied or no camera detected.');
    } finally {
      setCapturing(false);
    }
  };

  const handleScreenSnap = async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      onVisionError('Screen capture API is not available in this browser.');
      return;
    }
    setCapturing(true);
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const shot = await captureSingleFrameFromStream(stream, 'screen');
      setPendingVision(shot);
    } catch {
      onVisionError('Screen capture canceled or permission denied.');
    } finally {
      setCapturing(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim() || (pendingVision ? 'What do you see in this image?' : '');
    if (!trimmed || busy) return;
    onSendMessage(trimmed, 'text', pendingVision ?? undefined);
    setDraft('');
    setPendingVision(null);
  };

  return (
    <div className="hud-panel flex flex-col rounded-md">
      {/* Clean Voice Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={isListening && !continuousMode && !wakeArmed ? onStopListening : onStartPushToTalk}
            disabled={!recognitionSupported}
            aria-label={
              isListening && !continuousMode && !wakeArmed ? 'Stop voice input' : 'Speak to JARVIS'
            }
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 ${
              isListening && !continuousMode && !wakeArmed
                ? 'border-rose-400/60 bg-rose-500/20 text-rose-100'
                : 'border-white/20 bg-white/10 hud-accent-text hover:bg-white/15'
            }`}
          >
            {isListening && !continuousMode && !wakeArmed ? (
              <MicOff className="h-3.5 w-3.5" />
            ) : (
              <Mic className="h-3.5 w-3.5" />
            )}
            {isListening && !continuousMode && !wakeArmed ? 'Stop' : 'Speak'}
          </button>

          <button
            type="button"
            onClick={onToggleWakeWord}
            disabled={!recognitionSupported}
            aria-pressed={wakeArmed}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 ${
              wakeArmed
                ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                : 'border-white/15 bg-slate-950/60 text-slate-300 hover:bg-white/10'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Hey JARVIS
          </button>

          <button
            type="button"
            onClick={onToggleContinuous}
            disabled={!recognitionSupported}
            aria-pressed={continuousMode}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 ${
              continuousMode
                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                : 'border-white/15 bg-slate-950/60 text-slate-300 hover:bg-white/10'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            Hands-Free
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {ttsSupported && (
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute voice responses' : 'Mute voice responses'}
              className={`inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs transition-colors ${
                muted
                  ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                  : 'border-white/15 bg-slate-950/70 hud-accent-text hover:bg-white/10'
              }`}
            >
              {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowOptions((prev) => !prev)}
            aria-expanded={showOptions}
            aria-label="Toggle chat options"
            className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs transition-colors ${
              showOptions
                ? 'border-white/30 bg-white/15 text-white'
                : 'border-white/15 bg-slate-950/70 text-slate-300 hover:bg-white/10'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Options</span>
          </button>
        </div>
      </div>

      {/* Collapsible Secondary Controls */}
      {showOptions && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/50 px-4 py-2">
          <div className="flex flex-wrap items-center gap-1">
            {(['jarvis', 'study_buddy', 'roast', 'ultron'] as PersonaMode[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onPersonaChange(p)}
                aria-pressed={persona === p}
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  persona === p
                    ? 'hud-accent-btn font-semibold'
                    : 'text-slate-400 hover:bg-white/10 hover:text-white'
                }`}
              >
                {PERSONA_LABELS[p]}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {ttsSupported && (
              <>
                <label htmlFor="voice-picker" className="sr-only">
                  Select speech synthesis voice
                </label>
                <select
                  id="voice-picker"
                  value={voiceURI}
                  onChange={(e) => onVoiceChange(e.target.value)}
                  className="max-w-[150px] rounded border border-white/15 bg-slate-950/80 px-2 py-1 text-[11px] text-slate-100 focus:outline-none"
                >
                  {voices.length === 0 ? (
                    <option value="">Default Voice</option>
                  ) : (
                    voices.map((v, index) => (
                      <option key={`${v.voiceURI}::${v.lang}::${index}`} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))
                  )}
                </select>
              </>
            )}
            {onResponseStyleChange && (
              <>
                <label htmlFor="hud-response-style" className="sr-only">
                  Response style
                </label>
                <select
                  id="hud-response-style"
                  value={responseStyle}
                  onChange={(e) => onResponseStyleChange(e.target.value as ResponseStyle)}
                  className="rounded border border-white/15 bg-slate-950/80 px-2 py-1 text-[11px] text-slate-200 focus:outline-none"
                >
                  {(['concise', 'balanced', 'detailed', 'eli5', 'code'] as ResponseStyle[]).map((s) => (
                    <option key={s} value={s}>
                      {RESPONSE_STYLE_META[s].label}
                    </option>
                  ))}
                </select>
              </>
            )}
            {onNewChat && (
              <button
                type="button"
                onClick={onNewChat}
                title="Start new conversation"
                aria-label="New conversation"
                className="inline-flex h-7 items-center gap-1 rounded border border-white/15 bg-slate-950/70 px-2 text-[11px] text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                New
              </button>
            )}
            {onExpandChat && (
              <button
                type="button"
                onClick={onExpandChat}
                title="Open full-screen Chat"
                aria-label="Expand to full Chat workspace"
                className="inline-flex h-7 items-center gap-1 rounded border border-white/15 bg-slate-950/70 px-2 text-[11px] font-medium hud-accent-text hover:bg-white/10"
              >
                <Maximize2 className="h-3 w-3" />
                Full
              </button>
            )}
          </div>
        </div>
      )}

      {/* Live Speech Transcript */}
      {(isListening || liveTranscript) && (
        <div className="border-b border-white/10 bg-white/5 px-4 py-2 font-mono text-xs hud-accent-text">
          {liveTranscript
            ? `Transcript: "${liveTranscript}"`
            : wakeArmed
              ? 'Wake word armed — say "Hey JARVIS"...'
              : 'Listening for voice command...'}
        </div>
      )}

      {/* Conversation History */}
      <div
        ref={listRef}
        className="flex-1 space-y-3 overflow-y-auto px-4 py-4 max-h-[300px] min-h-[210px]"
      >
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div className="mb-1 flex items-center gap-2 font-mono text-[10px] text-slate-500 tabular-nums">
              <span>
                {msg.role === 'user'
                  ? 'You'
                  : msg.role === 'error'
                    ? 'Alert'
                    : PERSONA_LABELS[persona]}
              </span>
              {msg.toolsCalled && msg.toolsCalled.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="hud-accent-text opacity-80">{msg.toolsCalled.join(', ')}</span>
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
              className={`max-w-[90%] rounded-md border px-3.5 py-2.5 text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'border-white/25 bg-white/10 text-white'
                  : msg.role === 'error'
                    ? 'border-amber-400/40 bg-amber-500/10 text-amber-100'
                    : 'border-white/10 bg-slate-950/75 text-slate-100'
              }`}
            >
              {msg.imagePreviewUrl && (
                <img
                  src={msg.imagePreviewUrl}
                  alt="Attached vision snapshot"
                  className="mb-2 max-h-40 rounded border border-white/15 object-contain"
                />
              )}
              {msg.role === 'user' ? (
                <p className="whitespace-pre-wrap">{msg.text}</p>
              ) : (
                <MarkdownMessage text={msg.text} compact />
              )}
              {msg.actions && renderActionReceipts(msg.actions)}
              {msg.sources && msg.sources.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-white/10 pt-2">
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
                        <span className="max-w-[160px] truncate">{src.title || safeUrl}</span>
                      </a>
                    );
                  })}
                </div>
              )}
              {msg.role === 'assistant' && (
                <div className="mt-2 flex flex-wrap items-center gap-2 opacity-75 hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(msg.text).catch(() => {});
                      setCopiedId(msg.id);
                      window.setTimeout(() => setCopiedId((prev) => (prev === msg.id ? null : prev)), 1400);
                    }}
                    aria-label="Copy response"
                    className="inline-flex items-center gap-1 rounded border border-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 hover:bg-white/10"
                  >
                    {copiedId === msg.id ? <Check className="h-2.5 w-2.5 text-emerald-300" /> : <Copy className="h-2.5 w-2.5" />}
                    {copiedId === msg.id ? 'Copied' : 'Copy'}
                  </button>
                  {onSpeakMessage && ttsSupported && (
                    <button
                      type="button"
                      onClick={() => onSpeakMessage(msg.text)}
                      aria-label="Read response aloud"
                      className="inline-flex items-center gap-1 rounded border border-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 hover:bg-white/10"
                    >
                      <Volume2 className="h-2.5 w-2.5" />
                      Speak
                    </button>
                  )}
                  {isSpeaking && onStopSpeaking && (
                    <button
                      type="button"
                      onClick={onStopSpeaking}
                      aria-label="Stop speaking"
                      className="inline-flex items-center gap-1 rounded border border-rose-400/40 bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] text-rose-200 hover:bg-rose-500/25"
                    >
                      <Square className="h-2 w-2 fill-current" />
                      Stop
                    </button>
                  )}
                  {onRegenerateLast && msg.id === messages[messages.length - 1]?.id && messages.some((m) => m.role === 'user') && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={onRegenerateLast}
                      aria-label="Regenerate response"
                      className="inline-flex items-center gap-1 rounded border border-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 hover:bg-white/10 disabled:opacity-45"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      Retry
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}

        {busy && (
          <div className="flex items-start">
            <div className="rounded-md border border-white/15 bg-slate-950/70 px-3.5 py-2 font-mono text-xs hud-accent-text">
              Analyzing command and routing tools...
            </div>
          </div>
        )}
      </div>

      {/* Quick Prompt Chips */}
      <div className="flex flex-wrap gap-1.5 border-t border-white/10 px-4 py-2">
        {EXAMPLE_COMMANDS.map((cmd) => (
          <button
            key={cmd}
            type="button"
            disabled={busy}
            onClick={() => onSendMessage(cmd, 'text')}
            className="rounded border border-white/15 bg-slate-950/60 px-2.5 py-1 text-[11px] text-slate-300 transition-colors hover:border-white/35 hover:text-white disabled:opacity-50"
          >
            {cmd}
          </button>
        ))}
      </div>

      {/* Attached Vision Preview */}
      {pendingVision && (
        <div className="flex items-center gap-3 border-t border-white/10 bg-slate-950/60 px-4 py-2">
          <img
            src={pendingVision.previewUrl}
            alt="Pending vision snapshot preview"
            className="h-12 w-16 rounded border border-white/20 object-cover"
          />
          <div className="flex-1 text-xs text-slate-300">
            <p className="font-mono text-[11px] hud-accent-text">
              {pendingVision.attachment.source === 'webcam' ? 'Webcam Snapshot' : 'Screen Capture'} attached
            </p>
            <p className="text-[11px] text-slate-400">Ask a question or press Send to analyze.</p>
          </div>
          <button
            type="button"
            onClick={() => setPendingVision(null)}
            aria-label="Remove attached snapshot"
            className="rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Composer with Vision Buttons */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-white/10 px-4 py-3"
      >
        <button
          type="button"
          onClick={handleWebcamSnap}
          disabled={capturing || busy}
          aria-label="Capture webcam snapshot for Vision Mode"
          title="Webcam Snapshot (Vision Mode)"
          className="flex h-[38px] w-[38px] items-center justify-center rounded-md border border-white/20 bg-slate-950/75 text-slate-200 transition-colors hover:border-white/45 hover:text-white disabled:opacity-45 shrink-0"
        >
          <Camera className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={handleScreenSnap}
          disabled={capturing || busy}
          aria-label="Capture screen share frame for Vision Mode"
          title="Screen Capture (Vision Mode)"
          className="flex h-[38px] w-[38px] items-center justify-center rounded-md border border-white/20 bg-slate-950/75 text-slate-200 transition-colors hover:border-white/45 hover:text-white disabled:opacity-45 shrink-0"
        >
          <MonitorUp className="h-4 w-4" />
        </button>

        {onToggleWebSearch && (
          <button
            type="button"
            onClick={onToggleWebSearch}
            aria-pressed={webSearchEnabled}
            aria-label={webSearchEnabled ? 'Disable live web search grounding' : 'Enable live web search grounding'}
            title="Live Web Search Grounding"
            className={`inline-flex h-[38px] items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              webSearchEnabled
                ? 'border-[#00f0ff]/60 bg-[#00f0ff]/15 text-[#00f0ff]'
                : 'border-white/20 bg-slate-950/75 text-slate-300 hover:border-white/45 hover:text-white'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Web</span>
          </button>
        )}

        <label htmlFor="jarvis-command-input" className="sr-only">
          Send command to JARVIS
        </label>
        <input
          id="jarvis-command-input"
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ask anything or say 'play lofi beats'..."
          className="min-w-0 flex-1 rounded-md border border-white/20 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-white/45 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || (!draft.trim() && !pendingVision)}
          aria-label="Send command"
          className="inline-flex h-[38px] items-center gap-1.5 rounded-md px-4 text-xs font-semibold hud-accent-btn transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
        >
          <Send className="h-3.5 w-3.5" />
          Send
        </button>
      </form>
    </div>
  );
}
