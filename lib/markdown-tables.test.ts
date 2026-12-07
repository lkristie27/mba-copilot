import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cells, splitTables } from './markdown-tables.ts';

test('a table between paragraphs is split out with its header and rows', () => {
  const md = 'Intro\n\n| Course | Due |\n|---|---|\n| B8609 | Dec 9 |\n| BA2 | Not stated |\n\nCheck these';
  const parts = splitTables(md);
  assert.equal(parts.length, 3);
  assert.deepEqual(parts[1], {
    kind: 'table',
    header: ['Course', 'Due'],
    rows: [
      ['B8609', 'Dec 9'],
      ['BA2', 'Not stated'],
    ],
  });
  assert.equal(parts[2].kind, 'text');
});

test('aligned dividers count, and text with a pipe but no divider stays text', () => {
  assert.equal(splitTables('| a | b |\n|:--|--:|\n| 1 | 2 |')[0].kind, 'table');
  assert.deepEqual(splitTables('a | b, not a table'), [{ kind: 'text', text: 'a | b, not a table' }]);
});

test('cells are trimmed and outer pipes are optional', () => {
  assert.deepEqual(cells('| a |  b |'), ['a', 'b']);
  assert.deepEqual(cells('a | b'), ['a', 'b']);
});
