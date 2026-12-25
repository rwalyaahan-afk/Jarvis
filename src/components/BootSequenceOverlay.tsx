import { useEffect, useState } from 'react';
import { ScanFace, ShieldCheck } from 'lucide-react';

export type AuthMethod = 'face' | 'voice' | 'waveform' | 'fallback';

interface BootSequenceOverlayProps {
  method: AuthMethod;
  onComplete: () => void;
}

function getBootPhases(method: AuthMethod): string[] {
  return [
    method === 'face'
      ? 'Face ID locked — bringing HUD online...'
      : method === 'fallback'
        ? 'Session confirmed — launching HUD...'
        : 'Biometric verified — launching HUD...',
    'All systems online.',
  ];
}

export function BootSequenceOverlay({ method, onComplete }: BootSequenceOverlayProps) {
  const [phaseIdx, setPhaseIdx] = useState(0);
  const phases = getBootPhases(method);

  useEffect(() => {
    const t1 = window.setTimeout(() => setPhaseIdx(1), 280);
    const done = window.setTimeout(() => onComplete(), 620);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(done);
    };
  }, [onComplete]);

  return (
    <div
      data-testid="boot-sequence-overlay"
      onClick={onComplete}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onComplete();
      }}
      className="fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center bg-[#04070D]/92 p-6 backdrop-blur-lg"
    >
      <div className="hud-panel w-full max-w-sm rounded-lg p-6 text-center">
        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-emerald-400/50 bg-emerald-500/15 text-emerald-300">
          {method === 'face' && phaseIdx < 1 ? (
            <ScanFace className="h-5 w-5" />
          ) : (
            <ShieldCheck className="h-5 w-5" />
          )}
        </div>
        <h2 className="font-display text-xl font-semibold tracking-wider text-cyan-100 hud-glow-cyan">
          {phaseIdx === 1 ? 'ALL SYSTEMS ONLINE' : 'LAUNCHING HUD'}
        </h2>
        <p className="mt-1.5 font-mono text-xs text-slate-300">{phases[phaseIdx]}</p>

        <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div className="h-full w-full origin-left bg-cyan-400 transition-transform duration-500" style={{ transform: phaseIdx === 1 ? 'scaleX(1)' : 'scaleX(0.45)' }} />
        </div>
      </div>
    </div>
  );
}
