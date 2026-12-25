import { useState } from 'react';
import {
  Bell,
  Camera,
  CheckCircle2,
  Clipboard,
  FolderOpen,
  Laptop,
  MapPin,
  Mic,
  Monitor,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  LAPTOP_PERMISSIONS,
  type PermissionGrantStatus,
  type PermissionId,
} from '../../shared/desktop';

interface PermissionsModalProps {
  open: boolean;
  statuses: Record<PermissionId, PermissionGrantStatus>;
  askOnEntry: boolean;
  onToggleAskOnEntry: (val: boolean) => void;
  onRequestPermission: (id: PermissionId) => Promise<void>;
  onOpenDesktopBridge: () => void;
  onClose: () => void;
}

const ICONS: Record<PermissionId, typeof Mic> = {
  microphone: Mic,
  camera: Camera,
  files: FolderOpen,
  screen: Monitor,
  location: MapPin,
  notifications: Bell,
  clipboard: Clipboard,
  windows_bridge: Laptop,
};

function statusLabel(status: PermissionGrantStatus): string {
  if (status === 'granted') return 'Granted';
  if (status === 'denied') return 'Blocked';
  if (status === 'unsupported') return 'Unavailable';
  return 'Not Asked';
}

function statusClass(status: PermissionGrantStatus): string {
  if (status === 'granted') return 'text-emerald-300 border-emerald-400/40 bg-emerald-500/10';
  if (status === 'denied') return 'text-rose-300 border-rose-400/40 bg-rose-500/10';
  if (status === 'unsupported') return 'text-slate-500 border-white/10 bg-white/5';
  return 'text-amber-200 border-amber-400/35 bg-amber-500/10';
}

export function PermissionsModal({
  open,
  statuses,
  askOnEntry,
  onToggleAskOnEntry,
  onRequestPermission,
  onOpenDesktopBridge,
  onClose,
}: PermissionsModalProps) {
  const [busyId, setBusyId] = useState<PermissionId | null>(null);
  const [grantingAll, setGrantingAll] = useState(false);

  if (!open) return null;

  const grantedCount = Object.values(statuses).filter((s) => s === 'granted').length;

  const handleGrantOne = async (id: PermissionId) => {
    if (id === 'windows_bridge') {
      onOpenDesktopBridge();
      onClose();
      return;
    }
    setBusyId(id);
    try {
      await onRequestPermission(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleGrantStandard = async () => {
    setGrantingAll(true);
    try {
      const order: PermissionId[] = ['microphone', 'camera', 'location', 'notifications', 'clipboard'];
      for (const id of order) {
        if (statuses[id] !== 'granted' && statuses[id] !== 'unsupported') {
          setBusyId(id);
          await onRequestPermission(id);
        }
      }
    } finally {
      setBusyId(null);
      setGrantingAll(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="laptop-permissions-title"
    >
      <div className="w-full max-w-3xl rounded-lg border border-[#00f0ff]/40 bg-[#060b14] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-[#00f0ff]" />
            <div>
              <h2
                id="laptop-permissions-title"
                className="font-display text-base font-bold tracking-wider text-white"
              >
                Laptop Access & Permissions
              </h2>
              <p className="text-xs text-slate-400">
                Choose which device capabilities J.A.R.V.I.S. may access ({grantedCount}/
                {LAPTOP_PERMISSIONS.length} active). Browser permissions unlock mic, camera, files &amp; screen; full Windows 11 app/volume/SQLite control uses the local Python bridge because browsers cannot touch Windows OS internals directly.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close permissions dialog"
            className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid max-h-[68vh] grid-cols-1 gap-2.5 overflow-y-auto px-5 py-4 sm:grid-cols-2">
          {LAPTOP_PERMISSIONS.map((perm) => {
            const Icon = ICONS[perm.id];
            const st = statuses[perm.id];
            const isBusy = busyId === perm.id;
            return (
              <div
                key={perm.id}
                className="flex flex-col justify-between gap-2.5 rounded border border-white/10 bg-slate-950/80 px-3.5 py-3"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#00f0ff]" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-slate-100">{perm.title}</span>
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase ${statusClass(st)}`}
                      >
                        {statusLabel(st)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">{perm.description}</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isBusy || st === 'unsupported'}
                  onClick={() => handleGrantOne(perm.id).catch(() => {})}
                  className={`inline-flex w-full items-center justify-center gap-1 rounded px-3 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap disabled:opacity-50 ${
                    st === 'granted'
                      ? 'border border-emerald-400/30 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                      : perm.id === 'windows_bridge'
                        ? 'bg-[#ffb020] text-[#060a0f] hover:bg-amber-300'
                        : 'bg-[#00f0ff] text-[#060a0f] hover:bg-cyan-300'
                  }`}
                >
                  {st === 'granted' && <CheckCircle2 className="h-3 w-3" />}
                  {isBusy
                    ? 'Requesting...'
                    : perm.id === 'windows_bridge'
                      ? st === 'granted'
                        ? 'Manage'
                        : 'Set Up'
                      : st === 'granted'
                        ? 'Re-check'
                        : 'Allow'}
                </button>
              </div>
            );
          })}
        </div>

        {Object.values(statuses).some((s) => s === 'denied' || s === 'unsupported') && (
          <div className="mx-5 mb-3 rounded border border-amber-400/30 bg-amber-950/25 px-3 py-2 text-[11px] text-amber-200">
            Some browser permissions are blocked inside embedded preview frames or unavailable here. Open JARVIS in its own browser tab — or run <span className="font-mono text-white">desktop-agent\Start-JARVIS.bat</span> locally on Windows 11 for full OS and autonomous browser control.
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-3.5">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={askOnEntry}
              onChange={(e) => onToggleAskOnEntry(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-white/25 accent-[#00f0ff]"
            />
            Ask me for permissions whenever I log in
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleGrantStandard().catch(() => {})}
              disabled={grantingAll}
              className="rounded border border-[#00f0ff]/40 bg-[#00f0ff]/15 px-3 py-1.5 text-xs font-semibold text-[#00f0ff] hover:bg-[#00f0ff]/25 disabled:opacity-50"
            >
              {grantingAll ? 'Granting...' : 'Grant All Standard'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded bg-white px-4 py-1.5 text-xs font-semibold text-[#060a0f] hover:bg-slate-200"
            >
              Continue to JARVIS
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
