import { useState } from 'react';
import { Loader2, Scale } from 'lucide-react';
import type { DecisionKind, NormalizedDecisionResult } from '../../shared/studio';
import { auth, authFetch } from '../lib/firebase';

export function DecisionsPanel() {
  const [kind, setKind] = useState<DecisionKind>('noul');
  const [inputText, setInputText] = useState('');
  const [question, setQuestion] = useState('Is this item urgent and blocking progress?');
  const [optionsRaw, setOptionsRaw] = useState('Engineering, Operations, Design, Finance, Other');
  const [rubricRaw, setRubricRaw] = useState(
    'Critical flaw\nNeeds revision\nWorkable baseline\nStrong execution\nExceptional'
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<NormalizedDecisionResult | null>(null);

  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !question.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const payload = {
        kind,
        input: inputText.trim(),
        question: question.trim(),
        options:
          kind === 'choice'
            ? optionsRaw
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : undefined,
        rubric:
          kind === 'score'
            ? rubricRaw
                .split('\n')
                .map((s) => s.trim())
                .filter(Boolean)
            : undefined,
      };

      const res = auth.currentUser
        ? await authFetch('/api/decide', {
            method: 'POST',
            body: JSON.stringify(payload),
          })
        : await fetch('/api/decide', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });

      const data = (await res.json()) as { decision?: NormalizedDecisionResult; error?: string };
      if (!res.ok) throw new Error(data.error || `Decisions API error (HTTP ${res.status})`);
      if (!data.decision) throw new Error('No decision returned.');
      setResult(data.decision);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to evaluate decision.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <form onSubmit={handleEvaluate} className="hud-panel flex flex-col gap-3 rounded-md p-4">
        <div>
          <h2 className="flex items-center gap-2 font-display text-sm font-semibold tracking-wider text-[#00f0ff]">
            <Scale className="h-4 w-4" />
            Sort, Score & Decide
          </h2>
          <p className="text-xs text-slate-400">
            Calibrated probabilities with zero output tokens via gemini-decision-2
          </p>
        </div>

        <div className="flex gap-1 rounded border border-white/15 bg-slate-950/70 p-0.5 text-xs">
          {(
            [
              { id: 'noul', label: 'Yes / No' },
              { id: 'choice', label: 'Classify Choice' },
              { id: 'score', label: 'Rubric Score' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => {
                setKind(mode.id);
                setResult(null);
                if (mode.id === 'noul') setQuestion('Is this item urgent and blocking progress?');
                if (mode.id === 'choice') setQuestion('Which team or category best fits this input?');
                if (mode.id === 'score') setQuestion('Rate the overall quality and readiness of this input.');
              }}
              className={`flex-1 rounded px-2 py-1.5 font-medium transition-colors ${
                kind === mode.id
                  ? 'bg-[#00f0ff] font-semibold text-[#060a0f]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        <label className="space-y-1 text-xs">
          <span className="text-slate-400">Input Text</span>
          <textarea
            rows={4}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Paste an email, ticket, proposal, draft, or task description..."
            className="w-full rounded border border-white/15 bg-slate-950/80 p-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#00f0ff] focus:outline-none"
          />
        </label>

        <label className="space-y-1 text-xs">
          <span className="text-slate-400">Decision Question</span>
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            className="w-full rounded border border-white/15 bg-slate-950/80 px-2.5 py-2 text-xs text-slate-100 focus:border-[#00f0ff] focus:outline-none"
          />
        </label>

        {kind === 'choice' && (
          <label className="space-y-1 text-xs">
            <span className="text-slate-400">Options (comma-separated)</span>
            <input
              type="text"
              value={optionsRaw}
              onChange={(e) => setOptionsRaw(e.target.value)}
              className="w-full rounded border border-white/15 bg-slate-950/80 px-2.5 py-2 text-xs text-slate-100 focus:border-[#00f0ff] focus:outline-none"
            />
          </label>
        )}

        {kind === 'score' && (
          <label className="space-y-1 text-xs">
            <span className="text-slate-400">Rubric Levels (lowest first, one per line)</span>
            <textarea
              rows={4}
              value={rubricRaw}
              onChange={(e) => setRubricRaw(e.target.value)}
              className="w-full rounded border border-white/15 bg-slate-950/80 p-2 text-xs text-slate-100 focus:border-[#00f0ff] focus:outline-none"
            />
          </label>
        )}

        <button
          type="submit"
          disabled={busy || !inputText.trim() || !question.trim()}
          className="inline-flex items-center justify-center gap-2 rounded bg-[#00f0ff] px-4 py-2 text-xs font-semibold text-[#060a0f] hover:bg-cyan-300 disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Evaluate Decision'}
        </button>

        {error && (
          <div className="rounded border border-rose-400/35 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
      </form>

      <div className="hud-panel flex flex-col gap-3 rounded-md p-4">
        <h3 className="font-display text-sm font-semibold tracking-wider text-[#ffb020]">
          Calibrated Output
        </h3>

        {!result && !busy && (
          <p className="rounded border border-white/10 bg-slate-950/60 p-4 text-xs text-slate-400">
            Submit any input on the left to compute calibrated probabilities with zero output tokens.
          </p>
        )}

        {result && result.kind === 'noul' && (
          <div className="space-y-3 rounded border border-white/10 bg-slate-950/70 p-4">
            <div className="flex items-baseline justify-between">
              <span className="font-display text-2xl font-bold text-[#00f0ff]">{result.label}</span>
              <span className="font-mono text-xs text-slate-400">
                Confidence: {result.confidenceLabel}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded bg-white/10">
              <div
                className="h-full bg-[#00f0ff]"
                style={{ width: `${Math.round((result.yesProbability ?? 0) * 100)}%` }}
              />
            </div>
            <p className="font-mono text-xs text-slate-300">
              P(yes) = {((result.yesProbability ?? 0) * 100).toFixed(1)}%
            </p>
          </div>
        )}

        {result && result.kind === 'choice' && (
          <div className="space-y-2.5 rounded border border-white/10 bg-slate-950/70 p-4">
            <div className="flex items-baseline justify-between">
              <span className="font-display text-lg font-bold text-[#00f0ff]">{result.label}</span>
              <span className="font-mono text-xs text-slate-400">
                Confidence: {result.confidenceLabel}
              </span>
            </div>
            {(result.options ?? []).map((opt) => (
              <div key={opt.label} className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-200">{opt.label}</span>
                  <span className="font-mono text-slate-400">
                    {(opt.probability * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded bg-white/10">
                  <div
                    className="h-full bg-[#00f0ff]"
                    style={{ width: `${Math.round(opt.probability * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {result && result.kind === 'score' && (
          <div className="space-y-3 rounded border border-white/10 bg-slate-950/70 p-4">
            <div className="flex items-baseline justify-between">
              <span className="font-display text-2xl font-bold text-[#ffb020]">
                {result.expectedScore} / {result.maxScore}
              </span>
              <span className="font-mono text-xs text-slate-400">
                Confidence: {result.confidenceLabel}
              </span>
            </div>
            {(result.buckets ?? []).map((bucket) => (
              <div key={bucket.index} className="space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-300">Level {bucket.label}</span>
                  <span className="font-mono text-slate-400">
                    {(bucket.probability * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded bg-white/10">
                  <div
                    className="h-full bg-[#ffb020]"
                    style={{ width: `${Math.round(bucket.probability * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
