import type { ReactNode } from 'react';
import { Maximize2, Minus, X } from 'lucide-react';
import type { PanelId, PanelState } from '../../shared/types';

interface HudPanelProps {
  id: PanelId;
  title: string;
  subtitle?: string;
  state: PanelState;
  onStateChange: (panel: PanelId, nextState: PanelState) => void;
  headerExtra?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function HudPanel({
  id,
  title,
  subtitle,
  state,
  onStateChange,
  headerExtra,
  children,
  className = '',
}: HudPanelProps) {
  if (state === 'closed') {
    return null;
  }

  const isMinimized = state === 'minimized';

  return (
    <section
      data-testid={`panel-${id}`}
      data-panel-state={state}
      aria-label={title}
      className={`hud-panel flex flex-col rounded-md ${className}`}
    >
      <header className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="truncate font-display text-sm font-semibold tracking-wide hud-accent-text">
            {title}
          </h2>
          {subtitle && !isMinimized && (
            <p className="truncate text-[11px] text-slate-400">{subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {headerExtra}
          <button
            type="button"
            onClick={() => onStateChange(id, isMinimized ? 'open' : 'minimized')}
            aria-label={`${isMinimized ? 'Restore' : 'Minimize'} ${title}`}
            className="flex h-7 w-7 items-center justify-center rounded text-slate-400 transition-colors hover:bg-cyan-500/15 hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400"
          >
            {isMinimized ? (
              <Maximize2 className="h-3.5 w-3.5" />
            ) : (
              <Minus className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onStateChange(id, 'closed')}
            aria-label={`Close ${title}`}
            className="flex h-7 w-7 items-center justify-center rounded text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-rose-400"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {!isMinimized && <div className="flex-1 p-4">{children}</div>}
    </section>
  );
}
