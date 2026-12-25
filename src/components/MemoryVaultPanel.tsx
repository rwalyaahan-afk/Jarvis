import { useMemo, useState, type FormEvent } from 'react';
import { Database, Plus, Search, Trash2 } from 'lucide-react';
import { searchMemories } from '../../shared/jarvisCore';
import type { MemoryItem, PanelId, PanelState } from '../../shared/types';
import { HudPanel } from './HudPanel';

interface MemoryVaultPanelProps {
  memories: MemoryItem[];
  state: PanelState;
  onStateChange: (panel: PanelId, nextState: PanelState) => void;
  onSaveMemory: (key: string, value: string) => void;
  onDeleteMemory: (key: string) => void;
  onClearAll: () => void;
}

function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function MemoryVaultPanel({
  memories,
  state,
  onStateChange,
  onSaveMemory,
  onDeleteMemory,
  onClearAll,
}: MemoryVaultPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [keyInput, setKeyInput] = useState('');
  const [valueInput, setValueInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(
    () => searchMemories(memories, searchQuery),
    [memories, searchQuery]
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!keyInput.trim() || !valueInput.trim()) {
      setFormError('Both key and value are required.');
      return;
    }
    onSaveMemory(keyInput.trim(), valueInput.trim());
    setKeyInput('');
    setValueInput('');
  };

  return (
    <HudPanel
      id="memory"
      title="Memory Vault"
      subtitle={`${memories.length} records stored locally`}
      state={state}
      onStateChange={onStateChange}
      headerExtra={
        memories.length > 0 && (
          <button
            type="button"
            onClick={() => {
              if (!confirmClear) {
                setConfirmClear(true);
                window.setTimeout(() => setConfirmClear(false), 3500);
                return;
              }
              onClearAll();
              setConfirmClear(false);
            }}
            aria-label={confirmClear ? 'Confirm clear all memories' : 'Clear all memories'}
            className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-rose-400 ${
              confirmClear
                ? 'bg-rose-500/25 text-rose-100 border border-rose-400/50'
                : 'text-slate-400 hover:bg-rose-500/15 hover:text-rose-200'
            }`}
          >
            {confirmClear ? 'Confirm Clear' : 'Clear All'}
          </button>
        )
      }
    >
      {/* Add / Update Form */}
      <form onSubmit={handleSubmit} className="mb-3 space-y-2 border-b border-cyan-400/15 pb-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <label htmlFor="memory-key-input" className="sr-only">
              Memory key
            </label>
            <input
              id="memory-key-input"
              type="text"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="Key (e.g. favorite_game)"
              className="w-full rounded border border-cyan-400/20 bg-slate-950/70 px-2.5 py-1.5 font-mono text-xs text-cyan-100 placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="memory-value-input" className="sr-only">
              Memory value
            </label>
            <input
              id="memory-value-input"
              type="text"
              value={valueInput}
              onChange={(e) => setValueInput(e.target.value)}
              placeholder="Value (e.g. GTA V)"
              className="w-full rounded border border-cyan-400/20 bg-slate-950/70 px-2.5 py-1.5 text-xs text-cyan-100 placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
            />
          </div>
        </div>
        {formError && (
          <p className="text-[11px] text-amber-300" role="alert">
            {formError}
          </p>
        )}
        <button
          type="submit"
          className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-cyan-400/35 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-100 transition-colors hover:bg-cyan-500/25 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400"
        >
          <Plus className="h-3.5 w-3.5" />
          Save Memory
        </button>
      </form>

      {/* Search */}
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
        <label htmlFor="memory-search-input" className="sr-only">
          Search memories
        </label>
        <input
          id="memory-search-input"
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search vault..."
          className="w-full rounded border border-cyan-400/20 bg-slate-950/70 py-1.5 pl-8 pr-2.5 text-xs text-cyan-100 placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
        />
      </div>

      {/* Records List */}
      <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-6 text-center text-xs text-slate-400">
            <Database className="mb-1.5 h-5 w-5 text-cyan-400/40" />
            <span>
              {memories.length === 0
                ? 'Memory vault is empty.'
                : `No records match "${searchQuery}".`}
            </span>
          </div>
        ) : (
          filtered.map((item) => (
            <div
              key={item.key}
              className="flex items-start justify-between gap-2 border-b border-cyan-400/10 pb-2"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono text-xs font-medium text-cyan-300">
                  {item.key}
                </p>
                <p className="mt-0.5 break-words text-xs text-slate-100">{item.value}</p>
                <p className="mt-0.5 font-mono text-[10px] text-slate-500 tabular-nums">
                  {formatShortTime(item.updatedAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onDeleteMemory(item.key)}
                aria-label={`Delete memory ${item.key}`}
                className="shrink-0 rounded p-1.5 text-slate-500 transition-colors hover:bg-rose-500/20 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))
        )}
      </div>
    </HudPanel>
  );
}
