import { useState, type FormEvent } from 'react';
import { Pause, Play, RotateCcw, Timer } from 'lucide-react';
import type { PanelId, PanelState } from '../../shared/types';
import { HudPanel } from './HudPanel';

export interface ActiveTimerState {
  label: string;
  mode: 'timer' | 'pomodoro';
  totalSeconds: number;
  remainingSeconds: number;
  running: boolean;
}

interface TimersPanelProps {
  timer: ActiveTimerState;
  state: PanelState;
  onStateChange: (panel: PanelId, nextState: PanelState) => void;
  onStartPreset: (label: string, seconds: number, mode: 'timer' | 'pomodoro') => void;
  onToggleRun: () => void;
  onReset: () => void;
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function TimersPanel({
  timer,
  state,
  onStateChange,
  onStartPreset,
  onToggleRun,
  onReset,
}: TimersPanelProps) {
  const [customMinutes, setCustomMinutes] = useState('5');

  const pct =
    timer.totalSeconds > 0
      ? Math.max(0, Math.min(100, (timer.remainingSeconds / timer.totalSeconds) * 100))
      : 0;

  const handleCustomSubmit = (e: FormEvent) => {
    e.preventDefault();
    const mins = Number(customMinutes);
    if (!Number.isFinite(mins) || mins <= 0) return;
    onStartPreset(`${mins}m Timer`, Math.round(mins * 60), 'timer');
  };

  return (
    <HudPanel
      id="timers"
      title="Timers & Pomodoro"
      subtitle={timer.label}
      state={state}
      onStateChange={onStateChange}
    >
      <div className="flex flex-col items-center border-b border-white/10 pb-3">
        <div className="flex items-center gap-2 font-mono text-3xl font-semibold hud-accent-text hud-glow-cyan tabular-nums">
          <Timer className="h-5 w-5 opacity-75" />
          <span data-testid="timer-display">{formatClock(timer.remainingSeconds)}</span>
        </div>
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90">
          <div
            className="h-full transition-all duration-300"
            style={{
              width: `${pct}%`,
              backgroundColor: 'var(--hud-accent)',
            }}
          />
        </div>
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleRun}
            disabled={timer.remainingSeconds <= 0}
            className="inline-flex items-center gap-1.5 rounded px-3.5 py-1.5 text-xs font-semibold hud-accent-btn disabled:opacity-45"
          >
            {timer.running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {timer.running ? 'Pause' : 'Start'}
          </button>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 rounded border border-white/15 bg-slate-950/60 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => onStartPreset('Pomodoro Focus', 25 * 60, 'pomodoro')}
          className="rounded border border-white/15 bg-slate-950/60 py-1.5 text-[11px] text-slate-200 hover:border-white/35"
        >
          25m Focus
        </button>
        <button
          type="button"
          onClick={() => onStartPreset('Short Break', 5 * 60, 'timer')}
          className="rounded border border-white/15 bg-slate-950/60 py-1.5 text-[11px] text-slate-200 hover:border-white/35"
        >
          5m Break
        </button>
        <button
          type="button"
          onClick={() => onStartPreset('Long Break', 15 * 60, 'timer')}
          className="rounded border border-white/15 bg-slate-950/60 py-1.5 text-[11px] text-slate-200 hover:border-white/35"
        >
          15m Break
        </button>
      </div>

      <form onSubmit={handleCustomSubmit} className="mt-3 flex items-center gap-2">
        <label htmlFor="custom-timer-mins" className="sr-only">
          Custom timer minutes
        </label>
        <input
          id="custom-timer-mins"
          type="number"
          min="1"
          max="180"
          value={customMinutes}
          onChange={(e) => setCustomMinutes(e.target.value)}
          placeholder="Minutes"
          className="w-20 rounded border border-white/15 bg-slate-950/75 px-2.5 py-1.5 font-mono text-xs text-slate-100 tabular-nums focus:outline-none"
        />
        <button
          type="submit"
          className="flex-1 rounded border border-white/20 bg-white/10 py-1.5 text-xs font-medium text-slate-100 hover:bg-white/15"
        >
          Set Timer (min)
        </button>
      </form>
    </HudPanel>
  );
}
