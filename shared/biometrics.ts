export interface FaceTemplate {
  signature: number[];
  histogram: number[];
}

export interface BiometricProfile {
  label: string;
  faceSignature: number[];
  faceHistogram: number[];
  extraTemplates?: FaceTemplate[];
  faceThumbnailDataUrl: string | null;
  faceMethod: 'camera' | 'upload' | 'fallback';
  voiceWaveform?: number[];
  voiceMethod?: 'mic' | 'calibrated';
  enrolledAt: string;
}

/**
 * Downsamples a raw time-domain or normalized amplitude array into a fixed-length
 * normalized signature vector in [0, 1].
 */
export function buildVoiceWaveformSignature(samples: number[], targetLength = 28): number[] {
  if (samples.length === 0) {
    return new Array<number>(targetLength).fill(0.5);
  }
  const out: number[] = [];
  const step = samples.length / targetLength;
  for (let i = 0; i < targetLength; i += 1) {
    const start = Math.floor(i * step);
    const end = Math.max(start + 1, Math.floor((i + 1) * step));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end && j < samples.length; j += 1) {
      sum += samples[j];
      count += 1;
    }
    const avg = count > 0 ? sum / count : 0.5;
    out.push(Number(Math.max(0, Math.min(1, avg)).toFixed(3)));
  }
  return out;
}

/**
 * Computes a cosine + L1 blended match percentage (0-100) between an enrolled
 * voiceprint waveform and a live microphone waveform.
 */
export function compareVoiceSignatures(enrolled: number[], candidate: number[]): number {
  const len = Math.min(enrolled.length, candidate.length);
  if (len === 0) return 0;

  let diffSum = 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (let i = 0; i < len; i += 1) {
    const a = enrolled[i] - 0.5;
    const b = candidate[i] - 0.5;
    diffSum += Math.abs(enrolled[i] - candidate[i]);
    dot += a * b;
    magA += a * a;
    magB += b * b;
  }

  const l1Score = Math.max(0, 1 - (diffSum / len) * 2.8);
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  const cosineScore = denom > 0.0001 ? Math.max(0, (dot / denom + 1) / 2) : 0.5;
  const blended = l1Score * 0.6 + cosineScore * 0.4;
  return Math.max(0, Math.min(100, Math.round(blended * 100)));
}

/**
 * Computes a compact illumination-normalized grid signature (48 values) and
 * RGB histogram (12 bins) from RGBA pixel bytes sampled from the center crop of a camera frame.
 */
export function extractFaceSignatureFromRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  gridCols = 8,
  gridRows = 6
): { signature: number[]; histogram: number[] } {
  const totalPixels = Math.max(1, width * height);
  const signature: number[] = [];
  const histogram = new Array<number>(12).fill(0);

  const cellW = Math.max(1, width / gridCols);
  const cellH = Math.max(1, height / gridRows);

  const rawGrid: number[] = [];
  let lumSum = 0;
  for (let gy = 0; gy < gridRows; gy += 1) {
    for (let gx = 0; gx < gridCols; gx += 1) {
      let cellSum = 0;
      let count = 0;
      const x0 = Math.floor(gx * cellW);
      const x1 = Math.min(width, Math.floor((gx + 1) * cellW));
      const y0 = Math.floor(gy * cellH);
      const y1 = Math.min(height, Math.floor((gy + 1) * cellH));

      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          const idx = (y * width + x) * 4;
          const r = rgba[idx] ?? 0;
          const g = rgba[idx + 1] ?? 0;
          const b = rgba[idx + 2] ?? 0;
          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          cellSum += lum;
          count += 1;
        }
      }
      const val = count > 0 ? cellSum / count : 0;
      rawGrid.push(val);
      lumSum += val;
    }
  }

  const meanLum = rawGrid.length > 0 ? lumSum / rawGrid.length : 0.5;
  let varianceSum = 0;
  for (const val of rawGrid) {
    const d = val - meanLum;
    varianceSum += d * d;
  }
  const std = Math.max(0.06, Math.sqrt(varianceSum / Math.max(1, rawGrid.length)));

  for (const val of rawGrid) {
    // Z-score mapped smoothly into [0, 1] for strong lighting/exposure invariance
    const norm = Math.max(0, Math.min(1, 0.5 + (val - meanLum) / (std * 3.0)));
    signature.push(Number(norm.toFixed(3)));
  }

  // Build coarse normalized RGB brightness histogram (4 bins per channel)
  for (let i = 0; i < rgba.length; i += 4) {
    const r = rgba[i] ?? 0;
    const g = rgba[i + 1] ?? 0;
    const b = rgba[i + 2] ?? 0;
    const rBin = Math.min(3, Math.floor(r / 64));
    const gBin = Math.min(3, Math.floor(g / 64));
    const bBin = Math.min(3, Math.floor(b / 64));
    histogram[rBin] += 1;
    histogram[4 + gBin] += 1;
    histogram[8 + bBin] += 1;
  }

  for (let k = 0; k < histogram.length; k += 1) {
    histogram[k] = Number((histogram[k] / totalPixels).toFixed(4));
  }

  return { signature, histogram };
}

function mirrorGrid(grid: number[], cols: number, rows: number): number[] {
  const out = new Array<number>(grid.length).fill(0.5);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      out[r * cols + (cols - 1 - c)] = grid[r * cols + c] ?? 0.5;
    }
  }
  return out;
}

function computeGridSimilarity(
  enrolled: number[],
  live: number[],
  cols: number,
  rows: number,
  dx: number,
  dy: number
): number {
  let diffSum = 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  let gradMatch = 0;
  let gradCount = 0;
  let count = 0;

  for (let r = 0; r < rows; r += 1) {
    const lr = r + dy;
    if (lr < 0 || lr >= rows) continue;
    for (let c = 0; c < cols; c += 1) {
      const lc = c + dx;
      if (lc < 0 || lc >= cols) continue;
      const a = enrolled[r * cols + c] ?? 0.5;
      const b = live[lr * cols + lc] ?? 0.5;
      diffSum += Math.abs(a - b);
      const ca = a - 0.5;
      const cb = b - 0.5;
      dot += ca * cb;
      magA += ca * ca;
      magB += cb * cb;
      count += 1;

      // Local horizontal structural gradient (invariant to global brightness shifts)
      if (c + 1 < cols && lc + 1 < cols) {
        const ga = (enrolled[r * cols + c + 1] ?? 0.5) - a;
        const gb = (live[lr * cols + lc + 1] ?? 0.5) - b;
        gradMatch += 1 - Math.min(1, Math.abs(ga - gb) * 1.6);
        gradCount += 1;
      }
    }
  }

  if (count === 0) return 0;
  const l1Score = Math.max(0, 1 - (diffSum / count) * 1.85);
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  const corrScore = denom > 0.0001 ? Math.max(0, dot / denom) : 0.5;
  const edgeScore = gradCount > 0 ? gradMatch / gradCount : 0.5;
  return l1Score * 0.34 + corrScore * 0.42 + edgeScore * 0.24;
}

/**
 * Compares an enrolled face grid + RGB histogram against a live frame signature
 * with tolerance for small head shifts, room-lighting changes, and mirror mismatches
 * (e.g. photo upload vs live webcam). Returns similarity in [0, 100].
 */
export function compareFaceSignatures(
  enrolledGrid: number[],
  enrolledHist: number[],
  liveGrid: number[],
  liveHist: number[],
  gridCols = 8,
  gridRows = 6
): number {
  const gLen = Math.min(enrolledGrid.length, liveGrid.length);
  const hLen = Math.min(enrolledHist.length, liveHist.length);
  if (gLen === 0 || hLen === 0) return 0;

  let bestGrid = 0;
  const candidates =
    gLen === gridCols * gridRows
      ? [liveGrid, mirrorGrid(liveGrid, gridCols, gridRows)]
      : [liveGrid];

  for (const cand of candidates) {
    if (gLen === gridCols * gridRows) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const shiftPenalty = dx === 0 && dy === 0 ? 0 : 0.025;
          const score = computeGridSimilarity(enrolledGrid, cand, gridCols, gridRows, dx, dy) - shiftPenalty;
          if (score > bestGrid) bestGrid = score;
        }
      }
    } else {
      bestGrid = Math.max(bestGrid, computeGridSimilarity(enrolledGrid, cand, gLen, 1, 0, 0));
    }
  }

  let histOverlap = 0;
  for (let j = 0; j < hLen; j += 1) {
    histOverlap += Math.min(enrolledHist[j], liveHist[j]);
  }
  const histScore = Math.max(0, Math.min(1, histOverlap / 3));

  const combined = bestGrid * 0.8 + histScore * 0.2;
  return Math.max(0, Math.min(100, Math.round(combined * 100)));
}

/**
 * Matches a live frame against the primary enrolled template plus any adaptive
 * lighting templates learned on prior logins, returning the best match percentage.
 */
export function compareFaceAgainstProfile(
  profile: BiometricProfile,
  liveGrid: number[],
  liveHist: number[]
): number {
  let best = compareFaceSignatures(
    profile.faceSignature,
    profile.faceHistogram,
    liveGrid,
    liveHist
  );
  if (Array.isArray(profile.extraTemplates)) {
    for (const tpl of profile.extraTemplates) {
      const score = compareFaceSignatures(tpl.signature, tpl.histogram, liveGrid, liveHist);
      if (score > best) best = score;
    }
  }
  return best;
}

/**
 * Smoothly adapts a biometric profile by recording up to 3 diverse lighting/angle
 * snapshots so future Face ID checks unlock instantaneously.
 */
export function addAdaptiveFaceTemplate(
  profile: BiometricProfile,
  signature: number[],
  histogram: number[],
  maxTemplates = 3
): BiometricProfile {
  const existing = Array.isArray(profile.extraTemplates) ? profile.extraTemplates : [];
  const nextTemplates: FaceTemplate[] = [{ signature, histogram }, ...existing].slice(0, maxTemplates);
  return {
    ...profile,
    extraTemplates: nextTemplates,
  };
}
