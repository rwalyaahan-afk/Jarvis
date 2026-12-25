import { useMemo, useRef, useState } from 'react';
import { Image as ImageIcon, Loader2, Mic, Search, Sparkles, X } from 'lucide-react';
import type { MemoryItem, TodoItem } from '../../shared/types';
import type { ChatThread } from '../../shared/threads';
import type { EmbeddableItem, SemanticSearchResult } from '../../shared/studio';

interface SmartSearchPanelProps {
  memories: MemoryItem[];
  todos: TodoItem[];
  threads: ChatThread[];
  onOpenThread: (threadId: string) => void;
}

export function SmartSearchPanel({
  memories,
  todos,
  threads,
  onOpenThread,
}: SmartSearchPanelProps) {
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [queryMedia, setQueryMedia] = useState<{
    name: string;
    mimeType: string;
    dataBase64: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<SemanticSearchResult[]>([]);
  const [dimensions, setDimensions] = useState<number | null>(null);

  const indexableItems = useMemo<EmbeddableItem[]>(() => {
    const out: EmbeddableItem[] = [];
    for (const m of memories) {
      out.push({
        id: `mem:${m.key}`,
        kind: 'memory',
        title: m.key,
        text: m.value,
      });
    }
    for (const t of todos) {
      out.push({
        id: `todo:${t.id}`,
        kind: 'todo',
        title: t.done ? 'Completed Task' : 'Open Task',
        text: t.text,
      });
    }
    for (const th of threads) {
      const snippet = th.messages
        .slice(-4)
        .map((m) => m.text)
        .join(' ')
        .slice(0, 800);
      if (snippet.trim()) {
        out.push({
          id: `chat:${th.id}`,
          kind: 'chat',
          title: th.title,
          text: snippet,
          meta: th.id,
        });
      }
    }
    return out.slice(0, 48);
  }, [memories, threads, todos]);

  const handlePickMedia = (file: File | undefined) => {
    if (!file) return;
    if (!/^(image\/|audio\/)/.test(file.type)) {
      setError('Attach an image (PNG/JPEG/WebP) or audio clip (MP3/WAV/M4A/WebM).');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setError('Attached media must be under 6 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result ?? '');
      const comma = raw.indexOf(',');
      setQueryMedia({
        name: file.name,
        mimeType: file.type,
        dataBase64: comma >= 0 ? raw.slice(comma + 1) : raw,
      });
      setError(null);
    };
    reader.readAsDataURL(file);
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if ((!trimmed && !queryMedia) || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/embed/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: trimmed,
          queryMedia: queryMedia
            ? { dataBase64: queryMedia.dataBase64, mimeType: queryMedia.mimeType }
            : undefined,
          items: indexableItems,
          limit: 12,
        }),
      });
      const data = (await res.json()) as {
        results?: SemanticSearchResult[];
        dimensions?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || `Search failed (HTTP ${res.status})`);
      setResults(Array.isArray(data.results) ? data.results : []);
      setDimensions(typeof data.dimensions === 'number' ? data.dimensions : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Semantic search failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="hud-panel flex flex-col gap-4 rounded-md p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-sm font-semibold tracking-wider text-[#00f0ff]">
            <Sparkles className="h-4 w-4" />
            Smart Semantic Search & Match
          </h2>
          <p className="text-xs text-slate-400">
            Vector similarity ranking across {indexableItems.length} memories, tasks, and saved chats via gemini-embedding-2
          </p>
        </div>
        {dimensions && (
          <span className="font-mono text-[11px] text-slate-400">
            {dimensions}-dim vectors
          </span>
        )}
      </div>

      <input
        ref={mediaInputRef}
        type="file"
        accept="image/*,audio/*"
        className="sr-only"
        onChange={(e) => {
          handlePickMedia(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <form onSubmit={handleSearch} className="space-y-2">
        <div className="flex gap-2">
          <div className="flex flex-1 items-center gap-2 rounded border border-white/15 bg-slate-950/80 px-3 py-2">
            <Search className="h-3.5 w-3.5 text-[#00f0ff]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by meaning, or attach an image/audio clip..."
              className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => mediaInputRef.current?.click()}
            title="Match using an image or audio clip"
            className="inline-flex items-center gap-1 rounded border border-white/15 bg-slate-950/80 px-3 py-2 text-xs text-slate-200 hover:border-[#00f0ff]/40 hover:text-[#00f0ff]"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <Mic className="h-3 w-3" />
          </button>
          <button
            type="submit"
            disabled={busy || (!query.trim() && !queryMedia)}
            className="inline-flex items-center gap-1.5 rounded bg-[#00f0ff] px-4 py-2 text-xs font-semibold text-[#060a0f] hover:bg-cyan-300 disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Search'}
          </button>
        </div>

        {queryMedia && (
          <div className="inline-flex items-center gap-2 rounded border border-[#00f0ff]/35 bg-[#00f0ff]/10 px-2.5 py-1 text-[11px] text-cyan-100">
            <span className="truncate max-w-xs">{queryMedia.name}</span>
            <button
              type="button"
              onClick={() => setQueryMedia(null)}
              aria-label="Remove attached media"
              className="text-slate-300 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
      </form>

      {error && (
        <div className="rounded border border-rose-400/35 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="space-y-2">
        {results.length === 0 && !busy && !error && (
          <p className="rounded border border-white/10 bg-slate-950/50 p-4 text-center text-xs text-slate-400">
            {indexableItems.length === 0
              ? 'Save a few memories, tasks, or chats first to search across them semantically.'
              : 'Enter a natural language query to rank your workspace by cosine similarity.'}
          </p>
        )}

        {results.map((item) => {
          const pct = Math.max(0, Math.min(100, Math.round(item.score * 100)));
          return (
            <div
              key={item.id}
              className="rounded border border-white/10 bg-slate-950/70 p-3 transition-colors hover:border-[#00f0ff]/40"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[#00f0ff]">
                    {item.kind}
                  </span>
                  <span className="text-xs font-semibold text-slate-100">{item.title}</span>
                </div>
                <span className="font-mono text-xs text-emerald-300">{pct}% match</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded bg-white/10">
                <div
                  className="h-full bg-[#00f0ff]"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="mt-2 line-clamp-2 text-xs text-slate-300">{item.text}</p>
              {item.kind === 'chat' && item.meta && (
                <button
                  type="button"
                  onClick={() => onOpenThread(item.meta!)}
                  className="mt-2 text-[11px] font-medium text-[#00f0ff] hover:underline"
                >
                  Open Conversation →
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
