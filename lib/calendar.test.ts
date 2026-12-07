import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIcs, escapeText, foldLine, type CalendarEvent } from './calendar.ts';

const NOW = new Date('2026-12-07T14:00:00Z');

const timed: CalendarEvent = {
  course: 'B8609',
  deliverable: 'Final deck',
  date: '2026-12-09',
  time: '14:20',
  source: 'Syllabus.pdf',
};

const allDay: CalendarEvent = { ...timed, deliverable: 'Pre-Session 6 Survey', time: null };

test('a timed deadline starts at local time, lasts 30 minutes, reminds a day and 2 hours before', () => {
  const ics = buildIcs([timed], NOW);
  assert.match(ics, /DTSTART:20261209T142000\r\n/);
  assert.match(ics, /DURATION:PT30M/);
  assert.match(ics, /TRIGGER:-P1D/);
  assert.match(ics, /TRIGGER:-PT2H/);
  assert.match(ics, /SUMMARY:B8609: Final deck/);
});

test('an all-day deadline spans the day and reminds the day before and that morning', () => {
  const ics = buildIcs([allDay], NOW);
  assert.match(ics, /DTSTART;VALUE=DATE:20261209/);
  assert.match(ics, /DTEND;VALUE=DATE:20261210/);
  assert.match(ics, /TRIGGER:-PT15H/);
  assert.match(ics, /TRIGGER:PT8H/);
});

test('the day after the last day of a month rolls over', () => {
  const ics = buildIcs([{ ...allDay, date: '2026-12-31' }], NOW);
  assert.match(ics, /DTEND;VALUE=DATE:20270101/);
});

test('the same deadline gets the same id, so a re-import updates instead of duplicating', () => {
  const uidOf = (ics: string) => ics.match(/UID:(.*)\r\n/)?.[1];
  assert.equal(uidOf(buildIcs([timed], NOW)), uidOf(buildIcs([{ ...timed, time: '09:00' }], NOW)));
  assert.notEqual(uidOf(buildIcs([timed], NOW)), uidOf(buildIcs([allDay], NOW)));
});

test('commas, semicolons and line breaks are escaped', () => {
  assert.equal(escapeText('a, b; c\nd\\e'), 'a\\, b\\; c\\nd\\\\e');
});

test('long lines fold at 75 characters', () => {
  const folded = foldLine('X'.repeat(160));
  const parts = folded.split('\r\n');
  assert.ok(parts.every((p) => p.length <= 75));
  assert.equal(parts.map((p, i) => (i ? p.slice(1) : p)).join(''), 'X'.repeat(160));
});

test('the file is a complete calendar with CRLF line ends', () => {
  const ics = buildIcs([timed, allDay], NOW);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal(ics.match(/BEGIN:VEVENT/g)?.length, 2);
  assert.ok(!/[^\r]\n/.test(ics));
});
