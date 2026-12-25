export interface CitationSource {
  url: string;
  title?: string;
}

export type PowerSubsystemId =
  | 'repulsors'
  | 'thrusters'
  | 'shields'
  | 'lifeSupport'
  | 'aiCore';

export type PowerAllocation = Record<PowerSubsystemId, number>;

export type PowerPresetId = 'balanced' | 'combat' | 'flight' | 'stealth';

export interface PowerPreset {
  id: PowerPresetId;
  label: string;
  description: string;
  allocation: PowerAllocation;
}

export const POWER_SUBSYSTEM_LABELS: Record<PowerSubsystemId, string> = {
  repulsors: 'Repulsors',
  thrusters: 'Thrusters',
  shields: 'Shields',
  lifeSupport: 'Life Support',
  aiCore: 'AI Core',
};

export const POWER_PRESETS: PowerPreset[] = [
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'Standard Mark VIII patrol draw across all primary rails.',
    allocation: {
      repulsors: 20,
      thrusters: 25,
      shields: 20,
      lifeSupport: 15,
      aiCore: 20,
    },
  },
  {
    id: 'combat',
    label: 'Combat',
    description: 'Max output to repulsors and kinetic shielding for engagement.',
    allocation: {
      repulsors: 38,
      thrusters: 14,
      shields: 30,
      lifeSupport: 8,
      aiCore: 10,
    },
  },
  {
    id: 'flight',
    label: 'Flight',
    description: 'High-altitude Mach vectoring with minimal offensive reserve.',
    allocation: {
      repulsors: 8,
      thrusters: 48,
      shields: 16,
      lifeSupport: 16,
      aiCore: 12,
    },
  },
  {
    id: 'stealth',
    label: 'Stealth',
    description: 'Low-EM thermal dampening with heightened sensor AI processing.',
    allocation: {
      repulsors: 5,
      thrusters: 15,
      shields: 15,
      lifeSupport: 20,
      aiCore: 45,
    },
  },
];

const SUBSYSTEM_ORDER: PowerSubsystemId[] = [
  'repulsors',
  'thrusters',
  'shields',
  'lifeSupport',
  'aiCore',
];

/**
 * Updates one subsystem percentage (0..100) and proportionally rebalances the
 * remaining subsystems so total reactor draw always equals exactly 100%.
 */
export function rebalancePowerAllocation(
  current: PowerAllocation,
  target: PowerSubsystemId,
  rawValue: number
): PowerAllocation {
  const clamped = Math.max(0, Math.min(100, Math.round(rawValue)));
  const remaining = 100 - clamped;
  const others = SUBSYSTEM_ORDER.filter((id) => id !== target);

  const othersTotal = others.reduce((sum, id) => sum + Math.max(0, current[id]), 0);
  const next: PowerAllocation = { ...current, [target]: clamped };

  if (remaining === 0) {
    for (const id of others) next[id] = 0;
    return next;
  }

  if (othersTotal === 0) {
    const share = Math.floor(remaining / others.length);
    let leftover = remaining - share * others.length;
    for (const id of others) {
      next[id] = share + (leftover > 0 ? 1 : 0);
      if (leftover > 0) leftover -= 1;
    }
    return next;
  }

  const rawShares = others.map((id) => {
    const exact = (Math.max(0, current[id]) / othersTotal) * remaining;
    return {
      id,
      floor: Math.floor(exact),
      frac: exact - Math.floor(exact),
    };
  });

  let allocated = rawShares.reduce((sum, item) => sum + item.floor, 0);
  let leftover = remaining - allocated;

  rawShares.sort((a, b) => b.frac - a.frac);
  for (let i = 0; i < rawShares.length; i += 1) {
    const add = leftover > 0 ? 1 : 0;
    next[rawShares[i].id] = rawShares[i].floor + add;
    if (leftover > 0) leftover -= 1;
    allocated += add;
  }

  return next;
}

export function sanitizeCitationSources(
  raw: Array<{ url?: string; title?: string }>
): CitationSource[] {
  const seen = new Set<string>();
  const clean: CitationSource[] = [];
  for (const item of raw) {
    const candidate = typeof item?.url === 'string' ? item.url.trim() : '';
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
      const normalized = parsed.toString();
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      const title =
        typeof item.title === 'string' && item.title.trim()
          ? item.title.trim().slice(0, 90)
          : parsed.hostname.replace(/^www\./, '');
      clean.push({ url: normalized, title });
      if (clean.length >= 10) break;
    } catch {
      // Ignore malformed URLs returned from upstream annotations.
    }
  }
  return clean;
}

export interface OrbitalMarker {
  id: string;
  label: string;
  lat: number;
  lon: number;
  status: 'nominal' | 'advisory' | 'active';
}

export function projectGeoToEquirect(
  lat: number,
  lon: number,
  width: number,
  height: number
): { x: number; y: number } {
  const clampedLat = Math.max(-90, Math.min(90, lat));
  const clampedLon = Math.max(-180, Math.min(180, lon));
  return {
    x: ((clampedLon + 180) / 360) * width,
    y: ((90 - clampedLat) / 180) * height,
  };
}

export function computeSatellitePass(
  phaseSeconds: number,
  inclinationDeg = 51.6
): { lat: number; lon: number; elevationDeg: number } {
  // Deterministic LEO ground track approximation (~92 min orbital period sped up for HUD).
  const angularSpeed = (2 * Math.PI) / 96;
  const theta = phaseSeconds * angularSpeed;
  const lat = Math.sin(theta) * inclinationDeg;
  const rawLon = ((phaseSeconds * 5.2 - 140) % 360 + 540) % 360 - 180;
  const elevationDeg = Math.round(28 + 52 * Math.abs(Math.cos(theta * 0.65)));
  return {
    lat: Number(lat.toFixed(2)),
    lon: Number(rawLon.toFixed(2)),
    elevationDeg,
  };
}

export const GLOBAL_WATCH_POINTS: OrbitalMarker[] = [
  { id: 'malibu', label: 'Malibu Workshop', lat: 34.03, lon: -118.78, status: 'active' },
  { id: 'nyc', label: 'Stark Tower NY', lat: 40.75, lon: -73.98, status: 'nominal' },
  { id: 'london', label: 'London Relay', lat: 51.51, lon: -0.13, status: 'nominal' },
  { id: 'tokyo', label: 'Tokyo Node', lat: 35.68, lon: 139.77, status: 'nominal' },
  { id: 'islamabad', label: 'Islamabad Uplink', lat: 33.68, lon: 73.05, status: 'nominal' },
  { id: 'geneva', label: 'Geneva Collider', lat: 46.23, lon: 6.05, status: 'advisory' },
];

export interface TacticalProtocol {
  id: string;
  label: string;
  subtitle: string;
  theme?: 'cyan' | 'ironman' | 'stealth' | 'ultron';
  powerPreset?: PowerPresetId;
  actionType: 'morning_briefing' | 'combat_ready' | 'stealth_lock' | 'clean_slate' | 'house_party' | 'deep_work';
}

export const TACTICAL_PROTOCOLS: TacticalProtocol[] = [
  {
    id: 'morning',
    label: 'Morning Protocol',
    subtitle: 'Weather, open tasks & live web briefing',
    theme: 'cyan',
    powerPreset: 'balanced',
    actionType: 'morning_briefing',
  },
  {
    id: 'combat',
    label: 'Combat Ready',
    subtitle: 'Iron Man HUD · Repulsors 38% · Shields 30%',
    theme: 'ironman',
    powerPreset: 'combat',
    actionType: 'combat_ready',
  },
  {
    id: 'stealth',
    label: 'Stealth Lock',
    subtitle: 'Low-EM dark theme · AI Core 45%',
    theme: 'stealth',
    powerPreset: 'stealth',
    actionType: 'stealth_lock',
  },
  {
    id: 'deep_work',
    label: 'Deep Work Fortress',
    subtitle: '25m Pomodoro · trim HUD noise',
    theme: 'cyan',
    powerPreset: 'stealth',
    actionType: 'deep_work',
  },
  {
    id: 'clean_slate',
    label: 'Clean Slate',
    subtitle: 'Clear active chat draft & minimize clutter',
    theme: 'cyan',
    powerPreset: 'balanced',
    actionType: 'clean_slate',
  },
  {
    id: 'house_party',
    label: 'House Party',
    subtitle: 'Deploy full Mark VII–XLII showcase sequence',
    theme: 'ironman',
    powerPreset: 'combat',
    actionType: 'house_party',
  },
];

export interface StrategicPlanResult {
  verdict: string;
  confidence: string;
  steps: Array<{ title: string; detail: string; priority: 'high' | 'medium' | 'low' }>;
  risks: Array<{ risk: string; severity: 'high' | 'medium' | 'low'; mitigation: string }>;
  thoughtSummary?: string;
}

export interface BriefingResult {
  headline: string;
  summary: string;
  bullets: string[];
  sources: CitationSource[];
  topic: string;
  generatedAt: string;
}

export interface CodeLabResult {
  summary: string;
  issues: string[];
  complexity: string;
  code: string;
  language: string;
  canPreviewHtml: boolean;
}
