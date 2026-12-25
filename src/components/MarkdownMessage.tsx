import { useState, type ReactNode } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import {
  parseMarkdownBlocks,
  type InlineToken,
  type MarkdownBlock,
} from '../../shared/markdown';

interface MarkdownMessageProps {
  text: string;
  compact?: boolean;
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="my-2 overflow-hidden rounded-md border border-white/15 bg-[#030712]/90">
      <div className="flex items-center justify-between border-b border-white/10 bg-white/5 px-3 py-1.5">
        <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={`Copy ${language || 'code'} block`}
          className="inline-flex items-center gap-1 rounded border border-white/15 px-2 py-0.5 font-mono text-[10px] text-slate-200 transition-colors hover:bg-white/10"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-300" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              Copy
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto px-3 py-2.5 font-mono text-[12px] leading-relaxed text-cyan-100">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInlineTokens(tokens: InlineToken[], keyPrefix: string): ReactNode[] {
  return tokens.map((tok, i) => {
    const key = `${keyPrefix}-${i}`;
    switch (tok.type) {
      case 'bold':
        return (
          <strong key={key} className="font-semibold text-white">
            {renderInlineTokens(tok.children, key)}
          </strong>
        );
      case 'italic':
        return (
          <em key={key} className="italic text-slate-200">
            {renderInlineTokens(tok.children, key)}
          </em>
        );
      case 'strike':
        return (
          <del key={key} className="text-slate-400 line-through">
            {renderInlineTokens(tok.children, key)}
          </del>
        );
      case 'code':
        return (
          <code
            key={key}
            className="rounded border border-white/15 bg-white/10 px-1.5 py-0.5 font-mono text-[0.88em] hud-accent-text"
          >
            {tok.value}
          </code>
        );
      case 'link':
        return (
          <a
            key={key}
            href={tok.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 underline decoration-cyan-400/60 underline-offset-2 hud-accent-text hover:decoration-cyan-300"
          >
            {tok.label}
            <ExternalLink className="h-3 w-3 shrink-0 opacity-80" />
          </a>
        );
      default:
        return <span key={key}>{tok.value}</span>;
    }
  });
}

function renderBlock(block: MarkdownBlock, idx: number, compact: boolean): ReactNode {
  const key = `blk-${idx}`;
  switch (block.type) {
    case 'code':
      return <CodeBlock key={key} language={block.language} code={block.code} />;
    case 'heading': {
      const cls =
        block.level === 1
          ? 'text-base font-bold text-white mt-2.5 mb-1'
          : block.level === 2
            ? 'text-[15px] font-semibold hud-accent-text mt-2.5 mb-1'
            : 'text-sm font-semibold text-slate-100 mt-2 mb-0.5';
      return (
        <div key={key} role="heading" aria-level={block.level} className={cls}>
          {renderInlineTokens(block.children, key)}
        </div>
      );
    }
    case 'ul':
      return (
        <ul key={key} className="my-1.5 list-disc space-y-1 pl-5 text-slate-100">
          {block.items.map((item, i) => (
            <li key={`${key}-li-${i}`}>{renderInlineTokens(item, `${key}-li-${i}`)}</li>
          ))}
        </ul>
      );
    case 'ol':
      return (
        <ol key={key} className="my-1.5 list-decimal space-y-1 pl-5 text-slate-100">
          {block.items.map((item, i) => (
            <li key={`${key}-li-${i}`}>{renderInlineTokens(item, `${key}-li-${i}`)}</li>
          ))}
        </ol>
      );
    case 'blockquote':
      return (
        <blockquote
          key={key}
          className="my-2 border-l-2 border-white/35 bg-white/5 px-3 py-1.5 text-slate-200 italic"
        >
          {block.lines.map((line, i) => (
            <p key={`${key}-q-${i}`}>{renderInlineTokens(line, `${key}-q-${i}`)}</p>
          ))}
        </blockquote>
      );
    case 'hr':
      return <hr key={key} className="my-2.5 border-white/15" />;
    case 'table':
      return (
        <div key={key} className="my-2 overflow-x-auto rounded border border-white/15">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-white/10">
              <tr>
                {block.headers.map((cell, i) => (
                  <th
                    key={`${key}-th-${i}`}
                    className="border-b border-white/15 px-2.5 py-1.5 font-semibold hud-accent-text"
                  >
                    {renderInlineTokens(cell, `${key}-th-${i}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rIdx) => (
                <tr key={`${key}-tr-${rIdx}`} className="odd:bg-slate-950/40">
                  {row.map((cell, cIdx) => (
                    <td
                      key={`${key}-td-${rIdx}-${cIdx}`}
                      className="border-b border-white/10 px-2.5 py-1.5 text-slate-200"
                    >
                      {renderInlineTokens(cell, `${key}-td-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    default:
      return (
        <p key={key} className={`whitespace-pre-wrap ${compact ? 'my-1' : 'my-1.5'}`}>
          {renderInlineTokens(block.children, key)}
        </p>
      );
  }
}

export function MarkdownMessage({ text, compact = false }: MarkdownMessageProps) {
  const blocks = parseMarkdownBlocks(text);
  return (
    <div className="space-y-0.5 break-words leading-relaxed">
      {blocks.map((block, idx) => renderBlock(block, idx, compact))}
    </div>
  );
}
