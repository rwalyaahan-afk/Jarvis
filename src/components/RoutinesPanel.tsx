import { useState, type FormEvent } from 'react';
import { Play, Plus, Trash2 } from 'lucide-react';
import type { HudTheme, PanelId, PanelState, RoutineEntry } from '../../shared/types';
import { HudPanel } from './HudPanel';

interface RoutinesPanelProps {
  routines: RoutineEntry[];
  state: PanelState;
  onStateChange: (panel: PanelId, nextState: PanelState) => void;
  onRunRoutine: (routine: RoutineEntry) => void;
  onAddRoutine: (routine: Omit<RoutineEntry, 'id'>) => void;
  onDeleteRoutine: (id: string) => void;
}

export function RoutinesPanel({
  routines,
  state,
  onStateChange,
  onRunRoutine,
  onAddRoutine,
  onDeleteRoutine,
}: RoutinesPanelProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [appsInput, setAppsInput] = useState('');
  const [theme, setTheme] = useState<HudTheme>('cyan');
  const [pomodoroMins, setPomodoroMins] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const openApps = appsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const parsedMins = Number(pomodoroMins);

    onAddRoutine({
      name: name.trim(),
      description: [
        openApps.length > 0 ? `Opens ${openApps.join(', ')}` : 'Workspace macro',
        `${theme} theme`,
        parsedMins > 0 ? `${parsedMins}m Pomodoro` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      theme,
      openApps,
      openPanels: parsedMins > 0 ? ['timers', 'todos'] : ['apps', 'system'],
      closePanels: [],
      startPomodoroMinutes: parsedMins > 0 ? parsedMins : undefined,
    });

    setName('');
    setAppsInput('');
    setPomodoroMins('');
    setShowCreate(false);
  };

  return (
    <HudPanel
      id="routines"
      title="Routines & Macros"
      subtitle="One-command macros"
      state={state}
      onStateChange={onStateChange}
      headerExtra={
        <button
          type="button"
          onClick={() => setShowCreate((prev) => !prev)}
          aria-label="Create custom routine"
          className="inline-flex h-7 items-center gap-1 rounded border border-white/20 bg-white/5 px-2 text-[11px] font-medium hud-accent-text hover:bg-white/10 whitespace-nowrap shrink-0"
        >
          <Plus className="h-3 w-3" />
          New
        </button>
      }
    >
      {showCreate && (
        <form
          onSubmit={handleSubmit}
          className="mb-3 space-y-2 rounded border border-white/15 bg-slate-950/75 p-3"
        >
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Routine name (e.g. Coding Sprint)"
            className="w-full rounded border border-white/15 bg-slate-900/80 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <input
            type="text"
            value={appsInput}
            onChange={(e) => setAppsInput(e.target.value)}
            placeholder="Apps (comma-separated, e.g. GitHub, Spotify)"
            className="w-full rounded border border-white/15 bg-slate-900/80 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as HudTheme)}
              className="rounded border border-white/15 bg-slate-900/80 px-2 py-1.5 text-xs text-slate-100 focus:outline-none"
            >
              <option value="cyan">Cyan Default</option>
              <option value="ironman">Iron Man Red/Gold</option>
              <option value="stealth">Stealth Dark</option>
            </select>
            <input
              type="number"
              min="0"
              max="120"
              value={pomodoroMins}
              onChange={(e) => setPomodoroMins(e.target.value)}
              placeholder="Pomodoro (min)"
              className="rounded border border-white/15 bg-slate-900/80 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="text-[11px] text-slate-400 hover:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded px-3 py-1 text-[11px] font-semibold hud-accent-btn"
            >
              Save Macro
            </button>
          </div>
        </form>
      )}

      <div className="space-y-2">
        {routines.map((routine) => (
          <div
            key={routine.id}
            className="flex items-start justify-between gap-2 rounded border border-white/10 bg-slate-950/60 p-2.5"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-xs font-semibold hud-accent-text">
                {routine.name}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400 leading-snug">
                {routine.description}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onRunRoutine(routine)}
                aria-label={`Activate ${routine.name}`}
                className="inline-flex h-7 items-center gap-1 rounded px-2.5 text-[11px] font-semibold hud-accent-btn"
              >
                <Play className="h-3 w-3" />
                Run
              </button>
              {!routine.isBuiltIn && (
                <button
                  type="button"
                  onClick={() => onDeleteRoutine(routine.id)}
                  aria-label={`Delete routine ${routine.name}`}
                  className="rounded p-1.5 text-slate-500 hover:bg-rose-500/20 hover:text-rose-300"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </HudPanel>
  );
}
