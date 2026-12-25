import { Battery, BatteryCharging, Cpu, Monitor, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import type { PanelId, PanelState, SystemStatsSnapshot } from '../../shared/types';
import { HudPanel } from './HudPanel';

interface SystemMonitorPanelProps {
  stats: SystemStatsSnapshot;
  state: PanelState;
  onStateChange: (panel: PanelId, nextState: PanelState) => void;
  onRefresh: () => void;
}

export function SystemMonitorPanel({
  stats,
  state,
  onStateChange,
  onRefresh,
}: SystemMonitorPanelProps) {
  const batteryText = stats.batterySupported && stats.batteryLevel !== null
    ? `${stats.batteryLevel}%`
    : 'AC Desktop';

  const batteryDetail = stats.batterySupported && stats.batteryLevel !== null
    ? stats.batteryCharging
      ? 'Charging'
      : 'Discharging'
    : 'API Fallback';

  return (
    <HudPanel
      id="system"
      title="System Monitor"
      subtitle="Live browser & hardware telemetry"
      state={state}
      onStateChange={onStateChange}
      headerExtra={
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh system stats"
          className="flex h-7 w-7 items-center justify-center rounded text-slate-400 transition-colors hover:bg-cyan-500/15 hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="border-b border-cyan-400/15 pb-2.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Cpu className="h-3 w-3 text-cyan-400/80" />
            <span>Platform</span>
          </div>
          <p className="mt-1 truncate font-mono text-sm font-semibold text-cyan-100">
            {stats.platform}
          </p>
          <p className="text-[11px] font-mono text-slate-400 tabular-nums">
            {stats.cpuCores !== null ? `${stats.cpuCores} cores` : 'Cores N/A'}
          </p>
        </div>

        <div className="border-b border-cyan-400/15 pb-2.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Monitor className="h-3 w-3 text-cyan-400/80" />
            <span>Memory</span>
          </div>
          <p className="mt-1 font-mono text-sm font-semibold text-cyan-100 tabular-nums">
            {stats.deviceMemoryGb !== null ? `${stats.deviceMemoryGb} GB` : 'Restricted'}
          </p>
          <p className="text-[11px] font-mono text-slate-400 tabular-nums">
            {stats.language}
          </p>
        </div>

        <div className="border-b border-cyan-400/15 pb-2.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            {stats.batteryCharging ? (
              <BatteryCharging className="h-3 w-3 text-emerald-400" />
            ) : (
              <Battery className="h-3 w-3 text-cyan-400/80" />
            )}
            <span>Battery</span>
          </div>
          <p className="mt-1 font-mono text-sm font-semibold text-cyan-100 tabular-nums">
            {batteryText}
          </p>
          <p className="text-[11px] font-mono text-slate-400">{batteryDetail}</p>
        </div>

        <div className="border-b border-cyan-400/15 pb-2.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            {stats.networkOnline ? (
              <Wifi className="h-3 w-3 text-emerald-400" />
            ) : (
              <WifiOff className="h-3 w-3 text-rose-400" />
            )}
            <span>Network</span>
          </div>
          <p
            className={`mt-1 font-mono text-sm font-semibold ${
              stats.networkOnline ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {stats.networkOnline ? 'Online' : 'Offline'}
          </p>
          <p className="text-[11px] font-mono text-slate-400 tabular-nums">
            {stats.connectionType
              ? `${stats.connectionType}${stats.downlinkMbps ? ` · ${stats.downlinkMbps} Mb/s` : ''}`
              : 'Standard Link'}
          </p>
        </div>
      </div>

      {stats.batterySupported && stats.batteryLevel !== null && (
        <div className="mt-3">
          <div className="mb-1 flex items-center justify-between font-mono text-[11px] text-slate-400 tabular-nums">
            <span>Power Cell Charge</span>
            <span className="text-cyan-200">{stats.batteryLevel}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90">
            <div
              className={`h-full transition-all duration-300 ${
                stats.batteryLevel < 20
                  ? 'bg-amber-400'
                  : stats.batteryCharging
                    ? 'bg-emerald-400'
                    : 'bg-cyan-400'
              }`}
              style={{ width: `${stats.batteryLevel}%` }}
            />
          </div>
        </div>
      )}

      <div className="mt-3 flex items-center justify-between font-mono text-[11px] text-slate-400 tabular-nums">
        <span>Resolution: {stats.screenResolution}</span>
        <span>{stats.timezone}</span>
      </div>
    </HudPanel>
  );
}
