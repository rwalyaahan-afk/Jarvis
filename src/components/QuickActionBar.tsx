import { useState } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Command,
  EyeOff,
  Flame,
  Globe,
  Plus,
  Radio,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Timer,
  Trash2,
  Volume2,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  QUICK_ACTION_CATALOG,
  createCustomPromptAction,
  getDefaultQuickActions,
  moveQuickAction,
  togglePinnedQuickAction,
  type QuickActionAccent,
  type QuickActionItem,
} from '../../shared/quickActions';
import { playHudChime, type SfxVolumeLevel } from '../utils/sfxEngine';

interface QuickActionBarProps {
  actions: QuickActionItem[];
  sfxEnabled: boolean;
  sfxVolume: SfxVolumeLevel;
  webSearchEnabled: boolean;
  onExecute: (action: QuickActionItem) => void;
  onChangeActions: (next: QuickActionItem[]) => void;
  onChangeSfxVolume: (level: SfxVolumeLevel) => void;
}

const ACCENT_STYLES: Record<QuickActionAccent, string> = {
  cyan: 'border-[#00f0ff]/35 bg-[#00f0ff]/8 text-[#9cf7ff] hover:border-[#00f0ff]/75 hover:bg-[#00f0ff]/16',
  amber:
    'border-[#ffb020]/35 bg-[#ffb020]/8 text-[#ffd580] hover:border-[#ffb020]/75 hover:bg-[#ffb020]/16',
  emerald:
    'border-emerald-400/35 bg-emerald-500/8 text-emerald-200 hover:border-emerald-400/75 hover:bg-emerald-500/16',
  rose: 'border-rose-400/35 bg-rose-500/8 text-rose-200 hover:border-rose-400/75 hover:bg-rose-500/16',
};

function renderActionIcon(icon: QuickActionItem['icon']) {
  const cls = 'h-3.5 w-3.5 shrink-0';
  switch (icon) {
    case 'sun':
      return <Sun className={cls} />;
    case 'shield':
      return <Shield className={cls} />;
    case 'eye_off':
      return <EyeOff className={cls} />;
    case 'timer':
      return <Timer className={cls} />;
    case 'sparkles':
      return <Sparkles className={cls} />;
    case 'flame':
      return <Flame className={cls} />;
    case 'radio':
      return <Radio className={cls} />;
    case 'wrench':
      return <Wrench className={cls} />;
    case 'globe':
      return <Globe className={cls} />;
    case 'command':
      return <Command className={cls} />;
    case 'activity':
      return <Activity className={cls} />;
    default:
      return <Zap className={cls} />;
  }
}

export function QuickActionBar({
  actions,
  sfxEnabled,
  sfxVolume,
  webSearchEnabled,
  onExecute,
  onChangeActions,
  onChangeSfxVolume,
}: QuickActionBarProps) {
  const [editing, setEditing] = useState(false);
  const [customLabel, setCustomLabel] = useState('');
  const [customPrompt, setCustomPrompt] = useState('');
  const [customAccent, setCustomAccent] = useState<QuickActionAccent>('cyan');
  const [customError, setCustomError] = useState('');

  const handleAddCustom = () => {
    const created = createCustomPromptAction(customLabel, customPrompt, customAccent);
    if (!created) {
      setCustomError('Enter both a button label and a command prompt.');
      playHudChime('alert', sfxEnabled);
      return;
    }
    if (actions.length >= 8) {
      setCustomError('Unpin an action first (maximum 8 quick actions).');
      playHudChime('alert', sfxEnabled);
      return;
    }
    onChangeActions([...actions, created]);
    setCustomLabel('');
    setCustomPrompt('');
    setCustomError('');
    playHudChime('confirm', sfxEnabled);
  };

  return (
    <div className="mt-3 w-full border-t border-white/10 pt-3">
      {/* Instant Execution Bar */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {actions.map((action) => {
          const isWebActive = action.id === 'util-web' && webSearchEnabled;
          return (
            <button
              key={action.id}
              type="button"
              data-sfx="custom"
              onClick={() => onExecute(action)}
              title={
                action.kind === 'prompt'
                  ? action.target
                  : `Execute ${action.label}`
              }
              className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 font-mono text-[11px] font-medium tracking-wide transition-all whitespace-nowrap shrink-0 active:scale-[0.97] ${
                isWebActive
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100 shadow-[0_0_12px_rgba(52,211,153,0.28)]'
                  : ACCENT_STYLES[action.accent]
              }`}
            >
              {renderActionIcon(action.icon)}
              {action.label}
            </button>
          );
        })}

        <button
          type="button"
          data-sfx="custom"
          aria-expanded={editing}
          aria-label="Customize quick actions"
          onClick={() => {
            setEditing((prev) => {
              playHudChime(prev ? 'panel_close' : 'panel_open', sfxEnabled);
              return !prev;
            });
          }}
          className={`inline-flex items-center gap-1 rounded border px-2 py-1.5 font-mono text-[10px] transition-colors whitespace-nowrap shrink-0 ${
            editing
              ? 'border-[#00f0ff]/60 bg-[#00f0ff]/15 text-[#00f0ff]'
              : 'border-white/15 bg-slate-950/60 text-slate-400 hover:border-white/35 hover:text-white'
          }`}
        >
          {editing ? <X className="h-3 w-3" /> : <SlidersHorizontal className="h-3 w-3" />}
          {editing ? 'Done' : 'Customize'}
        </button>
      </div>

      {/* Inline Customization Drawer */}
      {editing && (
        <div className="mt-3 rounded-md border border-[#00f0ff]/25 bg-[#040912]/90 p-3 text-left space-y-3">
          {/* Pinned order */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Pinned Bar Order ({actions.length}/8)
              </span>
              <button
                type="button"
                data-sfx="custom"
                onClick={() => {
                  onChangeActions(getDefaultQuickActions());
                  playHudChime('confirm', sfxEnabled);
                }}
                className="inline-flex items-center gap-1 text-[10px] text-slate-400 hover:text-[#00f0ff]"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                Reset
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {actions.map((action, idx) => (
                <div
                  key={action.id}
                  className="inline-flex items-center gap-1 rounded border border-white/15 bg-black/50 px-1.5 py-1 text-[10px] text-slate-200"
                >
                  <button
                    type="button"
                    data-sfx="custom"
                    disabled={idx === 0}
                    aria-label={`Move ${action.label} left`}
                    onClick={() => {
                      onChangeActions(moveQuickAction(actions, action.id, -1));
                      playHudChime('click', sfxEnabled);
                    }}
                    className="rounded p-0.5 text-slate-400 hover:text-white disabled:opacity-30"
                  >
                    <ChevronLeft className="h-3 w-3" />
                  </button>
                  <span className="font-mono">{action.label}</span>
                  <button
                    type="button"
                    data-sfx="custom"
                    disabled={idx === actions.length - 1}
                    aria-label={`Move ${action.label} right`}
                    onClick={() => {
                      onChangeActions(moveQuickAction(actions, action.id, 1));
                      playHudChime('click', sfxEnabled);
                    }}
                    className="rounded p-0.5 text-slate-400 hover:text-white disabled:opacity-30"
                  >
                    <ChevronRight className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    data-sfx="custom"
                    disabled={actions.length <= 1}
                    aria-label={`Remove ${action.label}`}
                    onClick={() => {
                      onChangeActions(togglePinnedQuickAction(actions, action));
                      playHudChime('panel_close', sfxEnabled);
                    }}
                    className="rounded p-0.5 text-slate-400 hover:text-rose-300 disabled:opacity-30"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Toggle catalog presets */}
          <div>
            <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Toggle Built-In Protocols & Tools
            </p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_ACTION_CATALOG.map((item) => {
                const pinned = actions.some((a) => a.id === item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-sfx="custom"
                    aria-pressed={pinned}
                    onClick={() => {
                      onChangeActions(togglePinnedQuickAction(actions, item));
                      playHudChime(pinned ? 'panel_close' : 'ping', sfxEnabled);
                    }}
                    className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] transition-colors ${
                      pinned
                        ? 'border-[#00f0ff]/60 bg-[#00f0ff]/15 text-[#00f0ff]'
                        : 'border-white/10 bg-black/35 text-slate-400 hover:border-white/30 hover:text-slate-200'
                    }`}
                  >
                    {renderActionIcon(item.icon)}
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom quick action creator */}
          <div className="border-t border-white/10 pt-2.5">
            <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Add Custom Quick Command
            </p>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[120px_minmax(0,1fr)_auto]">
              <input
                type="text"
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder="Label (e.g. Fuel)"
                aria-label="Custom quick action label"
                className="rounded border border-white/15 bg-black/60 px-2 py-1 text-[11px] text-white placeholder:text-slate-500 focus:border-[#00f0ff]/60 focus:outline-none"
              />
              <input
                type="text"
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                placeholder="Command sent to JARVIS..."
                aria-label="Custom quick action command"
                className="rounded border border-white/15 bg-black/60 px-2 py-1 text-[11px] text-white placeholder:text-slate-500 focus:border-[#00f0ff]/60 focus:outline-none"
              />
              <div className="flex items-center gap-1">
                {(['cyan', 'amber', 'emerald', 'rose'] as QuickActionAccent[]).map((acc) => (
                  <button
                    key={acc}
                    type="button"
                    data-sfx="custom"
                    aria-label={`Color ${acc}`}
                    aria-pressed={customAccent === acc}
                    onClick={() => {
                      setCustomAccent(acc);
                      playHudChime('hover', sfxEnabled);
                    }}
                    className={`h-5 w-5 rounded border ${
                      acc === 'cyan'
                        ? 'bg-[#00f0ff]/70'
                        : acc === 'amber'
                          ? 'bg-[#ffb020]/70'
                          : acc === 'emerald'
                            ? 'bg-emerald-400/70'
                            : 'bg-rose-400/70'
                    } ${customAccent === acc ? 'border-white ring-1 ring-white/60' : 'border-transparent opacity-60'}`}
                  />
                ))}
                <button
                  type="button"
                  data-sfx="custom"
                  onClick={handleAddCustom}
                  className="inline-flex items-center gap-1 rounded bg-[#00f0ff] px-2.5 py-1 text-[11px] font-semibold text-[#060a0f] hover:brightness-110 whitespace-nowrap"
                >
                  <Plus className="h-3 w-3" />
                  Add
                </button>
              </div>
            </div>
            {customError && <p className="mt-1 text-[10px] text-rose-300">{customError}</p>}
          </div>

          {/* SFX Volume Calibration */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
              <Volume2 className="h-3 w-3 text-[#00f0ff]" />
              HUD Sound Level
            </span>
            <div className="flex items-center gap-1">
              {(['low', 'medium', 'high'] as SfxVolumeLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  data-sfx="custom"
                  aria-pressed={sfxVolume === lvl}
                  onClick={() => {
                    onChangeSfxVolume(lvl);
                    playHudChime('ping', sfxEnabled);
                  }}
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] capitalize transition-colors ${
                    sfxVolume === lvl
                      ? 'border-[#00f0ff]/60 bg-[#00f0ff]/15 text-[#00f0ff]'
                      : 'border-white/10 bg-black/40 text-slate-400 hover:text-white'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
