import { useEffect, useMemo, useState } from 'react';
import {
  Pause,
  Play,
  Radio,
  Satellite,
  Thermometer,
  Zap,
} from 'lucide-react';
import type { PanelId, PanelState } from '../../shared/types';
import { HudPanel } from './HudPanel';

interface DiagnosticsPanelProps {
  state: PanelState;
  onStateChange: (panel: PanelId, next: PanelState) => void;
}

type ProtocolFilter = 'ALL' | 'TCP' | 'TLS' | 'UDP';

interface PacketLog {
  id: number;
  time: string;
  proto: 'TCP' | 'TLS' | 'UDP';
  src: string;
  dst: string;
  bytes: number;
  flag: string;
  ok: boolean;
}

const MAX_POINTS = 28;
const SATELLITE_NODES = ['STARK-SAT-07', 'ORBIT-RELAY-04', 'MALIBU-UPLINK-1'];

function buildSparkPath(values: number[], width: number, height: number, maxVal: number): string {
  if (values.length < 2) return '';
  return values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = height - Math.min(1, Math.max(0, v / maxVal)) * (height - 8) - 4;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

function buildAreaPath(values: number[], width: number, height: number, maxVal: number): string {
  const line = buildSparkPath(values, width, height, maxVal);
  if (!line) return '';
  return `${line} L${width},${height} L0,${height} Z`;
}

function makePacket(id: number, spike: boolean): PacketLog {
  const protos: Array<'TCP' | 'TLS' | 'UDP'> = ['TLS', 'TCP', 'UDP', 'TLS'];
  const proto = protos[id % protos.length];
  const flags =
    proto === 'TLS' ? ['APP_DATA', 'KEY_SYNC', 'HANDSHAKE'] : proto === 'TCP' ? ['ACK', 'PSH+ACK', 'SYN'] : ['STREAM', 'BEACON'];
  const flag = spike && id % 3 === 0 ? 'RETRY_BURST' : flags[id % flags.length];
  const time = new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return {
    id,
    time,
    proto,
    src: `10.7.${(id % 9) + 1}.${(id * 17) % 240 + 10}`,
    dst: proto === 'UDP' ? 'sat-07.stark.local' : 'hud-core.local',
    bytes: spike ? 920 + ((id * 137) % 1400) : 128 + ((id * 97) % 860),
    flag,
    ok: !flag.includes('RETRY'),
  };
}

export function DiagnosticsPanel({ state, onStateChange }: DiagnosticsPanelProps) {
  const [paused, setPaused] = useState(false);
  const [filter, setFilter] = useState<ProtocolFilter>('ALL');
  const [spikeCountdown, setSpikeCountdown] = useState(0);
  const [tickCount, setTickCount] = useState(0);

  const [coreTemps, setCoreTemps] = useState<number[][]>(() => [
    Array.from({ length: MAX_POINTS }, (_, i) => 49 + Math.sin(i * 0.4) * 4),
    Array.from({ length: MAX_POINTS }, (_, i) => 53 + Math.cos(i * 0.35) * 5),
    Array.from({ length: MAX_POINTS }, (_, i) => 46 + Math.sin(i * 0.5 + 1) * 4),
    Array.from({ length: MAX_POINTS }, (_, i) => 51 + Math.cos(i * 0.45 + 2) * 5),
  ]);

  const [throughput, setThroughput] = useState<number[]>(() =>
    Array.from({ length: MAX_POINTS }, (_, i) => 38 + Math.sin(i * 0.45) * 18)
  );

  const [packets, setPackets] = useState<PacketLog[]>(() =>
    Array.from({ length: 8 }, (_, idx) => makePacket(idx + 1, false)).reverse()
  );

  const [satState, setSatState] = useState({
    node: SATELLITE_NODES[0],
    signalDbm: -61,
    latencyMs: 38,
    packetLoss: 0.2,
    elevationDeg: 62,
  });

  useEffect(() => {
    if (paused || state !== 'open') return;
    const timer = window.setInterval(() => {
      setTickCount((prev) => {
        const nextTick = prev + 1;
        const isSpike = spikeCountdown > 0 || nextTick % 11 === 0;

        setCoreTemps((prevCores) =>
          prevCores.map((series, cIdx) => {
            const base = 48 + cIdx * 2.5 + Math.sin(nextTick * 0.5 + cIdx) * 4.5;
            const jitter = ((nextTick * 13 + cIdx * 7) % 7) - 3;
            const spikeBoost = isSpike ? (cIdx % 2 === 0 ? 22 : 16) : 0;
            const temp = Math.min(96, Math.max(38, base + jitter + spikeBoost));
            return [...series.slice(1), Number(temp.toFixed(1))];
          })
        );

        setThroughput((prevTp) => {
          const val = Math.min(
            120,
            Math.max(14, 44 + Math.sin(nextTick * 0.6) * 20 + (isSpike ? 38 : 0) + ((nextTick * 11) % 15))
          );
          return [...prevTp.slice(1), Number(val.toFixed(1))];
        });

        setPackets((prevPkts) => [makePacket(nextTick + 20, isSpike), ...prevPkts].slice(0, 14));

        setSatState({
          node: SATELLITE_NODES[Math.floor(nextTick / 12) % SATELLITE_NODES.length],
          signalDbm: isSpike ? -74 + (nextTick % 4) : -58 - (nextTick % 6),
          latencyMs: isSpike ? 64 + (nextTick % 18) : 34 + (nextTick % 9),
          packetLoss: isSpike ? 1.4 : Number(((nextTick % 4) * 0.1).toFixed(1)),
          elevationDeg: 48 + Math.round(Math.sin(nextTick * 0.15) * 18 + 10),
        });

        return nextTick;
      });
      setSpikeCountdown((c) => Math.max(0, c - 1));
    }, 900);

    return () => window.clearInterval(timer);
  }, [paused, spikeCountdown, state]);

  const filteredPackets = useMemo(
    () => (filter === 'ALL' ? packets : packets.filter((p) => p.proto === filter)),
    [filter, packets]
  );

  const latestTemps = coreTemps.map((s) => s[s.length - 1] ?? 48);
  const peakTemp = Math.max(...latestTemps);
  const latestMbps = throughput[throughput.length - 1] ?? 42;
  const signalQualityPct = Math.min(100, Math.max(20, Math.round(((satState.signalDbm + 100) / 50) * 100)));

  return (
    <HudPanel
      id="diagnostics"
      title="Deep Diagnostics"
      subtitle={paused ? 'Telemetry paused' : 'Live packet, thermal & orbital feed'}
      state={state}
      onStateChange={onStateChange}
      headerExtra={
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSpikeCountdown(3)}
            className="inline-flex items-center gap-1 rounded border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-200 hover:bg-amber-500/20"
            title="Inject simulated thermal and traffic spike"
          >
            <Zap className="h-2.5 w-2.5" />
            Spike
          </button>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? 'Resume diagnostics' : 'Pause diagnostics'}
            className="flex h-6 w-6 items-center justify-center rounded border border-white/15 bg-slate-950/70 hud-accent-text hover:bg-white/10"
          >
            {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {/* CPU Core Thermal Chart */}
        <div className="rounded border border-white/10 bg-slate-950/65 p-3">
          <div className="mb-2 flex items-center justify-between font-mono text-[10px]">
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <Thermometer className="h-3.5 w-3.5 text-amber-300" />
              CPU Core Thermals
            </span>
            <span className={peakTemp >= 78 ? 'font-semibold text-amber-300' : 'hud-accent-text'}>
              Peak {peakTemp.toFixed(1)}°C
            </span>
          </div>

          <svg viewBox="0 0 240 68" className="h-16 w-full overflow-visible" aria-label="CPU core temperature chart">
            <line x1="0" y1="16" x2="240" y2="16" stroke="rgba(255,176,32,0.22)" strokeDasharray="3 3" />
            <path d={buildAreaPath(coreTemps[1], 240, 68, 100)} fill="rgba(255,176,32,0.12)" />
            <path d={buildSparkPath(coreTemps[0], 240, 68, 100)} fill="none" stroke="#00f0ff" strokeWidth="1.6" />
            <path d={buildSparkPath(coreTemps[1], 240, 68, 100)} fill="none" stroke="#ffb020" strokeWidth="1.8" />
            <path d={buildSparkPath(coreTemps[2], 240, 68, 100)} fill="none" stroke="#38bdf8" strokeWidth="1.3" opacity="0.7" />
          </svg>

          <div className="mt-2 grid grid-cols-4 gap-1.5 font-mono text-[10px] tabular-nums">
            {latestTemps.map((t, i) => (
              <div key={i} className="rounded border border-white/10 bg-black/40 px-1.5 py-1 text-center">
                <div className="text-[9px] text-slate-500">C{i}</div>
                <div className={t >= 78 ? 'text-amber-300 font-semibold' : 'text-cyan-200'}>
                  {Math.round(t)}°C
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Network Packet Throughput & Inspection Terminal */}
        <div className="rounded border border-white/10 bg-slate-950/65 p-3 lg:col-span-2">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <Radio className="h-3.5 w-3.5 hud-accent-text" />
              Packet Inspector · {latestMbps.toFixed(1)} Mb/s
            </span>
            <div className="flex items-center gap-1">
              {(['ALL', 'TLS', 'TCP', 'UDP'] as ProtocolFilter[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setFilter(p)}
                  className={`rounded px-1.5 py-0.5 text-[9px] font-medium transition-colors ${
                    filter === p ? 'hud-accent-btn font-semibold' : 'bg-white/5 text-slate-400 hover:text-white'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <svg viewBox="0 0 360 44" className="mb-2 h-11 w-full" aria-label="Network packet throughput sparkline">
            <path d={buildAreaPath(throughput, 360, 44, 125)} fill="rgba(0,240,255,0.14)" />
            <path d={buildSparkPath(throughput, 360, 44, 125)} fill="none" stroke="#00f0ff" strokeWidth="1.8" />
          </svg>

          <div className="max-h-24 space-y-1 overflow-y-auto rounded border border-white/10 bg-[#03060b] p-2 font-mono text-[10px] tabular-nums">
            {filteredPackets.slice(0, 6).map((pkt) => (
              <div key={pkt.id} className="flex items-center justify-between gap-2 text-slate-300">
                <span className="text-slate-500">{pkt.time}</span>
                <span
                  className={
                    pkt.proto === 'TLS'
                      ? 'text-emerald-300'
                      : pkt.proto === 'UDP'
                        ? 'text-amber-300'
                        : 'text-cyan-300'
                  }
                >
                  {pkt.proto}
                </span>
                <span className="truncate flex-1 text-slate-400">
                  {pkt.src} → {pkt.dst}
                </span>
                <span className="text-slate-200">{pkt.bytes}B</span>
                <span className={pkt.ok ? 'text-cyan-200/80' : 'text-amber-300 font-semibold'}>
                  {pkt.flag}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Satellite Uplink Strip */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded border border-white/10 bg-slate-950/65 px-3 py-2 font-mono text-[11px] tabular-nums">
        <div className="flex items-center gap-2">
          <Satellite className="h-3.5 w-3.5 hud-accent-text" />
          <span className="font-semibold text-white">{satState.node}</span>
          <span className="text-emerald-300">LOCKED</span>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[10px] text-slate-300">
          <span>RSSI: <strong className="hud-accent-text">{satState.signalDbm} dBm</strong></span>
          <span>RTT: <strong className="text-white">{satState.latencyMs} ms</strong></span>
          <span>Loss: <strong className={satState.packetLoss > 0.8 ? 'text-amber-300' : 'text-emerald-300'}>{satState.packetLoss}%</strong></span>
          <span>Elev: <strong className="text-white">{satState.elevationDeg}°</strong></span>
          <span className="text-[9px] text-slate-500">SIM #{tickCount}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-slate-400">Uplink</span>
          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full transition-all duration-300 ${
                signalQualityPct < 55 ? 'bg-amber-400' : 'bg-cyan-400'
              }`}
              style={{ width: `${signalQualityPct}%` }}
            />
          </div>
        </div>
      </div>
    </HudPanel>
  );
}
