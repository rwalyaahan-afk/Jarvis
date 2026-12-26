export interface VideoResult {
  videoId: string;
  title: string;
  channel: string;
  duration?: string;
  thumbnailUrl: string;
}

export type VideoCommand =
  | { kind: 'play'; query: string }
  | { kind: 'close' }
  | { kind: 'next' };

const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Extracts an 11-character YouTube video ID from common URL formats or raw IDs.
 */
export function extractYouTubeVideoId(raw: string): string | null {
  const input = raw.trim();
  if (!input) return null;
  if (VIDEO_ID_RE.test(input)) return input;

  try {
    const parsed = new URL(input.startsWith('http') ? input : `https://${input}`);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const seg = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
      return VIDEO_ID_RE.test(seg) ? seg : null;
    }
    if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      const v = parsed.searchParams.get('v') ?? '';
      if (VIDEO_ID_RE.test(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live' || p === 'v');
      if (markerIdx >= 0 && parts[markerIdx + 1] && VIDEO_ID_RE.test(parts[markerIdx + 1])) {
        return parts[markerIdx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Builds a privacy-friendly embedded YouTube player URL.
 */
export function buildYouTubeEmbedUrl(videoId: string, autoplay = true): string | null {
  if (!VIDEO_ID_RE.test(videoId)) return null;
  const params = new URLSearchParams({
    autoplay: autoplay ? '1' : '0',
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
    enablejsapi: '1',
  });
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}

export function buildYouTubeWatchUrl(videoId: string): string | null {
  if (!VIDEO_ID_RE.test(videoId)) return null;
  return `https://www.youtube.com/watch?v=${videoId}`;
}

/**
 * Detects natural-language commands to play, skip, or stop a video right inside the HUD.
 */
export function detectVideoCommand(rawText: string): VideoCommand | null {
  const text = rawText.trim();
  if (!text) return null;

  // Strip optional wake word prefix ("Hey JARVIS, ...")
  const cleaned = text
    .replace(/^(?:hey|hi|ok|okay|yo)?\s*jarvis[\s,.:!?-]*/i, '')
    .replace(/^(?:please|can you|could you|would you|just)\s+/i, '')
    .trim();

  if (!cleaned) return null;

  // Close / stop video
  if (
    /^(?:stop|close|hide|turn off|end|quit|pause|dismiss)\s+(?:the\s+)?(?:video|youtube|music|song|player|stream|playback)s?[.!?]*$/i.test(
      cleaned
    ) ||
    /^stop\s+playing[.!?]*$/i.test(cleaned)
  ) {
    return { kind: 'close' };
  }

  // Next / skip video
  if (
    /^(?:next|skip|another|change)\s+(?:the\s+)?(?:video|song|track|music)s?[.!?]*$/i.test(cleaned) ||
    /^play\s+(?:the\s+)?(?:next|another)(?:\s+video|\s+song|\s+one)?[.!?]*$/i.test(cleaned)
  ) {
    return { kind: 'next' };
  }

  // Play / watch / put on command
  const playMatch = cleaned.match(
    /^(?:play|watch|put on|stream|show me)\s+(?:(?:me|a|an|the|some)\s+)?(?:(?:youtube\s+)?video\s+(?:of|about|on|for)\s+|youtube\s+)?(.+?)[.!?]*$/i
  );

  if (playMatch && playMatch[1]) {
    let query = playMatch[1].trim();
    // Ignore trailing "on youtube" / "in the hud" / "right now"
    query = query
      .replace(/\s+(?:on youtube|in (?:the )?hud|right now|for me|please)$/i, '')
      .replace(/^(?:a|the|some)\s+/i, '')
      .trim();

    if (!query || query.length < 2) return null;
    if (/^(?:a\s+)?(?:timer|pomodoro|alarm|sound|sfx|chime|routine|mode|game)$/i.test(query)) {
      return null;
    }
    return { kind: 'play', query };
  }

  // Roman Urdu / casual: "<query> chalao" / "video chalao <query>"
  const urduPlay = cleaned.match(/^(?:koi\s+)?(.+?)\s+(?:chalao|chala do|lagao|laga do)[.!?]*$/i);
  if (urduPlay && urduPlay[1] && urduPlay[1].trim().length >= 2) {
    return { kind: 'play', query: urduPlay[1].trim() };
  }

  return null;
}

function extractTextRuns(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const record = node as { simpleText?: unknown; runs?: Array<{ text?: unknown }> };
  if (typeof record.simpleText === 'string') return record.simpleText.trim();
  if (Array.isArray(record.runs)) {
    return record.runs
      .map((r) => (typeof r?.text === 'string' ? r.text : ''))
      .join('')
      .trim();
  }
  return '';
}

function collectVideoRenderers(node: unknown, out: Record<string, unknown>[], depth = 0): void {
  if (!node || typeof node !== 'object' || depth > 14) return;
  if (Array.isArray(node)) {
    for (const item of node) collectVideoRenderers(item, out, depth + 1);
    return;
  }
  const obj = node as Record<string, unknown>;
  if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
    out.push(obj.videoRenderer as Record<string, unknown>);
    return;
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      collectVideoRenderers(val, out, depth + 1);
    }
  }
}

/**
 * Parses real YouTube search results HTML (ytInitialData JSON) into clean VideoResult items.
 */
export function parseYouTubeSearchHtml(html: string, limit = 8): VideoResult[] {
  if (!html || typeof html !== 'string') return [];

  const results: VideoResult[] = [];
  const seen = new Set<string>();

  const markerMatch = html.match(/var\s+ytInitialData\s*=\s*(\{[\s\S]*?\})\s*;\s*<\/script>/);
  const altMatch = !markerMatch ? html.match(/ytInitialData\s*=\s*(\{[\s\S]*?\})\s*;/) : null;
  const jsonText = markerMatch?.[1] ?? altMatch?.[1];

  if (jsonText) {
    try {
      const data = JSON.parse(jsonText) as unknown;
      const renderers: Record<string, unknown>[] = [];
      collectVideoRenderers(data, renderers);

      for (const vr of renderers) {
        const videoId = typeof vr.videoId === 'string' ? vr.videoId : '';
        if (!VIDEO_ID_RE.test(videoId) || seen.has(videoId)) continue;
        const title = extractTextRuns(vr.title);
        if (!title) continue;
        const channel = extractTextRuns(vr.ownerText) || extractTextRuns(vr.longBylineText) || 'YouTube';
        const duration = extractTextRuns(vr.lengthText) || undefined;
        seen.add(videoId);
        results.push({
          videoId,
          title,
          channel,
          duration,
          thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        });
        if (results.length >= limit) break;
      }
    } catch {
      // Fall through to lightweight regex extraction below
    }
  }

  if (results.length === 0) {
    const idRe = /"videoRenderer":\{"videoId":"([a-zA-Z0-9_-]{11})"[\s\S]{0,600}?"title":\{"runs":\[\{"text":"([^"]{1,160})"/g;
    let m: RegExpExecArray | null;
    while ((m = idRe.exec(html)) !== null && results.length < limit) {
      const videoId = m[1];
      if (!VIDEO_ID_RE.test(videoId) || seen.has(videoId)) continue;
      seen.add(videoId);
      results.push({
        videoId,
        title: m[2].replace(/\\u0026/g, '&').replace(/\\"/g, '"'),
        channel: 'YouTube',
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      });
    }
  }

  return results;
}
