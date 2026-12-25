import { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import type { HudTheme } from '../../shared/types';

interface HousePartyOverlayProps {
  onThemeFlash: (theme: HudTheme) => void;
  onComplete: () => void;
}

const SUIT_MARKS = [
  'MARK VII · Tactical Core',
  'MARK XV · Sneaky Stealth',
  'MARK XVII · Heartbreaker',
  'MARK XXXIII · Silver Centurion',
  'MARK XXXVIII · Igor Heavy',
  'MARK XLII · Autonomous Prehensile',
];

export function HousePartyOverlay({ onThemeFlash, onComplete }: HousePartyOverlayProps) {
  const [suitIdx, setSuitIdx] = useState(0);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const cycleThemes: HudTheme[] = ['ironman', 'ultron', 'cyan', 'ironman', 'ultron'];
    let step = 0;

    const interval = window.setInterval(() => {
      step += 1;
      setSuitIdx(step % SUIT_MARKS.length);
      setProgress(Math.min(100, step * 18));
      onThemeFlash(cycleThemes[step % cycleThemes.length]);
    }, 520);

    const finish = window.setTimeout(() => {
      window.clearInterval(interval);
      onComplete();
    }, 3400);

    return () => {
      window.clearInterval(interval);
      window.clearTimeout(finish);
    };
  }, [onComplete, onThemeFlash]);

  return (
    <div
      data-testid="house-party-overlay"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6 backdrop-blur-md"
    >
      <div className="hud-panel w-full max-w-lg rounded-lg p-7 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-amber-400/70 bg-amber-500/20 text-amber-300">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h2 className="font-display text-2xl font-bold tracking-widest text-amber-200 hud-glow-cyan">
          HOUSE PARTY PROTOCOL
        </h2>
        <p className="mt-1 font-mono text-xs text-red-300">
          Autonomous Iron Legion Deployment · 42 Units Online
        </p>

        <div className="mt-5 rounded border border-amber-400/30 bg-slate-950/80 px-4 py-3 font-mono text-xs text-amber-100 tabular-nums">
          Deploying: {SUIT_MARKS[suitIdx]}
        </div>

        <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-slate-900">
          <div
            className="h-full bg-gradient-to-r from-red-500 via-amber-400 to-cyan-400 transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
}
