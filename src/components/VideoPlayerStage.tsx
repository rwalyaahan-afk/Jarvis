import { useState } from 'react';
import {
  ExternalLink,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  SkipForward,
  X,
} from 'lucide-react';
import {
  buildYouTubeEmbedUrl,
  buildYouTubeWatchUrl,
  type VideoResult,
} from '../../shared/video';

interface VideoPlayerStageProps {
  query: string;
  results: VideoResult[];
  activeIndex: number;
  loading: boolean;
  error: string | null;
  onSelectIndex: (index: number) => void;
  onNext: () => void;
  onClose: () => void;
}

export function VideoPlayerStage({
  query,
  results,
  activeIndex,
  loading,
  error,
  onSelectIndex,
  onNext,
  onClose,
}: VideoPlayerStageProps) {
  const [compact, setCompact] = useState(false);
  const current = results[activeIndex] ?? null;
  const embedUrl = current ? buildYouTubeEmbedUrl(current.videoId, true) : null;
  const watchUrl = current ? buildYouTubeWatchUrl(current.videoId) : null;
  const hasNext = results.length > 1;

  return (
    <section
      aria-label="In-HUD Video Player"
      data-testid="video-player-stage"
      className="hud-panel overflow-hidden rounded-lg border border-white/15 bg-slate-950/90"
    >
      {/* Top Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/35 px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider">
            <span
              className={`h-2 w-2 rounded-full ${
                loading ? 'animate-pulse bg-amber-300' : error ? 'bg-rose-400' : 'animate-pulse bg-emerald-400'
              }`}
            />
            <span className={error ? 'text-rose-200' : 'text-emerald-300'}>
              {loading
                ? 'Finding video — command running'
                : error
                  ? 'Playback notice'
                  : 'Video playing — command running'}
            </span>
          </div>
          <p className="mt-0.5 truncate text-sm font-semibold text-white">
            {current ? current.title : query}
          </p>
          {current && (
            <p className="truncate text-xs text-slate-400">
              {current.channel}
              {current.duration ? ` · ${current.duration}` : ''}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {hasNext && !loading && (
            <button
              type="button"
              onClick={onNext}
              aria-label="Play next video"
              className="inline-flex h-8 items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 text-xs font-medium text-slate-200 hover:bg-white/15 hover:text-white"
            >
              <SkipForward className="h-3.5 w-3.5" />
              Next
            </button>
          )}
          {watchUrl && (
            <a
              href={watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open video on YouTube"
              className="inline-flex h-8 items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 text-xs font-medium text-slate-200 hover:bg-white/15 hover:text-white"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">YouTube</span>
            </a>
          )}
          <button
            type="button"
            onClick={() => setCompact((prev) => !prev)}
            aria-label={compact ? 'Expand video player' : 'Minimize video player'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/15 bg-white/5 text-slate-300 hover:bg-white/15 hover:text-white"
          >
            {compact ? <Maximize2 className="h-3.5 w-3.5" /> : <Minimize2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close video player"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/15 bg-white/5 text-slate-300 hover:border-rose-400/40 hover:bg-rose-500/20 hover:text-rose-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Video Frame */}
      {!compact && (
        <div className="relative aspect-video w-full bg-black">
          {loading ? (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-300">
              <Loader2 className="h-8 w-8 animate-spin hud-accent-text" />
              <p className="text-sm">Searching for &ldquo;{query}&rdquo;...</p>
            </div>
          ) : error ? (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-6 text-center">
              <p className="text-sm font-medium text-amber-200">{error}</p>
              <p className="text-xs text-slate-400">
                Try saying a simpler title, like &ldquo;play lofi beats&rdquo; or &ldquo;play rain sounds&rdquo;.
              </p>
            </div>
          ) : embedUrl && current ? (
            <iframe
              key={current.videoId}
              src={embedUrl}
              title={current.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="h-full w-full border-0"
            />
          ) : null}
        </div>
      )}

      {/* Compact Up-Next Strip */}
      {!compact && !loading && results.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto border-t border-white/10 bg-black/40 px-3 py-2.5">
          <span className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-slate-400">
            Up Next
          </span>
          {results.slice(0, 6).map((item, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={item.videoId}
                type="button"
                onClick={() => onSelectIndex(idx)}
                className={`group flex w-48 shrink-0 items-center gap-2 rounded-md border p-1.5 text-left transition-colors ${
                  isActive
                    ? 'border-[#00f0ff]/60 bg-[#00f0ff]/10 text-white'
                    : 'border-white/10 bg-white/5 text-slate-300 hover:border-white/25 hover:text-white'
                }`}
              >
                <div className="relative h-10 w-16 shrink-0 overflow-hidden rounded bg-black">
                  <img
                    src={item.thumbnailUrl}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                  {isActive && (
                    <span className="absolute inset-0 flex items-center justify-center bg-black/45">
                      <Play className="h-3.5 w-3.5 fill-current hud-accent-text" />
                    </span>
                  )}
                </div>
                <span className="line-clamp-2 text-[11px] font-medium leading-tight">
                  {item.title}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
