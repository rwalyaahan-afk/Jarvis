import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Accessibility,
  Command,
  Download,
  ExternalLink,
  LayoutDashboard,
  MessageSquare,
  MessageSquarePlus,
  Palette,
  Radio,
  Search,
  Upload,
  Wrench,
  Zap,
} from 'lucide-react';
import { sanitizeExternalUrl } from '../../shared/jarvisCore';
import type { AppEntry, HudTheme } from '../../shared/types';
import { TACTICAL_PROTOCOLS, type TacticalProtocol } from '../../shared/intel';

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  keywords: string;
  icon: typeof Command;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  apps: AppEntry[];
  onClose: () => void;
  onSwitchMode: (mode: 'hud' | 'chat' | 'intel' | 'workshop') => void;
  onNewChat?: () => void;
  onToggleHighContrast?: () => void;
  onToggleAutoSpeak?: () => void;
  onRunProtocol: (protocol: TacticalProtocol) => void;
  onSetTheme: (theme: HudTheme) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onQuickPrompt: (prompt: string) => void;
}

export function CommandPalette({
  open,
  apps,
  onClose,
  onSwitchMode,
  onNewChat,
  onToggleHighContrast,
  onToggleAutoSpeak,
  onRunProtocol,
  onSetTheme,
  onExportBackup,
  onImportBackup,
  onQuickPrompt,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const base: PaletteItem[] = [
      {
        id: 'mode-hud',
        group: 'Workspaces',
        label: 'Open HUD Dashboard',
        hint: 'Core HUD',
        keywords: 'hud home dashboard panels monitor',
        icon: LayoutDashboard,
        onSelect: () => onSwitchMode('hud'),
      },
      {
        id: 'mode-chat',
        group: 'Workspaces',
        label: 'Open Focus Chat (Daily AI)',
        hint: 'Saved history, Markdown & files',
        keywords: 'chat focus daily ai conversation markdown history threads',
        icon: MessageSquare,
        onSelect: () => onSwitchMode('chat'),
      },
      ...(onNewChat
        ? [
            {
              id: 'action-new-chat',
              group: 'Workspaces',
              label: 'Start New Chat Thread',
              hint: '⌘⇧N',
              keywords: 'new chat thread fresh conversation reset',
              icon: MessageSquarePlus,
              onSelect: onNewChat,
            },
          ]
        : []),
      {
        id: 'mode-intel',
        group: 'Workspaces',
        label: 'Open Tactical Intel Hub',
        hint: 'Live Web / Think / Code',
        keywords: 'intel briefing search research code lab deep think orbit suit',
        icon: Radio,
        onSelect: () => onSwitchMode('intel'),
      },
      {
        id: 'mode-workshop',
        group: 'Workspaces',
        label: 'Open J.A.R.V.I.S. Workshop',
        hint: '3D CAD / Scan',
        keywords: 'workshop 3d cad scan print blueprint',
        icon: Wrench,
        onSelect: () => onSwitchMode('workshop'),
      },
      ...(onToggleHighContrast
        ? [
            {
              id: 'a11y-contrast',
              group: 'Accessibility',
              label: 'Toggle High Contrast Mode',
              keywords: 'high contrast accessibility readable dark',
              icon: Accessibility,
              onSelect: onToggleHighContrast,
            },
          ]
        : []),
      ...(onToggleAutoSpeak
        ? [
            {
              id: 'a11y-autospeak',
              group: 'Accessibility',
              label: 'Toggle Auto-Speak Replies',
              keywords: 'auto speak voice read aloud mute accessibility',
              icon: Accessibility,
              onSelect: onToggleAutoSpeak,
            },
          ]
        : []),
      ...TACTICAL_PROTOCOLS.map((proto) => ({
        id: `proto-${proto.id}`,
        group: 'Protocols',
        label: proto.label,
        hint: proto.subtitle,
        keywords: `protocol ${proto.label} ${proto.subtitle}`.toLowerCase(),
        icon: Zap,
        onSelect: () => onRunProtocol(proto),
      })),
      {
        id: 'prompt-status',
        group: 'Quick AI Actions',
        label: 'Ask JARVIS: Full system & task status check',
        keywords: 'status check summary weather tasks',
        icon: Command,
        onSelect: () => onQuickPrompt('Give me a crisp status report on my time, weather, and open tasks.'),
      },
      {
        id: 'theme-cyan',
        group: 'Themes',
        label: 'Switch Theme: Cyan Default',
        keywords: 'theme cyan blue',
        icon: Palette,
        onSelect: () => onSetTheme('cyan'),
      },
      {
        id: 'theme-ironman',
        group: 'Themes',
        label: 'Switch Theme: Iron Man Red/Gold',
        keywords: 'theme ironman iron man red gold',
        icon: Palette,
        onSelect: () => onSetTheme('ironman'),
      },
      {
        id: 'theme-stealth',
        group: 'Themes',
        label: 'Switch Theme: Stealth Dark',
        keywords: 'theme stealth dark',
        icon: Palette,
        onSelect: () => onSetTheme('stealth'),
      },
      {
        id: 'theme-ultron',
        group: 'Themes',
        label: 'Switch Theme: Ultron Crimson',
        keywords: 'theme ultron crimson red',
        icon: Palette,
        onSelect: () => onSetTheme('ultron'),
      },
      {
        id: 'backup-export',
        group: 'Memory & Backup',
        label: 'Export Full Brain Backup (JSON)',
        hint: 'Memories, tasks, routines, CAD',
        keywords: 'export backup download save json brain memory',
        icon: Download,
        onSelect: onExportBackup,
      },
      {
        id: 'backup-import',
        group: 'Memory & Backup',
        label: 'Import Brain Backup (JSON)',
        hint: 'Restore saved state',
        keywords: 'import restore upload json backup memory',
        icon: Upload,
        onSelect: () => fileRef.current?.click(),
      },
    ];

    const appItems: PaletteItem[] = apps.slice(0, 14).map((app) => ({
      id: `app-${app.id}`,
      group: 'Launch Apps',
      label: `Open ${app.name}`,
      hint: app.category,
      keywords: `open launch ${app.name} ${app.aliases.join(' ')}`.toLowerCase(),
      icon: ExternalLink,
      onSelect: () => {
        const safe = sanitizeExternalUrl(app.url);
        if (safe) window.open(safe, '_blank', 'noopener,noreferrer');
      },
    }));

    return [...base, ...appItems];
  }, [apps, onExportBackup, onNewChat, onQuickPrompt, onRunProtocol, onSetTheme, onSwitchMode, onToggleAutoSpeak, onToggleHighContrast]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.label.toLowerCase().includes(q) ||
        i.group.toLowerCase().includes(q) ||
        i.keywords.includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        const chosen = filtered[activeIndex];
        chosen.onSelect();
        if (chosen.id !== 'backup-import') onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, filtered, onClose, open]);

  if (!open) {
    return (
      <input
        ref={fileRef}
        type="file"
        accept="application/json"
        className="hidden"
        aria-hidden="true"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportBackup(f);
          e.target.value = '';
        }}
      />
    );
  }

  return (
    <>
      <input
        ref={fileRef}
        type="file"
        accept="application/json"
        className="hidden"
        aria-hidden="true"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            onImportBackup(f);
            onClose();
          }
          e.target.value = '';
        }}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="JARVIS Command Palette"
        className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 pt-[12vh] px-4 backdrop-blur-sm"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="w-full max-w-xl overflow-hidden rounded-lg border border-[#00f0ff]/40 bg-[#060b14] shadow-[0_0_50px_rgba(0,240,255,0.18)]">
          <div className="flex items-center gap-2.5 border-b border-white/10 px-4 py-3">
            <Search className="h-4 w-4 text-[#00f0ff]" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Jump to workspace, run protocol, switch theme, or launch app..."
              aria-label="Search commands"
              className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
            />
            <span className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
              ESC
            </span>
          </div>

          <div className="max-h-[55vh] overflow-y-auto p-2 space-y-1">
            {filtered.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-slate-400">
                No matching commands for &ldquo;{query}&rdquo;.
              </p>
            ) : (
              filtered.map((item, idx) => {
                const Icon = item.icon;
                const active = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      item.onSelect();
                      if (item.id !== 'backup-import') onClose();
                    }}
                    className={`flex w-full items-center gap-3 rounded px-3 py-2 text-left transition-colors ${
                      active ? 'bg-[#00f0ff]/15 text-white' : 'text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#00f0ff]' : 'text-slate-400'}`} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium">{item.label}</p>
                      {item.hint && <p className="truncate text-[10px] text-slate-400">{item.hint}</p>}
                    </div>
                    <span className="font-mono text-[10px] text-slate-500 shrink-0">{item.group}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </>
  );
}
