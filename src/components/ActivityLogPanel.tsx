import { Trash2 } from 'lucide-react';
import type { LogEntry, PanelId, PanelState } from '../../shared/types';
import { HudPanel } from './HudPanel';

interface ActivityLogPanelProps {
  logs: LogEntry[];
  state: PanelState;
  onStateChange: (panel: PanelId, nextState: PanelState) => void;
  onClearLogs: () => void;
}

function formatLogClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--:--';
  return d.toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function ActivityLogPanel({
  logs,
  state,
  onStateChange,
  onClearLogs,
}: ActivityLogPanelProps) {
  return (
    <HudPanel
      id="log"
      title="Command Log"
      subtitle={`${logs.length} recorded events`}
      state={state}
      onStateChange={onStateChange}
      headerExtra={
        logs.length > 0 && (
          <button
            type="button"
            onClick={onClearLogs}
            aria-label="Clear command log"
            className="flex h-7 w-7 items-center justify-center rounded text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )
      }
    >
      <div className="max-h-56 space-y-2 overflow-y-auto pr-1 font-mono text-[11px]">
        {logs.length === 0 ? (
          <p className="py-5 text-center text-xs text-slate-400 font-sans">
            No commands recorded yet.
          </p>
        ) : (
          logs.map((entry) => (
            <div
              key={entry.id}
              className="border-b border-cyan-400/10 pb-1.5"
            >
              <div className="flex items-center justify-between gap-2 tabular-nums">
                <span
                  className={
                    entry.status === 'error'
                      ? 'text-rose-300'
                      : entry.status === 'warning'
                        ? 'text-amber-300'
                        : 'text-cyan-300'
                  }
                >
                  {entry.intent}
                </span>
                <span className="text-slate-500">{formatLogClock(entry.timestamp)}</span>
              </div>
              <p className="mt-0.5 break-words text-slate-300 font-sans text-[11px]">
                {entry.detail}
              </p>
            </div>
          ))
        )}
      </div>
    </HudPanel>
  );
}
