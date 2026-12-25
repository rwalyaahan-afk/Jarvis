export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; children: InlineToken[] }
  | { type: 'italic'; children: InlineToken[] }
  | { type: 'strike'; children: InlineToken[] }
  | { type: 'code'; value: string }
  | { type: 'link'; label: string; url: string };

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; children: InlineToken[] }
  | { type: 'code'; language: string; code: string }
  | { type: 'paragraph'; children: InlineToken[] }
  | { type: 'ul'; items: InlineToken[][] }
  | { type: 'ol'; items: InlineToken[][] }
  | { type: 'blockquote'; lines: InlineToken[][] }
  | { type: 'hr' }
  | { type: 'table'; headers: InlineToken[][]; rows: InlineToken[][][] };

export function sanitizeLinkUrl(raw: string): string | null {
  try {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function parseInlineMarkdown(input: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let cursor = 0;

  while (cursor < input.length) {
    // Inline code: `...`
    if (input[cursor] === '`') {
      const end = input.indexOf('`', cursor + 1);
      if (end !== -1) {
        tokens.push({ type: 'code', value: input.slice(cursor + 1, end) });
        cursor = end + 1;
        continue;
      }
    }

    // Link: [label](url)
    if (input[cursor] === '[') {
      const closeBracket = input.indexOf(']', cursor + 1);
      if (closeBracket !== -1 && input[closeBracket + 1] === '(') {
        const closeParen = input.indexOf(')', closeBracket + 2);
        if (closeParen !== -1) {
          const label = input.slice(cursor + 1, closeBracket);
          const url = input.slice(closeBracket + 2, closeParen);
          const safe = sanitizeLinkUrl(url);
          if (safe) {
            tokens.push({ type: 'link', label: label || safe, url: safe });
          } else {
            tokens.push({ type: 'text', value: label || url });
          }
          cursor = closeParen + 1;
          continue;
        }
      }
    }

    // Bold: **...**
    if (input.startsWith('**', cursor)) {
      const end = input.indexOf('**', cursor + 2);
      if (end !== -1 && end > cursor + 2) {
        tokens.push({ type: 'bold', children: parseInlineMarkdown(input.slice(cursor + 2, end)) });
        cursor = end + 2;
        continue;
      }
    }

    // Strikethrough: ~~...~~
    if (input.startsWith('~~', cursor)) {
      const end = input.indexOf('~~', cursor + 2);
      if (end !== -1 && end > cursor + 2) {
        tokens.push({ type: 'strike', children: parseInlineMarkdown(input.slice(cursor + 2, end)) });
        cursor = end + 2;
        continue;
      }
    }

    // Italic: *...* (avoid matching list/math lone asterisks)
    if (input[cursor] === '*' && input[cursor + 1] !== ' ' && input[cursor + 1] !== '*') {
      const end = input.indexOf('*', cursor + 1);
      if (end !== -1 && end > cursor + 1 && input[end - 1] !== ' ') {
        tokens.push({ type: 'italic', children: parseInlineMarkdown(input.slice(cursor + 1, end)) });
        cursor = end + 1;
        continue;
      }
    }

    // Plain text up to next special token
    const nextSpecial = findNextSpecial(input, cursor + 1);
    tokens.push({ type: 'text', value: input.slice(cursor, nextSpecial) });
    cursor = nextSpecial;
  }

  return mergeAdjacentText(tokens);
}

function findNextSpecial(input: string, from: number): number {
  for (let i = from; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === '`' || ch === '[' || ch === '*' || ch === '~') return i;
  }
  return input.length;
}

function mergeAdjacentText(tokens: InlineToken[]): InlineToken[] {
  const out: InlineToken[] = [];
  for (const tok of tokens) {
    const prev = out[out.length - 1];
    if (tok.type === 'text' && prev && prev.type === 'text') {
      prev.value += tok.value;
    } else {
      out.push(tok);
    }
  }
  return out;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length >= 2 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

export function parseMarkdownBlocks(raw: string): MarkdownBlock[] {
  const text = raw.replace(/\r\n/g, '\n');
  const lines = text.split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block ```lang
    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim().split(/\s+/)[0] || '';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing ```
      blocks.push({ type: 'code', language, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^([-*_]){3,}$/.test(trimmed.replace(/\s+/g, ''))) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Heading (# .. ####)
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      blocks.push({ type: 'heading', level, children: parseInlineMarkdown(headingMatch[2]) });
      i += 1;
      continue;
    }

    // GFM Table
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headerCells = splitTableRow(trimmed).map((cell) => parseInlineMarkdown(cell));
      i += 2;
      const rows: InlineToken[][][] = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push(splitTableRow(lines[i]).map((cell) => parseInlineMarkdown(cell)));
        i += 1;
      }
      blocks.push({ type: 'table', headers: headerCells, rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: InlineToken[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        const cleaned = lines[i].trim().replace(/^>\s?/, '');
        if (cleaned) quoteLines.push(parseInlineMarkdown(cleaned));
        i += 1;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: InlineToken[][] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(parseInlineMarkdown(lines[i].trim().replace(/^[-*+]\s+/, '')));
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: InlineToken[][] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(parseInlineMarkdown(lines[i].trim().replace(/^\d+\.\s+/, '')));
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph (collect consecutive non-special lines)
    const paraLines: string[] = [trimmed];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('>') &&
      !/^[-*+]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !/^([-*_]){3,}$/.test(lines[i].trim().replace(/\s+/g, ''))
    ) {
      if (
        lines[i].trim().includes('|') &&
        i + 1 < lines.length &&
        isTableSeparator(lines[i + 1])
      ) {
        break;
      }
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: 'paragraph', children: parseInlineMarkdown(paraLines.join('\n')) });
  }

  return blocks;
}
