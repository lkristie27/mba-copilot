/**
 * The deadline tracker's calendar export: an .ics file the phone's calendar imports,
 * with reminders, so each deadline notifies the student.
 * Free of React and Next.js imports so `node --test` runs it directly.
 */

/** One dated deadline, as the backend's split_events returns it. */
export interface CalendarEvent {
  course: string;
  deliverable: string;
  date: string; // YYYY-MM-DD
  time: string | null; // HH:MM, 24-hour, local time; null for an all-day deadline
  source: string;
}

/** Text escaped for an iCalendar value (RFC 5545, section 3.3.11). */
export function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** A content line folded at 75 characters, continuation lines starting with a space. */
export function foldLine(line: string): string {
  if (line.length <= 75) return line;
  const parts = [line.slice(0, 75)];
  for (let i = 75; i < line.length; i += 74) parts.push(' ' + line.slice(i, i + 74));
  return parts.join('\r\n');
}

function compactDate(date: string): string {
  return date.replace(/-/g, '');
}

function nextDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10).replace(/-/g, '');
}

/** A stable id, so importing the file again updates events instead of duplicating them. */
function uid(e: CalendarEvent): string {
  const key = `${e.course}|${e.deliverable}|${e.date}`.toLowerCase();
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0;
  return `${compactDate(e.date)}-${(hash >>> 0).toString(16)}@mba-copilot`;
}

function alarm(trigger: string, text: string): string[] {
  return ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text}`, `TRIGGER:${trigger}`, 'END:VALARM'];
}

/**
 * The .ics file for these deadlines. A timed deadline lasts 30 minutes at local time and
 * reminds a day and two hours before. An all-day deadline reminds at 9am the day before
 * and 8am on the day.
 */
export function buildIcs(events: readonly CalendarEvent[], now: Date = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MBA Copilot//Deadline tracker//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];
  for (const e of events) {
    const title = escapeText(e.course ? `${e.course}: ${e.deliverable}` : e.deliverable);
    const reminder = escapeText(`Due: ${e.deliverable}`);
    lines.push('BEGIN:VEVENT', `UID:${uid(e)}`, `DTSTAMP:${stamp}`, `SUMMARY:${title}`);
    if (e.time) {
      const start = `${compactDate(e.date)}T${e.time.replace(':', '')}00`;
      lines.push(`DTSTART:${start}`, 'DURATION:PT30M');
      lines.push(...alarm('-P1D', reminder), ...alarm('-PT2H', reminder));
    } else {
      lines.push(`DTSTART;VALUE=DATE:${compactDate(e.date)}`, `DTEND;VALUE=DATE:${nextDay(e.date)}`);
      lines.push(...alarm('-PT15H', reminder), ...alarm('PT8H', reminder));
    }
    if (e.source) {
      lines.push(
        `DESCRIPTION:${escapeText(`From ${e.source} (MBA Copilot). Check the course page for the final date.`)}`,
      );
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
