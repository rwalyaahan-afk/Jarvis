import { useMemo, useState, type FormEvent } from 'react';
import { ExternalLink, Plus, Search, Trash2 } from 'lucide-react';
import { matchApp, sanitizeExternalUrl } from '../../shared/jarvisCore';
import type { AppEntry, PanelId, PanelState } from '../../shared/types';
import { HudPanel } from './HudPanel';

interface QuickLaunchPanelProps {
  apps: AppEntry[];
  state: PanelState;
  onStateChange: (panel: PanelId, nextState: PanelState) => void;
  onAddApp: (name: string, url: string, aliasesRaw: string) => { ok: boolean; error?: string };
  onRemoveApp: (id: string) => void;
  onAppLaunched: (app: AppEntry) => void;
}

export function QuickLaunchPanel({
  apps,
  state,
  onStateChange,
  onAddApp,
  onRemoveApp,
  onAppLaunched,
}: QuickLaunchPanelProps) {
  const [filterQuery, setFilterQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newAliases, setNewAliases] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const fuzzyPreview = useMemo(() => {
    const q = filterQuery.trim();
    if (!q) return null;
    return matchApp(q, apps);
  }, [apps, filterQuery]);

  const visibleApps = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return apps;
    const direct = apps.filter(
      (app) =>
        app.name.toLowerCase().includes(q) ||
        app.aliases.some((alias) => alias.toLowerCase().includes(q)) ||
        app.category.toLowerCase().includes(q)
    );
    return direct;
  }, [apps, filterQuery]);

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!newName.trim() || !newUrl.trim()) {
      setFormError('App name and URL are required.');
      return;
    }
    if (!sanitizeExternalUrl(newUrl)) {
      setFormError('Enter a valid http:// or https:// URL.');
      return;
    }
    const result = onAddApp(newName, newUrl, newAliases);
    if (!result.ok) {
      setFormError(result.error ?? 'Could not save shortcut.');
      return;
    }
    setNewName('');
    setNewUrl('');
    setNewAliases('');
    setShowAddForm(false);
  };

  return (
    <HudPanel
      id="apps"
      title="Quick Launch"
      subtitle={`${apps.length} shortcuts · fuzzy match`}
      state={state}
      onStateChange={onStateChange}
      headerExtra={
        <button
          type="button"
          onClick={() => {
            setShowAddForm((prev) => !prev);
            setFormError(null);
          }}
          aria-label={showAddForm ? 'Cancel adding app alias' : 'Add custom app alias'}
          className="inline-flex h-7 items-center gap-1 rounded border border-cyan-400/30 bg-cyan-500/10 px-2 text-[11px] font-medium text-cyan-200 transition-colors hover:bg-cyan-500/20 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 whitespace-nowrap shrink-0"
        >
          <Plus className="h-3 w-3" />
          Alias
        </button>
      }
    >
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
        <label htmlFor="quick-launch-search" className="sr-only">
          Filter or fuzzy match apps
        </label>
        <input
          id="quick-launch-search"
          type="text"
          value={filterQuery}
          onChange={(e) => setFilterQuery(e.target.value)}
          placeholder="Filter or test fuzzy match..."
          className="w-full rounded border border-cyan-400/20 bg-slate-950/70 py-1.5 pl-8 pr-2.5 text-xs text-cyan-100 placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
        />
      </div>

      {showAddForm && (
        <form
          onSubmit={handleCreate}
          className="mb-3 space-y-2 rounded border border-cyan-400/25 bg-slate-950/75 p-3"
        >
          <div>
            <label htmlFor="alias-name" className="sr-only">
              App name
            </label>
            <input
              id="alias-name"
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="App name (e.g. Linear)"
              className="w-full rounded border border-cyan-400/20 bg-slate-900/80 px-2.5 py-1.5 text-xs text-cyan-100 placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="alias-url" className="sr-only">
              App URL
            </label>
            <input
              id="alias-url"
              type="text"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder="URL (e.g. https://linear.app)"
              className="w-full rounded border border-cyan-400/20 bg-slate-900/80 px-2.5 py-1.5 text-xs text-cyan-100 placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="alias-keywords" className="sr-only">
              Aliases separated by commas
            </label>
            <input
              id="alias-keywords"
              type="text"
              value={newAliases}
              onChange={(e) => setNewAliases(e.target.value)}
              placeholder="Aliases (comma-separated)"
              className="w-full rounded border border-cyan-400/20 bg-slate-900/80 px-2.5 py-1.5 text-xs text-cyan-100 placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
            />
          </div>
          {formError && (
            <p className="text-[11px] text-amber-300" role="alert">
              {formError}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="rounded px-2.5 py-1 text-[11px] text-slate-400 hover:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded bg-cyan-400 px-3 py-1 text-[11px] font-semibold text-slate-950 hover:bg-cyan-300"
            >
              Save Shortcut
            </button>
          </div>
        </form>
      )}

      {visibleApps.length > 0 ? (
        <div className="grid grid-cols-2 gap-2">
          {visibleApps.map((app) => {
            const safeUrl = sanitizeExternalUrl(app.url);
            if (!safeUrl) return null;
            return (
              <div
                key={app.id}
                className="group flex items-center justify-between gap-1 rounded border border-cyan-400/20 bg-slate-950/60 px-2.5 py-2 transition-colors hover:border-cyan-400/50 hover:bg-cyan-500/10"
              >
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onAppLaunched(app)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-xs font-medium text-cyan-100 focus-visible:outline-none"
                >
                  <ExternalLink className="h-3 w-3 shrink-0 text-cyan-400/80" />
                  <span className="truncate">{app.name}</span>
                </a>
                {app.isCustom && (
                  <button
                    type="button"
                    onClick={() => onRemoveApp(app.id)}
                    aria-label={`Remove shortcut ${app.name}`}
                    className="rounded p-1 text-slate-500 transition-colors hover:bg-rose-500/20 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded border border-amber-400/25 bg-amber-500/5 p-3 text-xs">
          <p className="text-slate-300">No exact match for &ldquo;{filterQuery}&rdquo;.</p>
          {fuzzyPreview && fuzzyPreview.suggestions.length > 0 ? (
            <div className="mt-2 space-y-1.5">
              <p className="text-[11px] text-amber-200">Closest suggestions:</p>
              <div className="flex flex-wrap gap-1.5">
                {fuzzyPreview.suggestions.map(({ app, score }) => (
                  <a
                    key={app.id}
                    href={sanitizeExternalUrl(app.url) ?? '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onAppLaunched(app)}
                    className="inline-flex items-center gap-1 rounded border border-cyan-400/35 bg-cyan-500/10 px-2 py-1 text-[11px] text-cyan-100 hover:bg-cyan-500/20"
                  >
                    <span>{app.name}</span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      {Math.round(score * 100)}%
                    </span>
                  </a>
                ))}
              </div>
            </div>
          ) : (
            <p className="mt-1 text-[11px] text-slate-400">
              Try adding it as a custom shortcut above.
            </p>
          )}
        </div>
      )}
    </HudPanel>
  );
}
