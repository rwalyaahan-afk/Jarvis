import { useRef, useState } from 'react';
import {
  Check,
  Copy,
  FileSpreadsheet,
  FileText,
  Loader2,
  MessageSquareText,
  Presentation,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DOC_ACCEPT_ATTR,
  SUPPORTED_DOC_MIMES,
  formatFileSize,
  getDocFormatLabel,
  validateDocumentUpload,
  type DocAnalysisMode,
  type DocAnalysisResult,
} from '../../shared/docs';

interface LoadedDoc {
  name: string;
  mimeType: string;
  sizeBytes: number;
  base64: string;
}

interface DocAnalyzerPanelProps {
  onToast: (title: string, detail: string) => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result ?? '');
      const comma = raw.indexOf(',');
      resolve(comma >= 0 ? raw.slice(comma + 1) : raw);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function formatIcon(mimeType: string) {
  if (mimeType === SUPPORTED_DOC_MIMES['.xlsx']) return FileSpreadsheet;
  if (mimeType === SUPPORTED_DOC_MIMES['.pptx']) return Presentation;
  return FileText;
}

export function DocAnalyzerPanel({ onToast }: DocAnalyzerPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [doc, setDoc] = useState<LoadedDoc | null>(null);
  const [mode, setMode] = useState<DocAnalysisMode>('summary');
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DocAnalysisResult | null>(null);
  const [copied, setCopied] = useState(false);

  const handleFile = async (file: File | null | undefined) => {
    if (!file) return;
    setError(null);
    const check = validateDocumentUpload({
      name: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
    });
    if (!check.ok) {
      setError(check.error);
      onToast('File Rejected', check.error);
      return;
    }
    try {
      const base64 = await readFileAsBase64(file);
      setDoc({
        name: file.name,
        mimeType: check.mimeType,
        sizeBytes: file.size,
        base64,
      });
      setResult(null);
      onToast('File Loaded', `${file.name} (${formatFileSize(file.size)}) ready for analysis.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to read file.';
      setError(msg);
    }
  };

  const handleAnalyze = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!doc || busy) return;
    if (mode === 'qa' && !question.trim()) {
      setError('Enter a question to ask about the uploaded file.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/docs/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: doc.name,
          mimeType: doc.mimeType,
          dataBase64: doc.base64,
          mode,
          question: question.trim(),
        }),
      });
      const data = (await res.json()) as Partial<DocAnalysisResult> & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || `Document analysis failed (HTTP ${res.status}).`);
      }
      setResult({
        fileName: data.fileName || doc.name,
        mimeType: data.mimeType || doc.mimeType,
        mode: data.mode || mode,
        model: data.model || 'gemini-helium',
        summary: data.summary || '',
        keyPoints: Array.isArray(data.keyPoints) ? data.keyPoints : [],
        structuredData: Array.isArray(data.structuredData) ? data.structuredData : [],
        answer: data.answer,
      });
      onToast('Analysis Complete', `Grounded insights extracted from ${doc.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document analysis failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyJson = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(result, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      onToast('Copied', 'Structured analysis JSON copied to clipboard.');
    } catch {
      onToast('Copy Failed', 'Clipboard permission is unavailable.');
    }
  };

  const DocIcon = doc ? formatIcon(doc.mimeType) : FileText;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
      {/* Left: Upload & Controls */}
      <div className="hud-panel space-y-4 rounded-md p-4">
        <div>
          <h2 className="flex items-center gap-2 font-display text-sm font-semibold tracking-wider text-[#00f0ff]">
            <FileText className="h-4 w-4" />
            Analyze Docs & Files
          </h2>
          <p className="text-xs text-slate-400">
            Upload PDF (.pdf), Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) files up to 20 MB for grounded summarization, data extraction, and Q&amp;A via gemini-helium
          </p>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept={DOC_ACCEPT_ATTR}
          className="sr-only"
          onChange={(e) => {
            handleFile(e.target.files?.[0]).catch(() => {});
            e.target.value = '';
          }}
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFile(e.dataTransfer.files?.[0]).catch(() => {});
          }}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed px-4 py-8 text-center transition-colors ${
            dragging
              ? 'border-[#00f0ff] bg-[#00f0ff]/10'
              : 'border-white/20 bg-slate-950/60 hover:border-[#00f0ff]/50'
          }`}
        >
          <Upload className="h-6 w-6 text-[#00f0ff]" />
          <p className="text-xs font-medium text-slate-100">
            Drop a document here or click to browse
          </p>
          <p className="font-mono text-[11px] text-slate-400">
            .PDF · .DOCX · .XLSX · .PPTX (max 20 MB)
          </p>
        </div>

        {doc && (
          <div className="flex items-center justify-between gap-3 rounded border border-[#00f0ff]/30 bg-slate-950/80 px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <DocIcon className="h-4 w-4 shrink-0 text-[#00f0ff]" />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">{doc.name}</p>
                <p className="font-mono text-[10px] text-slate-400">
                  {getDocFormatLabel(doc.mimeType)} · {formatFileSize(doc.sizeBytes)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setDoc(null);
                setResult(null);
                setError(null);
              }}
              aria-label="Remove uploaded file"
              className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <form onSubmit={handleAnalyze} className="space-y-3">
          <div className="flex flex-wrap gap-1 rounded border border-white/15 bg-slate-950/80 p-0.5">
            {(
              [
                { id: 'summary', label: 'Summarize' },
                { id: 'extract', label: 'Extract Data' },
                { id: 'qa', label: 'Ask Question' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                aria-pressed={mode === opt.id}
                className={`flex-1 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  mode === opt.id
                    ? 'bg-[#00f0ff] font-semibold text-[#060a0f]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <textarea
            rows={3}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={
              mode === 'qa'
                ? 'Ask a specific question grounded in the uploaded file...'
                : mode === 'extract'
                  ? 'Optional: list specific fields, metrics, dates, or tables to pull out...'
                  : 'Optional: focus the summary on a specific section or audience...'
            }
            className="w-full rounded border border-white/15 bg-slate-950/80 p-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#00f0ff] focus:outline-none"
          />

          <button
            type="submit"
            disabled={!doc || busy}
            className="inline-flex w-full items-center justify-center gap-2 rounded bg-[#00f0ff] px-4 py-2 text-xs font-semibold text-[#060a0f] hover:bg-cyan-300 disabled:opacity-45"
          >
            {busy ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Analyzing with gemini-helium...
              </>
            ) : (
              <>
                <MessageSquareText className="h-3.5 w-3.5" />
                Analyze Document
              </>
            )}
          </button>
        </form>

        {error && (
          <div className="rounded border border-rose-400/35 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
      </div>

      {/* Right: Grounded Results */}
      <div className="hud-panel flex flex-col gap-3 rounded-md p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold tracking-wider text-[#ffb020]">
            Grounded Output
          </h3>
          {result && (
            <button
              type="button"
              onClick={() => handleCopyJson().catch(() => {})}
              className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
              {copied ? 'Copied JSON' : 'Copy JSON'}
            </button>
          )}
        </div>

        {!result && !busy && (
          <div className="flex flex-1 flex-col items-center justify-center rounded border border-white/10 bg-slate-950/50 p-8 text-center">
            <FileText className="h-8 w-8 text-slate-600" />
            <p className="mt-2 text-xs text-slate-400">
              Upload any PDF, Word document, Excel workbook, or PowerPoint deck to see a concise summary, key takeaways, structured facts, and grounded answers here.
            </p>
          </div>
        )}

        {busy && (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded border border-white/10 bg-slate-950/50 p-8 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#00f0ff]" />
            <p className="text-xs text-slate-300">
              Reading {doc?.name} and extracting grounded insights...
            </p>
          </div>
        )}

        {result && !busy && (
          <div className="space-y-3 overflow-y-auto">
            {result.answer && (
              <div className="rounded border border-[#00f0ff]/35 bg-[#00f0ff]/10 p-3">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[#00f0ff]">
                  Direct Answer
                </p>
                <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-100">
                  {result.answer}
                </p>
              </div>
            )}

            <div className="rounded border border-white/10 bg-slate-950/70 p-3">
              <p className="font-mono text-[10px] uppercase tracking-wider text-[#ffb020]">
                Executive Summary
              </p>
              <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-200">
                {result.summary}
              </p>
            </div>

            {result.keyPoints.length > 0 && (
              <div className="rounded border border-white/10 bg-slate-950/70 p-3">
                <p className="font-mono text-[10px] uppercase tracking-wider text-emerald-300">
                  Key Points
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-slate-200">
                  {result.keyPoints.map((pt, idx) => (
                    <li key={idx}>{pt}</li>
                  ))}
                </ul>
              </div>
            )}

            {result.structuredData.length > 0 && (
              <div className="rounded border border-white/10 bg-slate-950/70 p-3">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[#00f0ff]">
                  Extracted Structured Data
                </p>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400">
                        <th className="py-1.5 pr-3 font-medium">Field</th>
                        <th className="py-1.5 font-medium">Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {result.structuredData.map((row, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 pr-3 font-mono text-[11px] text-slate-300">
                            {row.label}
                          </td>
                          <td className="py-1.5 text-slate-100">{row.value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
