export type SupportedDocExtension = '.pdf' | '.docx' | '.xlsx' | '.pptx';

export type DocAnalysisMode = 'summary' | 'extract' | 'qa';

export const MAX_DOC_BYTES = 20 * 1024 * 1024; // 20 MB

export const SUPPORTED_DOC_MIMES: Record<SupportedDocExtension, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

export const ALLOWED_DOC_MIME_SET = new Set<string>(Object.values(SUPPORTED_DOC_MIMES));

export const DOC_ACCEPT_ATTR =
  '.pdf,.docx,.xlsx,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation';

export interface DocStructuredEntry {
  label: string;
  value: string;
}

export interface DocAnalysisResult {
  fileName: string;
  mimeType: string;
  mode: DocAnalysisMode;
  model: string;
  summary: string;
  keyPoints: string[];
  structuredData: DocStructuredEntry[];
  answer?: string;
}

export function getDocExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx === -1) return '';
  return fileName.slice(idx).toLowerCase();
}

export function resolveDocumentMimeType(fileName: string, reportedMime?: string): string | null {
  const trimmed = (reportedMime ?? '').trim().toLowerCase().split(';')[0];
  if (ALLOWED_DOC_MIME_SET.has(trimmed)) {
    return trimmed;
  }
  const ext = getDocExtension(fileName) as SupportedDocExtension;
  if (ext in SUPPORTED_DOC_MIMES) {
    return SUPPORTED_DOC_MIMES[ext];
  }
  return null;
}

export function getDocFormatLabel(mimeType: string): string {
  if (mimeType === SUPPORTED_DOC_MIMES['.pdf']) return 'PDF';
  if (mimeType === SUPPORTED_DOC_MIMES['.docx']) return 'Word (.docx)';
  if (mimeType === SUPPORTED_DOC_MIMES['.xlsx']) return 'Excel (.xlsx)';
  if (mimeType === SUPPORTED_DOC_MIMES['.pptx']) return 'PowerPoint (.pptx)';
  return 'Document';
}

export function validateDocumentUpload(params: {
  name: string;
  mimeType?: string;
  sizeBytes: number;
}): { ok: true; mimeType: string } | { ok: false; error: string } {
  const mimeType = resolveDocumentMimeType(params.name, params.mimeType);
  if (!mimeType) {
    return {
      ok: false,
      error: 'Unsupported file type. Upload a PDF (.pdf), Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) file.',
    };
  }
  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return { ok: false, error: 'The selected file is empty.' };
  }
  if (params.sizeBytes > MAX_DOC_BYTES) {
    return { ok: false, error: 'File exceeds the 20 MB upload limit.' };
  }
  return { ok: true, mimeType };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function estimateBase64Bytes(base64: string): number {
  const clean = base64.replace(/\s+/g, '');
  if (!clean) return 0;
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}
