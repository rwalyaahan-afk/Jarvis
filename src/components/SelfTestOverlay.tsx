import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Mic,
  RefreshCw,
  ShieldAlert,
  Volume2,
  Wifi,
  X,
  XCircle,
} from 'lucide-react';
import {
  buildOverallVerdict,
  evaluateAudioProbe,
  evaluateMemoryProbe,
  evaluateNetworkProbe,
  evaluatePermissionsProbe,
  type DiagnosticCheckId,
  type DiagnosticCheckResult,
  type OverallVerdict,
  type SinglePermissionState,
} from '../../shared/selfTest';

interface SelfTestOverlayProps {
  open: boolean;
  onClose: () => void;
  onSpeak?: (text: string) => void;
  onCompleteLog?: (summary: string) => void;
}

const INITIAL_CHECKS: DiagnosticCheckResult[] = [
  {
    id: 'memory',
    label: 'System Memory',
    status: 'pending',
    metric: 'Queued',
    detail: 'Waiting to inspect device RAM and JS heap headroom.',
    commentary: 'Standing by for memory bank sweep...',
  },
  {
    id: 'network',
    label: 'Network Latency',
    status: 'pending',
    metric: 'Queued',
    detail: 'Waiting to measure live round-trip latency to server.',
    commentary: 'Preparing polite ping packets...',
  },
  {
    id: 'audio',
    label: 'Audio Synthesis',
    status: 'pending',
    metric: 'Queued',
    detail: 'Waiting to verify speech voices and Web Audio engine.',
    commentary: 'Clearing digital throat...',
  },
  {
    id: 'permissions',
    label: 'Camera & Mic',
    status: 'pending',
    metric: 'Queued',
    detail: 'Waiting to check browser permission status (no popups).',
    commentary: 'Respecting your privacy until invited...',
  },
];

const CHECK_ICONS: Record<DiagnosticCheckId, typeof Cpu> = {
  memory: Cpu,
  network: Wifi,
  audio: Volume2,
  permissions: Mic,
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function runMemoryProbe(): Promise<DiagnosticCheckResult> {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const perf = performance as Performance & {
    memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
  };
  const deviceMemoryGb = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null;
  const jsHeapUsedMb = perf.memory ? perf.memory.usedJSHeapSize / (1024 * 1024) : null;
  const jsHeapLimitMb = perf.memory ? perf.memory.jsHeapSizeLimit / (1024 * 1024) : null;

  return evaluateMemoryProbe({ deviceMemoryGb, jsHeapUsedMb, jsHeapLimitMb });
}

async function runNetworkProbe(): Promise<DiagnosticCheckResult> {
  const online = navigator.onLine;
  const nav = navigator as Navigator & {
    connection?: { downlink?: number; effectiveType?: string };
  };
  const downlinkMbps =
    typeof nav.connection?.downlink === 'number' ? nav.connection.downlink : null;
  const effectiveType =
    typeof nav.connection?.effectiveType === 'string' ? nav.connection.effectiveType : null;

  if (!online) {
    return evaluateNetworkProbe({ online: false, latencyMs: null, downlinkMbps, effectiveType });
  }

  let latencyMs: number | null = null;
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    const t0 = performance.now();
    const res = await fetch('/api/ping', { cache: 'no-store', signal: controller.signal });
    const t1 = performance.now();
    window.clearTimeout(timeout);
    if (res.ok) {
      latencyMs = t1 - t0;
    }
  } catch {
    latencyMs = null;
  }

  return evaluateNetworkProbe({ online: true, latencyMs, downlinkMbps, effectiveType });
}

async function runAudioProbe(): Promise<DiagnosticCheckResult> {
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  let voiceCount = 0;
  if (ttsSupported) {
    try {
      voiceCount = window.speechSynthesis.getVoices().length;
    } catch {
      voiceCount = 0;
    }
  }
  const win = window as Window & { webkitAudioContext?: typeof AudioContext };
  const webAudioSupported = Boolean(window.AudioContext || win.webkitAudioContext);

  return evaluateAudioProbe({ ttsSupported, voiceCount, webAudioSupported });
}

async function querySinglePermission(name: 'microphone' | 'camera'): Promise<SinglePermissionState> {
  if (!navigator.mediaDevices?.getUserMedia) return 'unsupported';
  if (!navigator.permissions?.query) return 'prompt';
  try {
    const status = await navigator.permissions.query({ name: name as PermissionName });
    if (status.state === 'granted') return 'granted';
    if (status.state === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'prompt';
  }
}

async function runPermissionsProbe(): Promise<DiagnosticCheckResult> {
  const [micState, camState] = await Promise.all([
    querySinglePermission('microphone'),
    querySinglePermission('camera'),
  ]);
  return evaluatePermissionsProbe({ micState, camState });
}

export function SelfTestOverlay({
  open,
  onClose,
  onSpeak,
  onCompleteLog,
}: SelfTestOverlayProps) {
  const [checks, setChecks] = useState<DiagnosticCheckResult[]>(INITIAL_CHECKS);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [verdict, setVerdict] = useState<OverallVerdict | null>(null);
  const [activeLabel, setActiveLabel] = useState('Initializing self-test matrix...');
  const runIdRef = useRef(0);
  const onSpeakRef = useRef(onSpeak);
  const onCompleteLogRef = useRef(onCompleteLog);

  useEffect(() => {
    onSpeakRef.current = onSpeak;
    onCompleteLogRef.current = onCompleteLog;
  }, [onSpeak, onCompleteLog]);

  const executeSequence = useCallback(async () => {
    const myRunId = ++runIdRef.current;
    setRunning(true);
    setVerdict(null);
    setProgress(4);
    setChecks(INITIAL_CHECKS.map((c) => ({ ...c })));
    setActiveLabel('Calibrating telemetry probes...');

    onSpeakRef.current?.('Running full system diagnostics. Please hold your tea.');

    const probes: Array<{
      id: DiagnosticCheckId;
      label: string;
      run: () => Promise<DiagnosticCheckResult>;
    }> = [
      { id: 'memory', label: 'Scanning system memory banks...', run: runMemoryProbe },
      { id: 'network', label: 'Pinging server for network latency...', run: runNetworkProbe },
      { id: 'audio', label: 'Testing audio synthesis & chimes...', run: runAudioProbe },
      { id: 'permissions', label: 'Auditing camera & microphone clearance...', run: runPermissionsProbe },
    ];

    const completed: DiagnosticCheckResult[] = [];

    for (let i = 0; i < probes.length; i += 1) {
      if (runIdRef.current !== myRunId) return;
      const probe = probes[i];
      setActiveLabel(probe.label);
      setProgress(Math.round(((i + 0.35) / probes.length) * 100));
      setChecks((prev) =>
        prev.map((c) => (c.id === probe.id ? { ...c, status: 'scanning', metric: 'Scanning...' } : c))
      );

      const [result] = await Promise.all([probe.run(), sleep(680)]);
      if (runIdRef.current !== myRunId) return;

      completed.push(result);
      setChecks((prev) => prev.map((c) => (c.id === probe.id ? result : c)));
      setProgress(Math.round(((i + 1) / probes.length) * 100));
    }

    if (runIdRef.current !== myRunId) return;
    const finalVerdict = buildOverallVerdict(completed);
    setVerdict(finalVerdict);
    setActiveLabel('Diagnostic sweep complete.');
    setRunning(false);
    onCompleteLogRef.current?.(finalVerdict.headline);
    onSpeakRef.current?.(finalVerdict.spokenSummary);
  }, []);

  useEffect(() => {
    if (!open) {
      runIdRef.current += 1;
      return;
    }
    executeSequence().catch(() => {});
  }, [open, executeSequence]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="JARVIS Diagnostic Self-Test Protocol"
      data-testid="self-test-overlay"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#02050B]/88 p-4 backdrop-blur-md"
    >
      <div className="relative w-full max-w-2xl overflow-hidden rounded-xl border border-[#00f0ff]/35 bg-[#050B14]/95 shadow-[0_0_50px_rgba(0,240,255,0.16)]">
        {/* Subtle cyberpunk top scanline */}
        <div
          aria-hidden="true"
          className="pointer-events-none h-1 w-full bg-gradient-to-r from-transparent via-[#00f0ff] to-transparent opacity-80"
        />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-3.5">
            {/* Spinning Cyberpunk Radar Core */}
            <div className="relative flex h-11 w-11 shrink-0 items-center justify-center">
              <span
                className={`absolute inset-0 rounded-full border-2 border-[#00f0ff]/25 border-t-[#00f0ff] ${
                  running ? 'animate-spin' : ''
                }`}
              />
              <span
                className={`absolute inset-1.5 rounded-full border border-dashed border-[#00f0ff]/45 ${
                  running ? 'animate-[spin_3s_linear_infinite_reverse]' : ''
                }`}
              />
              <Activity className={`h-4 w-4 hud-accent-text ${running ? 'animate-pulse' : ''}`} />
            </div>
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#00f0ff]/85">
                Self-Test Protocol // MK-VIII
              </p>
              <h2 className="font-display text-lg font-bold tracking-wider text-white">
                {running ? 'Running System Diagnostics' : verdict?.headline ?? 'Diagnostics Complete'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close diagnostics overlay"
            className="rounded-md border border-white/15 bg-white/5 p-2 text-slate-300 transition-colors hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Animated Progress Bar */}
        <div className="border-b border-white/10 bg-black/40 px-6 py-3">
          <div className="mb-1.5 flex items-center justify-between gap-2 font-mono text-[11px]">
            <span className="truncate text-[#00f0ff]">{activeLabel}</span>
            <span className="tabular-nums text-slate-300">{progress}%</span>
          </div>
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                verdict && verdict.failCount > 0
                  ? 'bg-gradient-to-r from-[#00f0ff] to-rose-400'
                  : verdict && verdict.warnCount > 0
                    ? 'bg-gradient-to-r from-[#00f0ff] to-amber-300'
                    : 'bg-gradient-to-r from-[#00f0ff] to-emerald-400'
              }`}
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        {/* Diagnostic Subsystem Grid */}
        <div className="grid grid-cols-1 gap-3 p-6 sm:grid-cols-2">
          {checks.map((item) => {
            const Icon = CHECK_ICONS[item.id];
            const borderTone =
              item.status === 'scanning'
                ? 'border-[#00f0ff]/70 bg-[#00f0ff]/10 shadow-[0_0_18px_rgba(0,240,255,0.16)]'
                : item.status === 'pass'
                  ? 'border-emerald-400/35 bg-emerald-500/8'
                  : item.status === 'warn'
                    ? 'border-amber-400/35 bg-amber-500/8'
                    : item.status === 'fail'
                      ? 'border-rose-400/40 bg-rose-500/10'
                      : 'border-white/10 bg-white/[0.03] opacity-70';

            const badgeText =
              item.status === 'scanning'
                ? 'SCANNING'
                : item.status === 'pass'
                  ? 'NOMINAL'
                  : item.status === 'warn'
                    ? 'ADVISORY'
                    : item.status === 'fail'
                      ? 'OFFLINE'
                      : 'QUEUED';

            const badgeColor =
              item.status === 'scanning'
                ? 'text-[#00f0ff]'
                : item.status === 'pass'
                  ? 'text-emerald-300'
                  : item.status === 'warn'
                    ? 'text-amber-300'
                    : item.status === 'fail'
                      ? 'text-rose-300'
                      : 'text-slate-500';

            return (
              <div
                key={item.id}
                data-testid={`diag-card-${item.id}`}
                data-status={item.status}
                className={`rounded-lg border p-4 transition-all duration-300 ${borderTone}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon className={`h-4 w-4 shrink-0 ${item.status === 'scanning' ? 'animate-pulse text-[#00f0ff]' : 'text-slate-200'}`} />
                    <h3 className="text-sm font-semibold text-white">{item.label}</h3>
                  </div>
                  <span className={`inline-flex items-center gap-1 font-mono text-[10px] font-semibold tracking-wider ${badgeColor}`}>
                    {item.status === 'pass' && <CheckCircle2 className="h-3 w-3" />}
                    {item.status === 'warn' && <AlertTriangle className="h-3 w-3" />}
                    {item.status === 'fail' && <XCircle className="h-3 w-3" />}
                    {item.status === 'scanning' && <ShieldAlert className="h-3 w-3 animate-pulse" />}
                    {badgeText}
                  </span>
                </div>

                <p className="mt-2 font-mono text-xs font-medium text-[#00f0ff] tabular-nums">
                  {item.metric}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">{item.detail}</p>
                <p className="mt-2.5 border-t border-white/10 pt-2 text-xs italic leading-relaxed text-slate-200">
                  &ldquo;{item.commentary}&rdquo;
                </p>
              </div>
            );
          })}
        </div>

        {/* Verdict Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-black/45 px-6 py-4">
          <div className="min-w-0 flex-1">
            {verdict ? (
              <p className="text-xs leading-relaxed text-slate-200">
                <span className="mr-1.5 font-mono text-[11px] font-semibold text-[#00f0ff]">
                  [{verdict.scorePercent}% READY]
                </span>
                {verdict.spokenSummary}
              </p>
            ) : (
              <p className="font-mono text-[11px] text-slate-400">
                Awaiting final telemetry sweep...
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {verdict && onSpeak && (
              <button
                type="button"
                onClick={() => onSpeak(verdict.spokenSummary)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 text-xs font-medium text-slate-200 hover:bg-white/15 hover:text-white"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Speak Report
              </button>
            )}
            <button
              type="button"
              disabled={running}
              onClick={() => executeSequence().catch(() => {})}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#00f0ff]/40 bg-[#00f0ff]/15 px-3 text-xs font-semibold text-[#00f0ff] transition-colors hover:bg-[#00f0ff]/25 disabled:opacity-45"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${running ? 'animate-spin' : ''}`} />
              {running ? 'Scanning...' : 'Re-run'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 items-center rounded-md px-3 text-xs font-semibold hud-accent-btn hover:opacity-90"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
