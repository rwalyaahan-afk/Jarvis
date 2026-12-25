export type QuickActionKind = 'protocol' | 'workspace' | 'prompt' | 'utility';

export type QuickActionAccent = 'cyan' | 'amber' | 'emerald' | 'rose';

export interface QuickActionItem {
  id: string;
  label: string;
  kind: QuickActionKind;
  target: string;
  accent: QuickActionAccent;
  icon:
    | 'sun'
    | 'shield'
    | 'eye_off'
    | 'timer'
    | 'sparkles'
    | 'flame'
    | 'radio'
    | 'wrench'
    | 'globe'
    | 'command'
    | 'activity'
    | 'zap';
  isCustom?: boolean;
}

export const QUICK_ACTION_CATALOG: QuickActionItem[] = [
  {
    id: 'proto-morning',
    label: 'Morning Brief',
    kind: 'protocol',
    target: 'morning',
    accent: 'cyan',
    icon: 'sun',
  },
  {
    id: 'proto-combat',
    label: 'Combat Ready',
    kind: 'protocol',
    target: 'combat',
    accent: 'amber',
    icon: 'shield',
  },
  {
    id: 'proto-stealth',
    label: 'Stealth Lock',
    kind: 'protocol',
    target: 'stealth',
    accent: 'emerald',
    icon: 'eye_off',
  },
  {
    id: 'proto-deep_work',
    label: 'Deep Work',
    kind: 'protocol',
    target: 'deep_work',
    accent: 'cyan',
    icon: 'timer',
  },
  {
    id: 'proto-clean_slate',
    label: 'Clean Slate',
    kind: 'protocol',
    target: 'clean_slate',
    accent: 'cyan',
    icon: 'sparkles',
  },
  {
    id: 'proto-house_party',
    label: 'House Party',
    kind: 'protocol',
    target: 'house_party',
    accent: 'rose',
    icon: 'flame',
  },
  {
    id: 'ws-intel',
    label: 'Intel Hub',
    kind: 'workspace',
    target: 'intel',
    accent: 'cyan',
    icon: 'radio',
  },
  {
    id: 'ws-workshop',
    label: 'Workshop',
    kind: 'workspace',
    target: 'workshop',
    accent: 'amber',
    icon: 'wrench',
  },
  {
    id: 'util-web',
    label: 'Live Web',
    kind: 'utility',
    target: 'toggle_web',
    accent: 'emerald',
    icon: 'globe',
  },
  {
    id: 'util-palette',
    label: 'Cmd Palette',
    kind: 'utility',
    target: 'open_palette',
    accent: 'cyan',
    icon: 'command',
  },
  {
    id: 'prompt-status',
    label: 'Status Report',
    kind: 'prompt',
    target: 'Give me a crisp status report on my time, weather, and open tasks.',
    accent: 'cyan',
    icon: 'activity',
  },
];

export const DEFAULT_QUICK_ACTION_IDS: string[] = [
  'proto-morning',
  'proto-combat',
  'proto-stealth',
  'proto-deep_work',
];

export function getDefaultQuickActions(): QuickActionItem[] {
  return DEFAULT_QUICK_ACTION_IDS.map((id) =>
    QUICK_ACTION_CATALOG.find((item) => item.id === id)
  ).filter((item): item is QuickActionItem => Boolean(item));
}

export function sanitizeQuickActions(raw: unknown): QuickActionItem[] {
  if (!Array.isArray(raw)) return getDefaultQuickActions();
  const validKinds = new Set<QuickActionKind>(['protocol', 'workspace', 'prompt', 'utility']);
  const validAccents = new Set<QuickActionAccent>(['cyan', 'amber', 'emerald', 'rose']);
  const seen = new Set<string>();
  const cleaned: QuickActionItem[] = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Partial<QuickActionItem>;
    const id = typeof item.id === 'string' ? item.id.trim().slice(0, 60) : '';
    const label = typeof item.label === 'string' ? item.label.trim().slice(0, 28) : '';
    const target = typeof item.target === 'string' ? item.target.trim().slice(0, 280) : '';
    if (!id || !label || !target || seen.has(id)) continue;
    if (!item.kind || !validKinds.has(item.kind)) continue;
    seen.add(id);
    cleaned.push({
      id,
      label,
      kind: item.kind,
      target,
      accent: item.accent && validAccents.has(item.accent) ? item.accent : 'cyan',
      icon: item.icon ?? 'zap',
      isCustom: Boolean(item.isCustom),
    });
    if (cleaned.length >= 10) break;
  }

  return cleaned.length > 0 ? cleaned : getDefaultQuickActions();
}

export function togglePinnedQuickAction(
  current: QuickActionItem[],
  item: QuickActionItem,
  maxItems = 8
): QuickActionItem[] {
  const exists = current.some((a) => a.id === item.id);
  if (exists) {
    if (current.length <= 1) return current;
    return current.filter((a) => a.id !== item.id);
  }
  if (current.length >= maxItems) return current;
  return [...current, item];
}

export function moveQuickAction(
  current: QuickActionItem[],
  id: string,
  direction: -1 | 1
): QuickActionItem[] {
  const idx = current.findIndex((a) => a.id === id);
  if (idx < 0) return current;
  const nextIdx = idx + direction;
  if (nextIdx < 0 || nextIdx >= current.length) return current;
  const copy = [...current];
  const [moved] = copy.splice(idx, 1);
  copy.splice(nextIdx, 0, moved);
  return copy;
}

export function createCustomPromptAction(
  label: string,
  prompt: string,
  accent: QuickActionAccent = 'cyan'
): QuickActionItem | null {
  const cleanLabel = label.trim().slice(0, 24);
  const cleanPrompt = prompt.trim().slice(0, 260);
  if (!cleanLabel || !cleanPrompt) return null;
  const slug = cleanLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return {
    id: `custom_${slug || 'cmd'}_${Date.now().toString(36)}`,
    label: cleanLabel,
    kind: 'prompt',
    target: cleanPrompt,
    accent,
    icon: 'zap',
    isCustom: true,
  };
}
