import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioWaveform, Loader2, Mic, MicOff, Square, Upload } from 'lucide-react';
import { float32ToPcm16Base64, pcm16Base64ToFloat32 } from '../../shared/studio';

interface LiveVoicePanelProps {
  mode: 'voice' | 'transcribe';
  onToast: (title: string, detail: string) => void;
}

interface TranscriptLine {
  id: string;
  speaker: 'you' | 'jarvis';
  text: string;
}

export function LiveVoicePanel({ mode, onToast }: LiveVoicePanelProps) {
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lines, setLines] = useState<TranscriptLine[]>([]);
  const [interimText, setInterimText] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadedTranscript, setUploadedTranscript] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);

  const stopSession = useCallback(() => {
    try {
      processorRef.current?.disconnect();
    } catch {
      // ignore
    }
    processorRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    try {
      inputCtxRef.current?.close();
    } catch {
      // ignore
    }
    inputCtxRef.current = null;
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // ignore
      }
    });
    activeSourcesRef.current = [];
    try {
      outputCtxRef.current?.close();
    } catch {
      // ignore
    }
    outputCtxRef.current = null;
    nextStartTimeRef.current = 0;

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    setConnected(false);
    setConnecting(false);
    setInterimText('');
  }, []);

  useEffect(() => {
    return () => stopSession();
  }, [mode, stopSession]);

  const schedulePcmChunk = useCallback((base64Audio: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    const samples = pcm16Base64ToFloat32(base64Audio);
    if (samples.length === 0) return;

    const buffer = ctx.createBuffer(1, samples.length, 24000);
    buffer.copyToChannel(new Float32Array(samples), 0);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const startAt = Math.max(ctx.currentTime, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;
    activeSourcesRef.current.push(source);
    source.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
    };
  }, []);

  const startSession = useCallback(async () => {
    setError(null);
    setConnecting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const path = mode === 'voice' ? '/live' : '/live-transcribe';
      const ws = new WebSocket(`${proto}//${window.location.host}${path}`);
      wsRef.current = ws;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      inputCtxRef.current = inputCtx;
      if (mode === 'voice') {
        outputCtxRef.current = new AudioContext({ sampleRate: 24000 });
        nextStartTimeRef.current = 0;
      }

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            ready?: boolean;
            error?: string;
            audio?: string;
            interrupted?: boolean;
            inputTranscript?: string;
            outputTranscript?: string;
            transcript?: string;
            interimTranscript?: string;
          };
          if (msg.error) {
            setError(msg.error);
            stopSession();
            return;
          }
          if (msg.ready) {
            setConnecting(false);
            setConnected(true);
            const source = inputCtx.createMediaStreamSource(stream);
            const processor = inputCtx.createScriptProcessor(4096, 1, 1);
            processorRef.current = processor;
            source.connect(processor);
            processor.connect(inputCtx.destination);
            processor.onaudioprocess = (e) => {
              if (ws.readyState !== WebSocket.OPEN) return;
              const pcmBase64 = float32ToPcm16Base64(e.inputBuffer.getChannelData(0));
              ws.send(JSON.stringify({ audio: pcmBase64 }));
            };
            return;
          }
          if (msg.interrupted) {
            activeSourcesRef.current.forEach((s) => {
              try {
                s.stop();
              } catch {
                // ignore
              }
            });
            activeSourcesRef.current = [];
            nextStartTimeRef.current = outputCtxRef.current?.currentTime ?? 0;
          }
          if (msg.audio) {
            schedulePcmChunk(msg.audio);
          }
          if (msg.interimTranscript) {
            setInterimText(msg.interimTranscript);
          }
          if (msg.transcript || msg.inputTranscript) {
            const text = (msg.transcript || msg.inputTranscript || '').trim();
            if (text) {
              setInterimText('');
              setLines((prev) => [
                ...prev.slice(-60),
                { id: `u_${Date.now()}_${Math.random()}`, speaker: 'you', text },
              ]);
            }
          }
          if (msg.outputTranscript) {
            const text = msg.outputTranscript.trim();
            if (text) {
              setLines((prev) => [
                ...prev.slice(-60),
                { id: `j_${Date.now()}_${Math.random()}`, speaker: 'jarvis', text },
              ]);
            }
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        setError('WebSocket connection error. Verify server connectivity.');
        stopSession();
      };
      ws.onclose = () => {
        setConnected(false);
        setConnecting(false);
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Microphone access denied or unavailable.';
      setError(msg);
      stopSession();
      onToast('Audio Notice', msg);
    }
  }, [mode, onToast, schedulePcmChunk, stopSession]);

  const handleUploadAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('Audio file must be under 10 MB.');
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Failed to read audio file.'));
        reader.readAsDataURL(file);
      });
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      const res = await fetch('/api/audio/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: base64,
          mimeType: file.type || 'audio/webm',
        }),
      });
      const data = (await res.json()) as { transcript?: string; error?: string };
      if (!res.ok) throw new Error(data.error || `Transcription failed (HTTP ${res.status})`);
      setUploadedTranscript(data.transcript || '');
      onToast('Transcription Ready', `Processed ${file.name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Audio upload transcription failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="hud-panel flex flex-col gap-3 rounded-md p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-display text-sm font-semibold tracking-wider text-[#00f0ff]">
              <AudioWaveform className="h-4 w-4" />
              {mode === 'voice' ? 'Real-Time Live Voice' : 'Live Mic Transcription'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {mode === 'voice'
                ? 'Full-duplex 16kHz in / 24kHz out voice link via gemini-4-live'
                : 'Low-latency streaming speech-to-text via gemini-3.5-transcribe-live'}
            </p>
          </div>
          <span
            className={`font-mono text-[10px] uppercase tracking-wider ${
              connected ? 'text-emerald-300' : connecting ? 'text-amber-300' : 'text-slate-500'
            }`}
          >
            {connected ? '● LIVE' : connecting ? '● LINKING' : '○ STANDBY'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {!connected && !connecting ? (
            <button
              type="button"
              onClick={() => startSession().catch(() => {})}
              className="inline-flex items-center gap-2 rounded bg-[#00f0ff] px-4 py-2 text-xs font-semibold text-[#060a0f] hover:bg-cyan-300"
            >
              <Mic className="h-4 w-4" />
              {mode === 'voice' ? 'Start Live Conversation' : 'Start Live Transcribe'}
            </button>
          ) : (
            <button
              type="button"
              onClick={stopSession}
              className="inline-flex items-center gap-2 rounded bg-rose-500/90 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-400"
            >
              <Square className="h-3.5 w-3.5" />
              Stop Session
            </button>
          )}
          {lines.length > 0 && (
            <button
              type="button"
              onClick={() => setLines([])}
              className="rounded border border-white/15 px-3 py-2 text-xs text-slate-300 hover:bg-white/10"
            >
              Clear Log
            </button>
          )}
        </div>

        {error && (
          <div className="rounded border border-rose-400/35 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="h-[340px] space-y-2 overflow-y-auto rounded border border-white/10 bg-slate-950/70 p-3 text-xs">
          {lines.length === 0 && !interimText && (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-slate-500">
              <MicOff className="h-6 w-6" />
              <p>
                {mode === 'voice'
                  ? 'Click Start Live Conversation and speak naturally. Interrupt anytime.'
                  : 'Click Start Live Transcribe to stream real-time captions from your microphone.'}
              </p>
            </div>
          )}
          {lines.map((line) => (
            <div
              key={line.id}
              className={`rounded border px-3 py-2 ${
                line.speaker === 'you'
                  ? 'border-white/10 bg-white/5 text-slate-200'
                  : 'border-[#00f0ff]/30 bg-[#00f0ff]/10 text-cyan-100'
              }`}
            >
              <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                {line.speaker === 'you' ? 'You' : 'J.A.R.V.I.S.'}
              </span>
              <p className="mt-0.5 leading-relaxed">{line.text}</p>
            </div>
          ))}
          {interimText && (
            <p className="italic text-[#00f0ff]/80">{interimText}</p>
          )}
        </div>
      </div>

      {/* File Upload Transcription Card */}
      <div className="hud-panel flex flex-col gap-3 rounded-md p-4">
        <div>
          <h2 className="flex items-center gap-2 font-display text-sm font-semibold tracking-wider text-[#ffb020]">
            <Upload className="h-4 w-4" />
            Transcribe Audio File
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Upload MP3, WAV, WebM, OGG, or M4A (max 10 MB) via gemini-3.5-transcribe
          </p>
        </div>

        <label className="flex cursor-pointer items-center justify-center gap-2 rounded border border-dashed border-[#ffb020]/45 bg-[#ffb020]/5 px-4 py-6 text-xs text-amber-200 transition-colors hover:bg-[#ffb020]/10">
          {uploading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Transcribing audio...
            </>
          ) : (
            <>
              <Upload className="h-4 w-4" />
              Select Audio Recording
            </>
          )}
          <input
            type="file"
            accept="audio/*"
            onChange={handleUploadAudio}
            disabled={uploading}
            className="hidden"
          />
        </label>

        <div className="flex-1 overflow-y-auto rounded border border-white/10 bg-slate-950/70 p-3 text-xs">
          {uploadedTranscript ? (
            <p className="whitespace-pre-wrap leading-relaxed text-slate-100">
              {uploadedTranscript}
            </p>
          ) : (
            <p className="text-slate-500">
              Your transcript will appear here once an audio file is uploaded and processed.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
