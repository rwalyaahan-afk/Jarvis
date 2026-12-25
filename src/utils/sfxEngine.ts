export type HudSfxType =
  | 'unlock'
  | 'ping'
  | 'click'
  | 'hover'
  | 'alert'
  | 'timer'
  | 'panel_open'
  | 'panel_close'
  | 'command'
  | 'confirm'
  | 'protocol'
  | 'voice_start'
  | 'voice_stop'
  | 'voice_wake'
  | 'house_party';

export type SfxVolumeLevel = 'low' | 'medium' | 'high';

const VOLUME_SCALE: Record<SfxVolumeLevel, number> = {
  low: 0.55,
  medium: 1.0,
  high: 1.45,
};

let sharedCtx: AudioContext | null = null;
let sfxGlobalEnabled = true;
let sfxVolumeLevel: SfxVolumeLevel = 'medium';
const lastPlayedAt = new Map<string, number>();

export function configureSfxEngine(options: { enabled?: boolean; volume?: SfxVolumeLevel }): void {
  if (typeof options.enabled === 'boolean') sfxGlobalEnabled = options.enabled;
  if (options.volume) sfxVolumeLevel = options.volume;
}

export function getSfxConfig(): { enabled: boolean; volume: SfxVolumeLevel } {
  return { enabled: sfxGlobalEnabled, volume: sfxVolumeLevel };
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedCtx || sharedCtx.state === 'closed') {
    sharedCtx = new AudioCtx();
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

interface ToneSpec {
  freq: number;
  endFreq?: number;
  offset: number;
  duration: number;
  type: OscillatorType;
  gain: number;
}

function buildToneSpecs(type: HudSfxType): ToneSpec[] {
  switch (type) {
    case 'hover':
      return [{ freq: 1420, endFreq: 1620, offset: 0, duration: 0.032, type: 'sine', gain: 0.012 }];
    case 'click':
      return [
        { freq: 920, endFreq: 1180, offset: 0, duration: 0.042, type: 'triangle', gain: 0.022 },
        { freq: 1840, offset: 0.012, duration: 0.024, type: 'sine', gain: 0.008 },
      ];
    case 'ping':
      return [
        { freq: 780, endFreq: 860, offset: 0, duration: 0.09, type: 'sine', gain: 0.032 },
        { freq: 1046, offset: 0.055, duration: 0.14, type: 'sine', gain: 0.026 },
      ];
    case 'command':
      return [
        { freq: 680, offset: 0, duration: 0.075, type: 'sine', gain: 0.03 },
        { freq: 920, endFreq: 1040, offset: 0.06, duration: 0.12, type: 'triangle', gain: 0.026 },
      ];
    case 'confirm':
      return [
        { freq: 587.33, offset: 0, duration: 0.09, type: 'sine', gain: 0.03 },
        { freq: 880, offset: 0.065, duration: 0.11, type: 'sine', gain: 0.03 },
        { freq: 1174.66, offset: 0.13, duration: 0.18, type: 'triangle', gain: 0.026 },
      ];
    case 'protocol':
      return [
        { freq: 240, endFreq: 520, offset: 0, duration: 0.22, type: 'triangle', gain: 0.036 },
        { freq: 523.25, offset: 0.08, duration: 0.16, type: 'sine', gain: 0.032 },
        { freq: 783.99, offset: 0.15, duration: 0.2, type: 'sine', gain: 0.03 },
        { freq: 1046.5, endFreq: 1120, offset: 0.22, duration: 0.26, type: 'sine', gain: 0.026 },
      ];
    case 'voice_start':
      return [
        { freq: 440, endFreq: 740, offset: 0, duration: 0.11, type: 'sine', gain: 0.036 },
        { freq: 880, endFreq: 1180, offset: 0.06, duration: 0.14, type: 'sine', gain: 0.028 },
      ];
    case 'voice_stop':
      return [
        { freq: 860, endFreq: 540, offset: 0, duration: 0.11, type: 'sine', gain: 0.03 },
        { freq: 520, endFreq: 340, offset: 0.06, duration: 0.12, type: 'triangle', gain: 0.022 },
      ];
    case 'voice_wake':
      return [
        { freq: 659.25, offset: 0, duration: 0.08, type: 'sine', gain: 0.038 },
        { freq: 987.77, offset: 0.075, duration: 0.12, type: 'sine', gain: 0.036 },
        { freq: 1318.5, offset: 0.15, duration: 0.2, type: 'triangle', gain: 0.028 },
      ];
    case 'panel_open':
      return [
        { freq: 420, endFreq: 760, offset: 0, duration: 0.12, type: 'sine', gain: 0.028 },
        { freq: 840, offset: 0.055, duration: 0.1, type: 'sine', gain: 0.018 },
      ];
    case 'panel_close':
      return [{ freq: 640, endFreq: 360, offset: 0, duration: 0.12, type: 'sine', gain: 0.025 }];
    case 'unlock':
      return [
        { freq: 440, offset: 0, duration: 0.11, type: 'sine', gain: 0.032 },
        { freq: 554.37, offset: 0.075, duration: 0.13, type: 'sine', gain: 0.032 },
        { freq: 659.25, offset: 0.15, duration: 0.16, type: 'sine', gain: 0.032 },
        { freq: 880, offset: 0.23, duration: 0.28, type: 'triangle', gain: 0.028 },
      ];
    case 'timer':
      return [
        { freq: 880, offset: 0, duration: 0.11, type: 'triangle', gain: 0.04 },
        { freq: 1174.66, offset: 0.12, duration: 0.11, type: 'triangle', gain: 0.04 },
        { freq: 880, offset: 0.26, duration: 0.11, type: 'triangle', gain: 0.04 },
        { freq: 1174.66, offset: 0.38, duration: 0.18, type: 'triangle', gain: 0.04 },
      ];
    case 'alert':
      return [
        { freq: 340, endFreq: 280, offset: 0, duration: 0.12, type: 'sawtooth', gain: 0.018 },
        { freq: 290, endFreq: 230, offset: 0.11, duration: 0.14, type: 'sawtooth', gain: 0.016 },
      ];
    case 'house_party':
      return [
        { freq: 220, endFreq: 330, offset: 0, duration: 0.18, type: 'sawtooth', gain: 0.028 },
        { freq: 329.63, offset: 0.09, duration: 0.18, type: 'triangle', gain: 0.03 },
        { freq: 440, offset: 0.18, duration: 0.2, type: 'triangle', gain: 0.032 },
        { freq: 659.25, offset: 0.27, duration: 0.24, type: 'sine', gain: 0.03 },
        { freq: 880, endFreq: 960, offset: 0.36, duration: 0.32, type: 'sine', gain: 0.03 },
      ];
  }
}

export function playHudChime(type: HudSfxType = 'ping', enabledOverride?: boolean): void {
  const isEnabled = typeof enabledOverride === 'boolean' ? enabledOverride : sfxGlobalEnabled;
  if (!isEnabled) return;

  const nowMs = performance.now();
  const minGap = type === 'hover' ? 75 : type === 'click' ? 40 : 25;
  const last = lastPlayedAt.get(type) ?? 0;
  if (nowMs - last < minGap) return;
  lastPlayedAt.set(type, nowMs);

  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = type === 'hover' || type === 'click' ? 3600 : 2800;
    filter.Q.value = 1.2;
    filter.connect(ctx.destination);

    const scale = VOLUME_SCALE[sfxVolumeLevel] ?? 1;
    const baseTime = ctx.currentTime;
    const tones = buildToneSpecs(type);

    for (const tone of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = baseTime + tone.offset;
      const peak = Math.max(0.0005, Math.min(0.11, tone.gain * scale));

      osc.type = tone.type;
      osc.frequency.setValueAtTime(tone.freq, start);
      if (tone.endFreq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, tone.endFreq), start + tone.duration);
      }

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + Math.min(0.015, tone.duration * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, start + tone.duration);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(start);
      osc.stop(start + tone.duration + 0.02);
    }
  } catch {
    // Ignore autoplay restrictions before first user gesture.
  }
}
