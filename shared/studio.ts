export type ChatModelId = 'gemini-helium' | 'gemini-3.5-flash-lite';

export interface ChatModelOption {
  id: ChatModelId;
  label: string;
  tagline: string;
  speed: 'Balanced' | 'Ultra-fast';
}

export const CHAT_MODELS: ChatModelOption[] = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Flash Lite',
    tagline: 'Instant replies · low latency',
    speed: 'Ultra-fast',
  },
  {
    id: 'gemini-helium',
    label: 'Helium',
    tagline: 'Deeper reasoning · slower',
    speed: 'Balanced',
  },
];

export const ALLOWED_CHAT_MODEL_IDS = new Set<ChatModelId>(CHAT_MODELS.map((m) => m.id));

export function sanitizeChatModel(value: unknown): ChatModelId {
  if (typeof value === 'string' && ALLOWED_CHAT_MODEL_IDS.has(value as ChatModelId)) {
    return value as ChatModelId;
  }
  return 'gemini-3.5-flash-lite';
}

export interface EmbeddableItem {
  id: string;
  kind: 'memory' | 'todo' | 'chat' | 'note';
  title: string;
  text: string;
  meta?: string;
}

export interface SemanticSearchResult extends EmbeddableItem {
  score: number;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function rankBySimilarity<T extends EmbeddableItem>(
  queryVector: number[],
  items: Array<{ item: T; vector: number[] }>,
  limit = 10
): Array<T & { score: number }> {
  return items
    .map(({ item, vector }) => ({
      ...item,
      score: Math.max(-1, Math.min(1, cosineSimilarity(queryVector, vector))),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, limit));
}

export type DecisionKind = 'noul' | 'choice' | 'score';

export interface DecisionChoiceOption {
  label: string;
  probability: number;
}

export interface DecisionScoreBucket {
  index: number;
  label: string;
  probability: number;
}

export interface NormalizedDecisionResult {
  kind: DecisionKind;
  question: string;
  label?: string;
  yesProbability?: number;
  expectedScore?: number;
  minScore?: number;
  maxScore?: number;
  options?: DecisionChoiceOption[];
  buckets?: DecisionScoreBucket[];
  confidenceLabel: string;
}

export function parseDecisionConfidence(prob: number): string {
  if (!Number.isFinite(prob)) return 'Uncertain';
  if (prob >= 0.85) return 'Very high';
  if (prob >= 0.65) return 'High';
  if (prob >= 0.45) return 'Moderate';
  return 'Low';
}

export function normalizeDecisionResponse(
  kind: DecisionKind,
  question: string,
  raw: Record<string, unknown>,
  choiceLabels?: string[],
  scaleMax = 5
): NormalizedDecisionResult {
  if (kind === 'noul') {
    const yesProb =
      typeof raw.probability === 'number'
        ? raw.probability
        : typeof raw.yes_probability === 'number'
          ? raw.yes_probability
          : typeof raw.score === 'number'
            ? raw.score
            : 0.5;
    const clamped = Math.max(0, Math.min(1, yesProb));
    return {
      kind,
      question,
      yesProbability: clamped,
      label: clamped >= 0.5 ? 'YES' : 'NO',
      confidenceLabel: parseDecisionConfidence(Math.max(clamped, 1 - clamped)),
    };
  }

  if (kind === 'choice') {
    const rawProbs = Array.isArray(raw.probabilities)
      ? raw.probabilities
      : raw.scores && typeof raw.scores === 'object'
        ? Object.values(raw.scores as Record<string, number>)
        : [];
    const optionsMap =
      raw.probabilities && typeof raw.probabilities === 'object' && !Array.isArray(raw.probabilities)
        ? (raw.probabilities as Record<string, number>)
        : null;

    let options: DecisionChoiceOption[] = [];
    if (optionsMap) {
      options = Object.entries(optionsMap).map(([label, prob]) => ({
        label,
        probability: Math.max(0, Math.min(1, Number(prob) || 0)),
      }));
    } else if (choiceLabels && choiceLabels.length > 0) {
      options = choiceLabels.map((label, idx) => ({
        label,
        probability: Math.max(0, Math.min(1, Number(rawProbs[idx]) || 0)),
      }));
    }

    const total = options.reduce((acc, o) => acc + o.probability, 0);
    if (total > 0) {
      options = options.map((o) => ({ ...o, probability: o.probability / total }));
    }
    options.sort((a, b) => b.probability - a.probability);

    const winner = options[0];
    return {
      kind,
      question,
      label: typeof raw.choice === 'string' ? raw.choice : winner?.label ?? '—',
      options,
      confidenceLabel: parseDecisionConfidence(winner?.probability ?? 0),
    };
  }

  const rawBuckets = Array.isArray(raw.probabilities) ? raw.probabilities : [];
  const buckets: DecisionScoreBucket[] = rawBuckets.map((p, idx) => ({
    index: idx,
    label: String(idx),
    probability: Math.max(0, Math.min(1, Number(p) || 0)),
  }));
  const expected =
    typeof raw.expected_score === 'number'
      ? raw.expected_score
      : typeof raw.score === 'number'
        ? raw.score
        : buckets.reduce((acc, b) => acc + b.index * b.probability, 0);
  const topBucketProb = buckets.reduce((max, b) => Math.max(max, b.probability), 0);

  return {
    kind: 'score',
    question,
    expectedScore: Number(expected.toFixed(2)),
    minScore: 0,
    maxScore: Math.max(1, scaleMax),
    buckets,
    confidenceLabel: parseDecisionConfidence(topBucketProb || 0.7),
  };
}

export interface GroundedPlace {
  title: string;
  url: string;
  placeId?: string;
  reviewSnippet?: string;
}

export function extractGroundedPlaces(interaction: { steps?: unknown[] }): GroundedPlace[] {
  const seen = new Set<string>();
  const places: GroundedPlace[] = [];

  for (const step of (interaction.steps ?? []) as Array<Record<string, unknown>>) {
    if (step?.type === 'google_maps_result' && Array.isArray(step.results)) {
      for (const r of step.results as Array<Record<string, unknown>>) {
        const url = typeof r.url === 'string' ? r.url : '';
        const title = typeof r.title === 'string' ? r.title : typeof r.name === 'string' ? r.name : '';
        if (!url || !title || !/^https?:\/\//i.test(url)) continue;
        const key = `${title}|${url}`;
        if (seen.has(key)) continue;
        seen.add(key);
        places.push({
          title: title.slice(0, 120),
          url,
          placeId: typeof r.place_id === 'string' ? r.place_id : undefined,
          reviewSnippet: typeof r.snippet === 'string' ? r.snippet.slice(0, 200) : undefined,
        });
      }
    }

    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      for (const block of step.content as Array<{
        type?: string;
        annotations?: Array<Record<string, unknown>>;
      }>) {
        if (block?.type !== 'text' || !Array.isArray(block.annotations)) continue;
        for (const ann of block.annotations) {
          if (ann?.type === 'place_citation' || ann?.type === 'url_citation') {
            const url = typeof ann.url === 'string' ? ann.url : '';
            const title =
              typeof ann.name === 'string'
                ? ann.name
                : typeof ann.title === 'string'
                  ? ann.title
                  : '';
            if (!url || !title || !/^https?:\/\//i.test(url)) continue;
            const key = `${title}|${url}`;
            if (seen.has(key)) continue;
            seen.add(key);
            places.push({
              title: title.slice(0, 120),
              url,
              placeId: typeof ann.place_id === 'string' ? ann.place_id : undefined,
            });
          }
        }
      }
    }
  }

  return places.slice(0, 12);
}

export function pcm16Base64ToFloat32(base64: string): Float32Array {
  if (!base64) return new Float32Array(0);
  const bin = atob(base64);
  const byteCount = bin.length - (bin.length % 2);
  const samples = byteCount / 2;
  const out = new Float32Array(samples);
  for (let i = 0; i < samples; i += 1) {
    const lo = bin.charCodeAt(i * 2);
    const hi = bin.charCodeAt(i * 2 + 1);
    let val = (hi << 8) | lo;
    if (val >= 0x8000) val -= 0x10000;
    out[i] = val / 32768;
  }
  return out;
}

export function float32ToPcm16Base64(input: Float32Array): string {
  const buf = new Uint8Array(input.length * 2);
  const view = new DataView(buf.buffer);
  for (let i = 0; i < input.length; i += 1) {
    const s = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  let binary = '';
  for (let i = 0; i < buf.length; i += 1) {
    binary += String.fromCharCode(buf[i]);
  }
  return btoa(binary);
}
