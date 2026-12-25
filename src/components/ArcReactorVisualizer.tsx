import { useEffect, useRef } from 'react';
import type { HudTheme } from '../../shared/types';

export type ReactorMode = 'idle' | 'listening' | 'thinking' | 'speaking' | 'locked';

interface ArcReactorVisualizerProps {
  mode: ReactorMode;
  audioLevel: number;
  theme: HudTheme;
  size?: number;
  onCoreClick?: () => void;
}

const THEME_RGB: Record<HudTheme, { r: number; g: number; b: number; core: string }> = {
  cyan: { r: 34, g: 211, b: 238, core: 'rgba(235, 252, 255, 0.96)' },
  ironman: { r: 245, g: 158, b: 11, core: 'rgba(255, 244, 214, 0.96)' },
  stealth: { r: 148, g: 163, b: 184, core: 'rgba(241, 245, 249, 0.92)' },
  ultron: { r: 239, g: 68, b: 68, core: 'rgba(255, 224, 224, 0.96)' },
};

export function ArcReactorVisualizer({
  mode,
  audioLevel,
  theme,
  size = 228,
  onCoreClick,
}: ArcReactorVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modeRef = useRef(mode);
  const levelRef = useRef(audioLevel);
  const themeRef = useRef(theme);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    levelRef.current = audioLevel;
  }, [audioLevel]);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    let rafId = 0;
    let phase = 0;

    const render = () => {
      const m = modeRef.current;
      const lvl = levelRef.current;
      const t = themeRef.current;
      const cx = size / 2;
      const cy = size / 2;

      ctx.clearRect(0, 0, size, size);

      const speed =
        m === 'thinking' ? 0.062 : m === 'speaking' ? 0.048 : m === 'listening' ? 0.038 : 0.015;
      phase += speed;

      const syntheticPulse =
        m === 'speaking'
          ? 0.38 + Math.abs(Math.sin(phase * 2.2)) * 0.45
          : m === 'thinking'
            ? 0.28 + Math.abs(Math.sin(phase * 1.9)) * 0.36
            : m === 'listening'
              ? Math.max(0.24, lvl * 1.2)
              : 0.06 + Math.sin(phase * 1.1) * 0.03;

      const accent =
        m === 'locked'
          ? { r: 245, g: 158, b: 11, core: 'rgba(255, 240, 210, 0.95)' }
          : THEME_RGB[t];

      const outerGlow = ctx.createRadialGradient(cx, cy, size * 0.08, cx, cy, size * 0.48);
      outerGlow.addColorStop(0, `rgba(${accent.r}, ${accent.g}, ${accent.b}, ${0.28 + syntheticPulse * 0.24})`);
      outerGlow.addColorStop(0.55, `rgba(${accent.r}, ${accent.g}, ${accent.b}, ${0.08 + syntheticPulse * 0.06})`);
      outerGlow.addColorStop(1, 'rgba(4, 7, 13, 0)');
      ctx.fillStyle = outerGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.48, 0, Math.PI * 2);
      ctx.fill();

      const barCount = 52;
      const baseRadius = size * 0.36;
      for (let i = 0; i < barCount; i += 1) {
        const angle = (i / barCount) * Math.PI * 2 - Math.PI / 2;
        const harmonic =
          Math.sin(angle * 6 + phase * 3.1) * 0.45 +
          Math.cos(angle * 4 - phase * 2.4) * 0.35 +
          0.2;
        const barLen = 3 + Math.max(0.1, Math.abs(harmonic)) * (6 + syntheticPulse * 24);
        const x1 = cx + Math.cos(angle) * baseRadius;
        const y1 = cy + Math.sin(angle) * baseRadius;
        const x2 = cx + Math.cos(angle) * (baseRadius + barLen);
        const y2 = cy + Math.sin(angle) * (baseRadius + barLen);

        ctx.strokeStyle =
          t === 'ironman' && i % 4 === 0
            ? `rgba(239, 68, 68, ${0.42 + syntheticPulse * 0.52})`
            : `rgba(${accent.r}, ${accent.g}, ${accent.b}, ${0.28 + syntheticPulse * 0.62})`;
        ctx.lineWidth = i % 7 === 0 ? 2.4 : 1.3;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(phase * 0.55);
      for (let s = 0; s < 3; s += 1) {
        const start = s * ((Math.PI * 2) / 3) + 0.14;
        const end = start + ((Math.PI * 2) / 3) - 0.36;
        ctx.strokeStyle = `rgba(${accent.r}, ${accent.g}, ${accent.b}, 0.78)`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.295, start, end);
        ctx.stroke();
      }
      ctx.restore();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-phase * 0.42);
      ctx.setLineDash([5, 6]);
      ctx.strokeStyle = `rgba(${accent.r}, ${accent.g}, ${accent.b}, 0.45)`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.245, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      const coreRadius = size * (0.135 + syntheticPulse * 0.025);
      const coreGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, coreRadius * 1.4);
      coreGrad.addColorStop(0, accent.core);
      coreGrad.addColorStop(0.35, `rgba(${accent.r}, ${accent.g}, ${accent.b}, 0.85)`);
      coreGrad.addColorStop(0.75, `rgba(${accent.r}, ${accent.g}, ${accent.b}, 0.18)`);
      coreGrad.addColorStop(1, 'rgba(4, 7, 13, 0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, coreRadius * 1.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(phase * 0.18);
      ctx.strokeStyle = accent.core;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      const triR = size * 0.11;
      for (let v = 0; v < 3; v += 1) {
        const a = (v / 3) * Math.PI * 2 - Math.PI / 2;
        const tx = Math.cos(a) * triR;
        const ty = Math.sin(a) * triR;
        if (v === 0) ctx.moveTo(tx, ty);
        else ctx.lineTo(tx, ty);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [size]);

  const modeLabel: Record<ReactorMode, string> = {
    idle: 'Standby',
    listening: 'Listening',
    thinking: 'Processing',
    speaking: 'Speaking',
    locked: 'Locked',
  };

  return (
    <div className="relative flex flex-col items-center justify-center select-none">
      <button
        type="button"
        onClick={onCoreClick}
        aria-label={mode === 'listening' ? 'Stop voice listening' : 'Activate voice listening'}
        className="group relative rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/80 transition-transform duration-200 hover:scale-[1.02] active:scale-[0.98]"
        style={{ width: size, height: size }}
      >
        <canvas
          ref={canvasRef}
          data-testid="arc-reactor-canvas"
          style={{ width: size, height: size }}
          className="block rounded-full"
        />
        <span className="sr-only">JARVIS Arc Reactor state: {modeLabel[mode]}</span>
      </button>
      <div className="mt-1 flex items-center gap-2 font-mono text-xs tracking-wider hud-accent-text tabular-nums">
        <span className="uppercase">{modeLabel[mode]}</span>
        <span aria-hidden="true" className="opacity-40">·</span>
        <span className="text-slate-400">{Math.round(audioLevel * 100)}% input</span>
      </div>
    </div>
  );
}
