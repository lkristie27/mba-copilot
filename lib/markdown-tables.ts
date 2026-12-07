/**
 * Markdown tables, which react-markdown only renders with a plugin: the deadline tracker
 * answers with one. This splits an answer into text and table parts so the page can draw
 * tables itself. Free of React and Next.js imports so `node --test` runs it directly.
 */

export type Part = { kind: 'text'; text: string } | { kind: 'table'; header: string[]; rows: string[][] };

/** The cells of one `| a | b |` line, trimmed. */
export function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

const DIVIDER = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

/** The answer as text and table parts, in order. A table needs a header and a divider line. */
export function splitTables(markdown: string): Part[] {
  const lines = markdown.split('\n');
  const parts: Part[] = [];
  let text: string[] = [];
  const flush = () => {
    if (text.join('').trim()) parts.push({ kind: 'text', text: text.join('\n') });
    text = [];
  };
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes('|') && i + 1 < lines.length && DIVIDER.test(lines[i + 1])) {
      flush();
      const header = cells(lines[i]);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(cells(lines[i++]));
      i--;
      parts.push({ kind: 'table', header, rows });
    } else {
      text.push(lines[i]);
    }
  }
  flush();
  return parts;
}
