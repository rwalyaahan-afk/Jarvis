import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Globe2,
  Loader2,
  Play,
  Plus,
  Radio,
  Shield,
  Sparkles,
  Terminal,
  Volume2,
  Zap,
} from 'lucide-react';
import {
  GLOBAL_WATCH_POINTS,
  POWER_PRESETS,
  POWER_SUBSYSTEM_LABELS,
  TACTICAL_PROTOCOLS,
  computeSatellitePass,
  projectGeoToEquirect,
  rebalancePowerAllocation,
  type BriefingResult,
  type CodeLabResult,
  type PowerAllocation,
  type PowerPresetId,
  type PowerSubsystemId,
  type StrategicPlanResult,
  type TacticalProtocol,
} from '../../shared/intel';
import { sanitizeExternalUrl } from '../../shared/jarvisCore';
import type { WeatherSnapshot } from '../../shared/types';
import { playHudChime } from '../hooks/useVoiceEngine';

type IntelTab = 'briefing' | 'think' | 'code' | 'suit';

interface IntelViewProps {
  weather: WeatherSnapshot | null;
  openTodosCount: number;
  sfxEnabled: boolean;
  initialTab?: IntelTab;
  autoRunMorningToken?: number;
  powerAllocation: PowerAllocation;
  onChangePowerAllocation: (next: PowerAllocation) => void;
  onSpeak: (text: string) => void;
  onAddTodos: (items: string[]) => void;
  onRunProtocol: (protocol: TacticalProtocol) => void;
  onToast: (title: string, detail: string) => void;
}

const BRIEFING_PRESETS = [
  { label: 'Tech & AI', query: 'top technology and artificial intelligence breakthroughs today' },
  { label: 'Science & Space', query: 'latest space exploration and physics news today' },
  { label: 'Global', query: 'major global headlines today' },
  { label: 'Markets', query: 'stock market, semiconductor, and macro economy summary today' },
  { label: 'Cybersecurity', query: 'critical cybersecurity advisories and defense news today' },
];

const SUBSYSTEM_KEYS: PowerSubsystemId[] = [
  'repulsors',
  'thrusters',
  'shields',
  'lifeSupport',
  'aiCore',
];

export function IntelView({
  weather,
  openTodosCount,
  sfxEnabled,
  initialTab = 'briefing',
  autoRunMorningToken = 0,
  powerAllocation,
  onChangePowerAllocation,
  onSpeak,
  onAddTodos,
  onRunProtocol,
  onToast,
}: IntelViewProps) {
  const [activeTab, setActiveTab] = useState<IntelTab>(initialTab);

  // Live Briefing state
  const [briefTopic, setBriefTopic] = useState(BRIEFING_PRESETS[0].query);
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [briefResult, setBriefResult] = useState<BriefingResult | null>(null);

  // Deep Think state
  const [objective, setObjective] = useState('');
  const [thinkContext, setThinkContext] = useState('');
  const [thinkLoading, setThinkLoading] = useState(false);
  const [thinkError, setThinkError] = useState<string | null>(null);
  const [thinkResult, setThinkResult] = useState<StrategicPlanResult | null>(null);
  const [showThoughts, setShowThoughts] = useState(false);
  const [stepsSent, setStepsSent] = useState(false);

  // Code Lab state
  const [codeMode, setCodeMode] = useState<'generate' | 'debug' | 'optimize' | 'explain'>('generate');
  const [codePrompt, setCodePrompt] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [codeLoading, setCodeLoading] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [codeResult, setCodeResult] = useState<CodeLabResult | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  // Orbital tracker state
  const [orbitSeconds, setOrbitSeconds] = useState(14);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('malibu');

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setOrbitSeconds((prev) => prev + 0.8);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const runBriefing = async (topicOverride?: string, autoSpeak = false) => {
    const query = (topicOverride ?? briefTopic).trim() || BRIEFING_PRESETS[0].query;
    setBriefTopic(query);
    setBriefLoading(true);
    setBriefError(null);
    playHudChime('ping', sfxEnabled);
    try {
      const res = await fetch('/api/intel/briefing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: query,
          weatherSummary: weather
            ? `${weather.locationName}: ${weather.temperatureC}°C, ${weather.conditionLabel}`
            : undefined,
          openTodosCount,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Live briefing failed.');
      const result = data as BriefingResult;
      setBriefResult(result);
      playHudChime('panel_open', sfxEnabled);
      if (autoSpeak && result.summary) {
        onSpeak(`${result.headline}. ${result.summary}`);
      }
    } catch (err) {
      setBriefError(err instanceof Error ? err.message : 'Unable to reach intelligence feed.');
      playHudChime('alert', sfxEnabled);
    } finally {
      setBriefLoading(false);
    }
  };

  useEffect(() => {
    if (autoRunMorningToken > 0) {
      setActiveTab('briefing');
      runBriefing('morning executive brief: top global tech, science, and world news today', true).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRunMorningToken]);

  const runDeepThink = async () => {
    if (!objective.trim()) {
      setThinkError('Enter a mission objective or decision to analyze.');
      return;
    }
    setThinkLoading(true);
    setThinkError(null);
    setStepsSent(false);
    playHudChime('ping', sfxEnabled);
    try {
      const res = await fetch('/api/intel/think', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          objective: objective.trim(),
          context: thinkContext.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Strategic analysis failed.');
      setThinkResult(data as StrategicPlanResult);
      playHudChime('panel_open', sfxEnabled);
      if (data?.verdict) onSpeak(String(data.verdict));
    } catch (err) {
      setThinkError(err instanceof Error ? err.message : 'Deep Think call failed.');
      playHudChime('alert', sfxEnabled);
    } finally {
      setThinkLoading(false);
    }
  };

  const runCodeLab = async () => {
    if (!codePrompt.trim() && !codeInput.trim()) {
      setCodeError('Describe a tool to build or paste source code to analyze.');
      return;
    }
    setCodeLoading(true);
    setCodeError(null);
    setPreviewOpen(false);
    playHudChime('ping', sfxEnabled);
    try {
      const res = await fetch('/api/intel/code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: codeMode,
          prompt: codePrompt.trim(),
          code: codeInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Code Lab request failed.');
      const result = data as CodeLabResult;
      setCodeResult(result);
      playHudChime('panel_open', sfxEnabled);
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'Code Lab error.');
      playHudChime('alert', sfxEnabled);
    } finally {
      setCodeLoading(false);
    }
  };

  const handleCopyCode = async () => {
    if (!codeResult?.code) return;
    try {
      await navigator.clipboard.writeText(codeResult.code);
      setCopied(true);
      onToast('Copied', 'Code copied to clipboard.');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onToast('Copy Unavailable', 'Select and copy the code manually.');
    }
  };

  const handleDownloadCode = () => {
    if (!codeResult?.code) return;
    const extMap: Record<string, string> = {
      html: 'html',
      typescript: 'ts',
      javascript: 'js',
      python: 'py',
      css: 'css',
      json: 'json',
    };
    const ext = extMap[codeResult.language] ?? 'txt';
    const blob = new Blob([codeResult.code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jarvis-artifact.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const satPos = useMemo(() => computeSatellitePass(orbitSeconds), [orbitSeconds]);
  const mapWidth = 640;
  const mapHeight = 260;
  const satPoint = projectGeoToEquirect(satPos.lat, satPos.lon, mapWidth, mapHeight);
  const trackSegments = useMemo(() => {
    const segments: string[][] = [[]];
    let prevLon: number | null = null;
    for (let i = -24; i <= 24; i += 2) {
      const p = computeSatellitePass(orbitSeconds + i * 2.2);
      if (prevLon !== null && Math.abs(p.lon - prevLon) > 180) {
        segments.push([]);
      }
      const xy = projectGeoToEquirect(p.lat, p.lon, mapWidth, mapHeight);
      segments[segments.length - 1].push(`${xy.x.toFixed(1)},${xy.y.toFixed(1)}`);
      prevLon = p.lon;
    }
    return segments.filter((seg) => seg.length > 1).map((seg) => seg.join(' '));
  }, [orbitSeconds]);

  const userPoint = weather
    ? projectGeoToEquirect(weather.latitude, weather.longitude, mapWidth, mapHeight)
    : null;

  const totalPower = SUBSYSTEM_KEYS.reduce((s, k) => s + powerAllocation[k], 0);
  const selectedNode =
    GLOBAL_WATCH_POINTS.find((n) => n.id === selectedNodeId) ?? GLOBAL_WATCH_POINTS[0];

  const tabs: Array<{ id: IntelTab; label: string; icon: typeof Radio }> = [
    { id: 'briefing', label: 'Live Briefing', icon: Radio },
    { id: 'think', label: 'Deep Think', icon: Brain },
    { id: 'code', label: 'Code Lab', icon: Code2 },
    { id: 'suit', label: 'Suit & Orbit', icon: Shield },
  ];

  const applyPreset = (presetId: PowerPresetId) => {
    const found = POWER_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    onChangePowerAllocation({ ...found.allocation });
    playHudChime('panel_open', sfxEnabled);
    onToast('Power Grid Rebalanced', `${found.label} distribution engaged.`);
  };

  return (
    <main className="mx-auto max-w-[1600px] space-y-4 px-4 py-4 lg:px-6">
      {/* Sub-navigation bar */}
      <div className="hud-panel flex flex-wrap items-center justify-between gap-3 rounded-md px-4 py-3">
        <div>
          <h1 className="font-display text-sm font-semibold tracking-[0.14em] hud-accent-text uppercase">
            Mark VIII Tactical Intelligence Hub
          </h1>
          <p className="text-xs text-slate-400">
            Live web-grounded briefings · deep strategic reasoning · sandboxed code lab · suit telemetry
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1 rounded border border-white/15 bg-slate-950/80 p-0.5">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveTab(t.id);
                  playHudChime('ping', sfxEnabled);
                }}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#00f0ff] text-[#060a0f] font-semibold'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: LIVE BRIEFING */}
      {activeTab === 'briefing' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <section className="hud-panel rounded-md p-4 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {BRIEFING_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => runBriefing(p.query)}
                  className="rounded border border-white/15 bg-slate-950/70 px-2.5 py-1 text-[11px] text-slate-200 hover:border-[#00f0ff]/60 hover:text-[#00f0ff] transition-colors whitespace-nowrap"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                runBriefing().catch(() => {});
              }}
              className="flex gap-2"
            >
              <label htmlFor="intel-topic" className="sr-only">
                Intelligence briefing topic
              </label>
              <input
                id="intel-topic"
                type="text"
                value={briefTopic}
                onChange={(e) => setBriefTopic(e.target.value)}
                placeholder="Ask for a live web-grounded briefing on any topic..."
                className="flex-1 rounded border border-white/15 bg-black/50 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#00f0ff]/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={briefLoading}
                className="inline-flex items-center gap-1.5 rounded bg-[#00f0ff] px-4 py-2 text-xs font-semibold text-[#060a0f] hover:brightness-110 disabled:opacity-50 whitespace-nowrap"
              >
                {briefLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                Run Scan
              </button>
            </form>

            {briefError && (
              <div className="flex items-start gap-2 rounded border border-rose-400/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{briefError}</span>
              </div>
            )}

            {briefResult ? (
              <div className="space-y-4 rounded border border-[#00f0ff]/25 bg-black/35 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-widest text-[#00f0ff]/80">
                      Grounded Live Feed · {new Date(briefResult.generatedAt).toLocaleTimeString()}
                    </p>
                    <h2 className="mt-1 font-display text-lg font-semibold text-white">
                      {briefResult.headline}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSpeak(`${briefResult.headline}. ${briefResult.summary}`)}
                    className="inline-flex items-center gap-1.5 rounded border border-[#00f0ff]/40 bg-[#00f0ff]/10 px-3 py-1.5 text-xs font-medium text-[#00f0ff] hover:bg-[#00f0ff]/20 whitespace-nowrap"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Speak Briefing
                  </button>
                </div>

                <p className="text-sm leading-relaxed text-slate-200">{briefResult.summary}</p>

                {briefResult.bullets.length > 0 && (
                  <ul className="space-y-2 border-t border-white/10 pt-3">
                    {briefResult.bullets.map((b, i) => (
                      <li key={i} className="flex items-start gap-2 text-xs text-slate-200">
                        <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#00f0ff]" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {briefResult.sources.length > 0 && (
                  <div className="border-t border-white/10 pt-3">
                    <p className="mb-2 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                      Verified Web Sources
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {briefResult.sources.map((src) => {
                        const safe = sanitizeExternalUrl(src.url);
                        if (!safe) return null;
                        return (
                          <a
                            key={safe}
                            href={safe}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-white/15 bg-slate-950/80 px-2.5 py-1 text-[11px] text-[#00f0ff] hover:border-[#00f0ff]/50 hover:bg-white/5"
                          >
                            <ExternalLink className="h-3 w-3 shrink-0" />
                            <span className="max-w-[200px] truncate">{src.title || safe}</span>
                          </a>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded border border-dashed border-white/15 bg-black/25 p-8 text-center">
                <Radio className="mx-auto h-7 w-7 text-[#00f0ff]/60" />
                <p className="mt-2 text-xs text-slate-300">
                  Select a preset channel or enter any topic to pull a live Google Search-grounded intelligence brief with clickable sources.
                </p>
              </div>
            )}
          </section>

          <aside className="hud-panel rounded-md p-4 space-y-3">
            <h2 className="font-display text-xs font-semibold uppercase tracking-widest hud-accent-text">
              Quick Protocols
            </h2>
            <div className="space-y-2">
              {TACTICAL_PROTOCOLS.map((proto) => (
                <button
                  key={proto.id}
                  type="button"
                  onClick={() => onRunProtocol(proto)}
                  className="w-full rounded border border-white/10 bg-black/35 px-3 py-2 text-left transition-colors hover:border-[#00f0ff]/50 hover:bg-white/5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">{proto.label}</span>
                    <Zap className="h-3 w-3 text-[#ffb020]" />
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-400">{proto.subtitle}</p>
                </button>
              ))}
            </div>
          </aside>
        </div>
      )}

      {/* TAB 2: DEEP THINK PLANNER */}
      {activeTab === 'think' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[400px_minmax(0,1fr)]">
          <section className="hud-panel rounded-md p-4 space-y-3">
            <div>
              <h2 className="font-display text-xs font-semibold uppercase tracking-widest hud-accent-text">
                Deep Reasoning Engine
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-400">
                High-depth multi-step planning, tradeoff analysis, and risk modeling.
              </p>
            </div>
            <div>
              <label htmlFor="think-objective" className="mb-1 block text-[11px] text-slate-300">
                Objective / Problem
              </label>
              <textarea
                id="think-objective"
                rows={4}
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                placeholder="e.g. Plan a 14-day MVP launch for a local drone delivery prototype under $1,200..."
                className="w-full rounded border border-white/15 bg-black/50 p-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#00f0ff]/60 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="think-context" className="mb-1 block text-[11px] text-slate-300">
                Constraints / Context (optional)
              </label>
              <textarea
                id="think-context"
                rows={2}
                value={thinkContext}
                onChange={(e) => setThinkContext(e.target.value)}
                placeholder="Budget, deadline, team size, or tech stack..."
                className="w-full rounded border border-white/15 bg-black/50 p-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#00f0ff]/60 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => runDeepThink().catch(() => {})}
              disabled={thinkLoading}
              className="inline-flex w-full items-center justify-center gap-2 rounded bg-[#00f0ff] px-4 py-2 text-xs font-semibold text-[#060a0f] hover:brightness-110 disabled:opacity-50"
            >
              {thinkLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Brain className="h-3.5 w-3.5" />}
              Run Deep Think Analysis
            </button>
            {thinkError && (
              <p className="rounded border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {thinkError}
              </p>
            )}
          </section>

          <section className="hud-panel rounded-md p-4 space-y-4">
            {thinkResult ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-2 rounded border border-[#00f0ff]/25 bg-black/35 p-3.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-widest text-[#00f0ff]">
                        Executive Verdict
                      </span>
                      <span className="rounded border border-emerald-400/35 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-200">
                        {thinkResult.confidence} Confidence
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm text-white">{thinkResult.verdict}</p>
                  </div>
                  {thinkResult.steps.length > 0 && (
                    <button
                      type="button"
                      disabled={stepsSent}
                      onClick={() => {
                        onAddTodos(thinkResult.steps.map((s) => `${s.title}: ${s.detail}`));
                        setStepsSent(true);
                        playHudChime('unlock', sfxEnabled);
                      }}
                      className="inline-flex items-center gap-1.5 rounded border border-white/20 bg-white/5 px-3 py-1.5 text-xs text-slate-100 hover:bg-white/10 disabled:opacity-60 whitespace-nowrap"
                    >
                      {stepsSent ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" /> : <Plus className="h-3.5 w-3.5" />}
                      {stepsSent ? 'Sent to To-Do Notes' : 'Send Steps to To-Do'}
                    </button>
                  )}
                </div>

                {thinkResult.steps.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                      Execution Roadmap
                    </h3>
                    <div className="space-y-2">
                      {thinkResult.steps.map((s, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-3 rounded border border-white/10 bg-black/30 p-3"
                        >
                          <span className="font-mono text-xs font-semibold text-[#00f0ff] shrink-0">
                            0{idx + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-white">{s.title}</span>
                              <span
                                className={`font-mono text-[10px] uppercase ${
                                  s.priority === 'high'
                                    ? 'text-[#ffb020]'
                                    : s.priority === 'low'
                                      ? 'text-slate-400'
                                      : 'text-[#00f0ff]'
                                }`}
                              >
                                {s.priority}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-300">{s.detail}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {thinkResult.risks.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                      Risk & Failure Mode Matrix
                    </h3>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      {thinkResult.risks.map((r, idx) => (
                        <div
                          key={idx}
                          className="rounded border border-[#ffb020]/30 bg-[#ffb020]/5 p-3 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#ffb020]">{r.risk}</span>
                            <span className="font-mono text-[10px] uppercase text-slate-300">
                              {r.severity}
                            </span>
                          </div>
                          <p className="mt-1 text-slate-300">Fix: {r.mitigation}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {thinkResult.thoughtSummary && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowThoughts((v) => !v)}
                      className="font-mono text-[11px] text-[#00f0ff] hover:underline"
                    >
                      {showThoughts ? 'Hide Reasoning Trace' : 'Inspect Reasoning Trace'}
                    </button>
                    {showThoughts && (
                      <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded border border-white/10 bg-black/50 p-3 font-mono text-[11px] text-slate-300">
                        {thinkResult.thoughtSummary}
                      </pre>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="flex h-full min-h-[260px] flex-col items-center justify-center rounded border border-dashed border-white/15 bg-black/20 p-8 text-center">
                <Brain className="h-8 w-8 text-[#00f0ff]/60" />
                <p className="mt-2 max-w-md text-xs text-slate-300">
                  Deep Think allocates high reasoning depth to dissect complex engineering, business, or study goals into concrete phases and risk mitigations.
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: CODE LAB */}
      {activeTab === 'code' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[400px_minmax(0,1fr)]">
          <section className="hud-panel rounded-md p-4 space-y-3">
            <div className="flex flex-wrap gap-1 rounded border border-white/15 bg-slate-950/80 p-0.5">
              {(['generate', 'debug', 'optimize', 'explain'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setCodeMode(m)}
                  aria-pressed={codeMode === m}
                  className={`flex-1 rounded px-2 py-1 text-[11px] font-medium capitalize transition-colors ${
                    codeMode === m
                      ? 'bg-[#00f0ff] text-[#060a0f] font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <div>
              <label htmlFor="code-prompt" className="mb-1 block text-[11px] text-slate-300">
                Task / Goal
              </label>
              <input
                id="code-prompt"
                type="text"
                value={codePrompt}
                onChange={(e) => setCodePrompt(e.target.value)}
                placeholder="e.g. Build an interactive orbital velocity calculator in HTML..."
                className="w-full rounded border border-white/15 bg-black/50 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#00f0ff]/60 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="code-input" className="mb-1 block text-[11px] text-slate-300">
                Source Code (optional for Generate)
              </label>
              <textarea
                id="code-input"
                rows={8}
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="Paste code to debug, optimize, or explain..."
                className="w-full rounded border border-white/15 bg-black/60 p-2.5 font-mono text-[11px] text-cyan-100 placeholder:text-slate-500 focus:border-[#00f0ff]/60 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => runCodeLab().catch(() => {})}
              disabled={codeLoading}
              className="inline-flex w-full items-center justify-center gap-2 rounded bg-[#00f0ff] px-4 py-2 text-xs font-semibold text-[#060a0f] hover:brightness-110 disabled:opacity-50"
            >
              {codeLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Terminal className="h-3.5 w-3.5" />}
              Execute in Code Lab
            </button>
            {codeError && (
              <p className="rounded border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {codeError}
              </p>
            )}
          </section>

          <section className="hud-panel rounded-md p-4 space-y-3">
            {codeResult ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-wider text-[#00f0ff]">
                      {codeResult.language} · {codeResult.complexity}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-100">{codeResult.summary}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {codeResult.canPreviewHtml && (
                      <button
                        type="button"
                        onClick={() => setPreviewOpen((v) => !v)}
                        className="inline-flex items-center gap-1 rounded border border-[#ffb020]/50 bg-[#ffb020]/15 px-2.5 py-1 text-[11px] font-medium text-[#ffb020] hover:bg-[#ffb020]/25"
                      >
                        <Play className="h-3 w-3" />
                        {previewOpen ? 'Show Code' : 'Run Live Preview'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCopyCode().catch(() => {})}
                      className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10"
                    >
                      {copied ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
                      Copy
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadCode}
                      className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10"
                    >
                      <Download className="h-3 w-3" />
                      Save
                    </button>
                  </div>
                </div>

                {codeResult.issues.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {codeResult.issues.map((issue, idx) => (
                      <span
                        key={idx}
                        className="rounded border border-white/10 bg-black/40 px-2 py-0.5 text-[11px] text-slate-300"
                      >
                        {issue}
                      </span>
                    ))}
                  </div>
                )}

                {previewOpen && codeResult.canPreviewHtml ? (
                  <iframe
                    title="Sandboxed Code Lab Preview"
                    sandbox="allow-scripts"
                    srcDoc={codeResult.code}
                    className="h-[420px] w-full rounded border border-[#00f0ff]/30 bg-[#060a0f]"
                  />
                ) : (
                  <pre className="max-h-[420px] overflow-auto rounded border border-white/10 bg-black/60 p-3 font-mono text-[11px] leading-relaxed text-cyan-100">
                    {codeResult.code}
                  </pre>
                )}
              </>
            ) : (
              <div className="flex h-full min-h-[280px] flex-col items-center justify-center rounded border border-dashed border-white/15 bg-black/20 p-8 text-center">
                <Code2 className="h-8 w-8 text-[#00f0ff]/60" />
                <p className="mt-2 max-w-md text-xs text-slate-300">
                  Generate interactive widgets you can run live in a sandboxed preview, or paste existing code to diagnose bugs, complexity, and optimizations.
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: SUIT & ORBITAL TELEMETRY */}
      {activeTab === 'suit' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[400px_minmax(0,1fr)]">
          {/* Mark VIII Power Allocator */}
          <section className="hud-panel rounded-md p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-xs font-semibold uppercase tracking-widest hud-accent-text">
                  Mark VIII Power Grid
                </h2>
                <p className="text-[11px] text-slate-400">Dynamic Arc Reactor bus allocator</p>
              </div>
              <span className="rounded border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] text-emerald-200">
                {totalPower}% Load
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1">
              {POWER_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className="rounded border border-white/15 bg-slate-950/75 px-2 py-1 text-[11px] text-slate-200 hover:border-[#00f0ff]/60 hover:text-[#00f0ff] transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              {SUBSYSTEM_KEYS.map((key) => {
                const value = powerAllocation[key];
                return (
                  <div key={key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-200">{POWER_SUBSYSTEM_LABELS[key]}</span>
                      <span className="font-mono font-semibold text-[#00f0ff] tabular-nums">
                        {value}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={value}
                      aria-label={`${POWER_SUBSYSTEM_LABELS[key]} power percentage`}
                      onChange={(e) =>
                        onChangePowerAllocation(
                          rebalancePowerAllocation(powerAllocation, key, Number(e.target.value))
                        )
                      }
                      className="h-1.5 w-full cursor-pointer appearance-none rounded bg-slate-800 accent-[#00f0ff]"
                    />
                  </div>
                );
              })}
            </div>

            <div className="border-t border-white/10 pt-3">
              <h3 className="mb-2 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Tactical Protocols
              </h3>
              <div className="grid grid-cols-2 gap-1.5">
                {TACTICAL_PROTOCOLS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onRunProtocol(p)}
                    className="rounded border border-white/10 bg-black/40 px-2.5 py-1.5 text-left text-[11px] font-medium text-slate-200 hover:border-[#ffb020]/50 hover:text-[#ffb020] transition-colors truncate"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Global Orbital Map */}
          <section className="hud-panel rounded-md p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe2 className="h-4 w-4 text-[#00f0ff]" />
                <div>
                  <h2 className="font-display text-xs font-semibold uppercase tracking-widest hud-accent-text">
                    Orbital Telemetry · STARK-SAT-07
                  </h2>
                  <p className="font-mono text-[10px] text-slate-400">
                    LAT {satPos.lat.toFixed(1)}° · LON {satPos.lon.toFixed(1)}° · ELEV {satPos.elevationDeg}°
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('briefing');
                  runBriefing(`current news and conditions in ${selectedNode.label}`).catch(() => {});
                }}
                className="inline-flex items-center gap-1.5 rounded border border-[#00f0ff]/40 bg-[#00f0ff]/10 px-3 py-1 text-[11px] font-medium text-[#00f0ff] hover:bg-[#00f0ff]/20"
              >
                <Radio className="h-3 w-3" />
                Scan {selectedNode.label}
              </button>
            </div>

            <div className="overflow-hidden rounded border border-[#00f0ff]/25 bg-[#040810]">
              <svg
                viewBox={`0 0 ${mapWidth} ${mapHeight}`}
                role="img"
                aria-label="Global orbital satellite pass and watch node projection"
                className="h-auto w-full block"
              >
                <defs>
                  <pattern id="orbit-grid" width="32" height="32" patternUnits="userSpaceOnUse">
                    <path
                      d="M 32 0 L 0 0 0 32"
                      fill="none"
                      stroke="rgba(0, 240, 255, 0.08)"
                      strokeWidth="0.7"
                    />
                  </pattern>
                </defs>
                <rect width={mapWidth} height={mapHeight} fill="url(#orbit-grid)" />
                {/* Equator & Tropics */}
                <line x1={0} y1={mapHeight / 2} x2={mapWidth} y2={mapHeight / 2} stroke="rgba(0,240,255,0.2)" strokeDasharray="4 4" />
                <line x1={mapWidth / 2} y1={0} x2={mapWidth / 2} y2={mapHeight} stroke="rgba(0,240,255,0.16)" strokeDasharray="4 4" />

                {/* Satellite ground track (segmented across antimeridian) */}
                {trackSegments.map((pts, idx) => (
                  <polyline
                    key={idx}
                    points={pts}
                    fill="none"
                    stroke="rgba(255, 176, 32, 0.55)"
                    strokeWidth="1.4"
                    strokeDasharray="5 4"
                  />
                ))}

                {/* Global watch nodes */}
                {GLOBAL_WATCH_POINTS.map((node) => {
                  const pt = projectGeoToEquirect(node.lat, node.lon, mapWidth, mapHeight);
                  const isSelected = node.id === selectedNodeId;
                  const labelOffsets: Record<string, { dx: number; dy: number; anchor: 'start' | 'end' }> = {
                    malibu: { dx: 8, dy: 14, anchor: 'start' },
                    nyc: { dx: -8, dy: -9, anchor: 'end' },
                    london: { dx: -8, dy: -8, anchor: 'end' },
                    geneva: { dx: 9, dy: 12, anchor: 'start' },
                    islamabad: { dx: 8, dy: 4, anchor: 'start' },
                    tokyo: { dx: -8, dy: 14, anchor: 'end' },
                  };
                  const offset = labelOffsets[node.id] ?? { dx: 8, dy: 3, anchor: 'start' };
                  return (
                    <g
                      key={node.id}
                      onClick={() => setSelectedNodeId(node.id)}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isSelected ? 9 : 5}
                        fill="rgba(0,240,255,0.14)"
                        stroke={node.status === 'advisory' ? '#ffb020' : '#00f0ff'}
                        strokeWidth={isSelected ? 1.8 : 1}
                      />
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={2.5}
                        fill={node.status === 'advisory' ? '#ffb020' : '#00f0ff'}
                      />
                      <text
                        x={pt.x + offset.dx}
                        y={pt.y + offset.dy}
                        textAnchor={offset.anchor}
                        fill={isSelected ? '#ffffff' : '#cbd5e1'}
                        fontSize="9"
                        fontFamily="monospace"
                      >
                        {node.label}
                      </text>
                    </g>
                  );
                })}

                {/* User live geolocation pin */}
                {userPoint && (
                  <g>
                    <circle cx={userPoint.x} cy={userPoint.y} r={7} fill="none" stroke="#34d399" strokeWidth="1.4" />
                    <circle cx={userPoint.x} cy={userPoint.y} r={2.5} fill="#34d399" />
                    <text x={userPoint.x + 9} y={userPoint.y - 4} fill="#6ee7b7" fontSize="9" fontFamily="monospace">
                      YOU
                    </text>
                  </g>
                )}

                {/* Active satellite marker */}
                <g>
                  <circle cx={satPoint.x} cy={satPoint.y} r={10} fill="rgba(255,176,32,0.15)" stroke="#ffb020" strokeWidth="1.2" />
                  <circle cx={satPoint.x} cy={satPoint.y} r={3} fill="#ffb020" />
                  <text x={Math.min(satPoint.x + 12, mapWidth - 95)} y={Math.max(satPoint.y - 6, 14)} fill="#fcd34d" fontSize="9" fontFamily="monospace">
                    SAT-07
                  </text>
                </g>
              </svg>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {GLOBAL_WATCH_POINTS.map((node) => (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => setSelectedNodeId(node.id)}
                  className={`rounded border px-2 py-1 text-[11px] transition-colors ${
                    node.id === selectedNodeId
                      ? 'border-[#00f0ff]/60 bg-[#00f0ff]/15 text-[#00f0ff]'
                      : 'border-white/10 bg-black/30 text-slate-300 hover:text-white'
                  }`}
                >
                  {node.label}
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
