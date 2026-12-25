import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInlineMarkdown, parseMarkdownBlocks, sanitizeLinkUrl } from './markdown';

test('sanitizeLinkUrl allows http/https and rejects javascript/data schemes', () => {
  assert.equal(sanitizeLinkUrl('https://example.com/docs'), 'https://example.com/docs');
  assert.equal(sanitizeLinkUrl('http://localhost:3000'), 'http://localhost:3000/');
  assert.equal(sanitizeLinkUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeLinkUrl('data:text/html,<script>alert(1)</script>'), null);
});

test('parseInlineMarkdown handles bold, italic, code, strike, and safe/unsafe links', () => {
  const tokens = parseInlineMarkdown(
    'Use **bold**, *italic*, ~~old~~, `npm test`, [Docs](https://example.com), and [Bad](javascript:void(0)).'
  );
  assert.ok(tokens.some((t) => t.type === 'bold'));
  assert.ok(tokens.some((t) => t.type === 'italic'));
  assert.ok(tokens.some((t) => t.type === 'strike'));
  assert.ok(tokens.some((t) => t.type === 'code' && t.value === 'npm test'));
  assert.ok(tokens.some((t) => t.type === 'link' && t.url === 'https://example.com/'));
  assert.ok(!tokens.some((t) => t.type === 'link' && t.url.includes('javascript:')));
});

test('parseMarkdownBlocks parses headings, code blocks, lists, blockquotes, hr, and tables', () => {
  const md = [
    '## Quick Plan',
    '',
    'Here is code:',
    '```ts',
    'const x: number = 42;',
    'console.log(x);',
    '```',
    '',
    '- First item',
    '- Second item',
    '',
    '1. Step one',
    '2. Step two',
    '',
    '> Remember to test.',
    '',
    '---',
    '',
    '| Mode | Speed |',
    '| --- | --- |',
    '| Concise | Fast |',
    '| Detailed | Deep |',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[0].type === 'heading' ? blocks[0].level : 0, 2);
  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[2].type, 'code');
  assert.equal(blocks[2].type === 'code' ? blocks[2].language : '', 'ts');
  assert.equal(blocks[2].type === 'code' ? blocks[2].code : '', 'const x: number = 42;\nconsole.log(x);');
  assert.equal(blocks[3].type, 'ul');
  assert.equal(blocks[3].type === 'ul' ? blocks[3].items.length : 0, 2);
  assert.equal(blocks[4].type, 'ol');
  assert.equal(blocks[5].type, 'blockquote');
  assert.equal(blocks[6].type, 'hr');
  assert.equal(blocks[7].type, 'table');
  assert.equal(blocks[7].type === 'table' ? blocks[7].rows.length : 0, 2);
});
