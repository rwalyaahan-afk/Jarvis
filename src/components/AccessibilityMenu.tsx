import { useEffect, useRef, useState } from 'react';
import { Accessibility, Contrast, Gauge, Keyboard, Volume2, X } from 'lucide-react';
import type { AccessibilityPrefs, FontScale } from '../../shared/threads';

interface AccessibilityMenuProps {
  prefs: AccessibilityPrefs;
  onChange: (next: AccessibilityPrefs) => void;
}

const FONT_SCALES: Array<{ id: FontScale; label: string }> = [
  { id: 'normal', label: 'A' },
  { id: 'large', label: 'A+' },
  { id: 'xlarge', label: 'A++' },
];

export function AccessibilityMenu({ prefs, onChange }: AccessibilityMenuProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const activeCount =
    (prefs.fontScale !== 'normal' ? 1 : 0) +
    (prefs.highContrast ? 1 : 0) +
    (prefs.reducedMotion ? 1 : 0) +
    (!prefs.autoSpeak ? 1 : 0);

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Open accessibility and reading settings"
        title="Accessibility & Display"
        className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
          open || activeCount > 0
            ? 'border-white/35 bg-white/15 hud-accent-text'
            : 'border-white/15 bg-slate-950/70 text-slate-300 hover:bg-white/10'
        }`}
      >
        <Accessibility className="h-3.5 w-3.5" />
        <span className="hidden xl:inline">Access</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Accessibility settings"
          className="absolute right-0 top-full z-50 mt-2 w-72 rounded-md border border-white/30 bg-[#060b14] p-3.5 shadow-[0_18px_48px_rgba(0,0,0,0.85)]"
        >
          <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
            <div>
              <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-white">
                Display & Accessibility
              </h3>
              <p className="text-[11px] text-slate-400">Tuned for daily reading & control</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close accessibility menu"
              className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-3">
            {/* Font Scale */}
            <div>
              <span className="mb-1.5 block font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Text Size
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {FONT_SCALES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={prefs.fontScale === s.id}
                    onClick={() => onChange({ ...prefs, fontScale: s.id })}
                    className={`rounded border py-1.5 text-xs font-semibold transition-colors ${
                      prefs.fontScale === s.id
                        ? 'border-transparent hud-accent-btn'
                        : 'border-white/15 bg-slate-950/70 text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Toggle rows */}
            <button
              type="button"
              role="switch"
              aria-checked={prefs.highContrast}
              onClick={() => onChange({ ...prefs, highContrast: !prefs.highContrast })}
              className="flex w-full items-center justify-between rounded border border-white/15 bg-slate-950/60 px-2.5 py-2 text-left text-xs text-slate-100 hover:bg-white/10"
            >
              <span className="flex items-center gap-2">
                <Contrast className="h-3.5 w-3.5 hud-accent-text" />
                High Contrast
              </span>
              <span className={`font-mono text-[10px] ${prefs.highContrast ? 'text-emerald-300' : 'text-slate-400'}`}>
                {prefs.highContrast ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={prefs.reducedMotion}
              onClick={() => onChange({ ...prefs, reducedMotion: !prefs.reducedMotion })}
              className="flex w-full items-center justify-between rounded border border-white/15 bg-slate-950/60 px-2.5 py-2 text-left text-xs text-slate-100 hover:bg-white/10"
            >
              <span className="flex items-center gap-2">
                <Gauge className="h-3.5 w-3.5 hud-accent-text" />
                Reduced Motion
              </span>
              <span className={`font-mono text-[10px] ${prefs.reducedMotion ? 'text-emerald-300' : 'text-slate-400'}`}>
                {prefs.reducedMotion ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={prefs.autoSpeak}
              onClick={() => onChange({ ...prefs, autoSpeak: !prefs.autoSpeak })}
              className="flex w-full items-center justify-between rounded border border-white/15 bg-slate-950/60 px-2.5 py-2 text-left text-xs text-slate-100 hover:bg-white/10"
            >
              <span className="flex items-center gap-2">
                <Volume2 className="h-3.5 w-3.5 hud-accent-text" />
                Auto-Speak Replies
              </span>
              <span className={`font-mono text-[10px] ${prefs.autoSpeak ? 'text-emerald-300' : 'text-slate-400'}`}>
                {prefs.autoSpeak ? 'ON' : 'OFF'}
              </span>
            </button>

            {/* Shortcuts hint */}
            <div className="border-t border-white/10 pt-2.5">
              <div className="mb-1 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                <Keyboard className="h-3 w-3" />
                Shortcuts
              </div>
              <div className="space-y-1 font-mono text-[10px] text-slate-300">
                <div className="flex justify-between">
                  <span>Command Palette</span>
                  <kbd className="rounded border border-white/15 bg-white/5 px-1">⌘K</kbd>
                </div>
                <div className="flex justify-between">
                  <span>Focus Message Box</span>
                  <kbd className="rounded border border-white/15 bg-white/5 px-1">⌘/</kbd>
                </div>
                <div className="flex justify-between">
                  <span>New Chat Thread</span>
                  <kbd className="rounded border border-white/15 bg-white/5 px-1">⌘⇧N</kbd>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
