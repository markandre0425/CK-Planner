import { Booking } from './types.js';

export interface ParsedIcsEvent {
  uid: string;
  summary: string;
  checkIn: string; // YYYY-MM-DD
  checkOut: string; // YYYY-MM-DD
  status?: string;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function unescapeIcsText(value: string): string {
  return value
    .replace(/\\n/gi, ' ')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

function isoDateToIcsDate(isoDate: string): string {
  return isoDate.replace(/-/g, '');
}

function formatUtcStamp(date: Date): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mi = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}${mm}${dd}T${hh}${mi}${ss}Z`;
}

function foldIcsLine(line: string): string {
  if (line.length <= 75) return line;
  const chunks: string[] = [];
  let remaining = line;
  chunks.push(remaining.slice(0, 75));
  remaining = remaining.slice(75);
  while (remaining.length > 0) {
    chunks.push(' ' + remaining.slice(0, 74));
    remaining = remaining.slice(74);
  }
  return chunks.join('\r\n');
}

export function generateBookingsIcs(bookings: Booking[]): string {
  const nowStamp = formatUtcStamp(new Date());
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CK Transient Inn//CK Planner Unit 4-224//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:CK Transient Inn - Unit 4-224',
    'X-WR-TIMEZONE:Asia/Manila',
  ];

  const activeBookings = bookings.filter(
    (b) => b.status !== 'cancelled' && /^\d{4}-\d{2}-\d{2}$/.test(b.when) && /^\d{4}-\d{2}-\d{2}$/.test(b.untilWhen)
  );

  for (const booking of activeBookings) {
    const uid = `${booking.id}@ck-planner.local`;
    const summary = escapeIcsText(`${booking.who} (${booking.where})`);
    const descParts = [
      `Guest: ${booking.who}`,
      `Platform: ${booking.where}`,
      `Status: ${booking.status}`,
    ];
    if (booking.notes) {
      descParts.push(`Notes: ${booking.notes}`);
    }
    const description = escapeIcsText(descParts.join('\n'));
    const icsStatus = booking.status === 'pending' ? 'TENTATIVE' : 'CONFIRMED';

    lines.push(
      'BEGIN:VEVENT',
      foldIcsLine(`UID:${uid}`),
      `DTSTAMP:${nowStamp}`,
      `DTSTART;VALUE=DATE:${isoDateToIcsDate(booking.when)}`,
      `DTEND;VALUE=DATE:${isoDateToIcsDate(booking.untilWhen)}`,
      foldIcsLine(`SUMMARY:${summary}`),
      foldIcsLine(`DESCRIPTION:${description}`),
      `STATUS:${icsStatus}`,
      'TRANSP:OPAQUE',
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR', '');
  return lines.join('\r\n');
}

function parseIcsDateValue(raw: string): string | null {
  const trimmed = raw.trim();
  const match = /^(\d{4})(\d{2})(\d{2})/.exec(trimmed);
  if (!match) return null;
  const [, yyyy, mm, dd] = match;
  const monthNum = Number(mm);
  const dayNum = Number(dd);
  if (monthNum < 1 || monthNum > 12 || dayNum < 1 || dayNum > 31) return null;
  return `${yyyy}-${mm}-${dd}`;
}

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function parseIcsEvents(rawIcs: string): ParsedIcsEvent[] {
  // Unfold RFC 5545 folded lines (CRLF/LF followed by single space or tab)
  const unfolded = rawIcs.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '');
  const rawLines = unfolded.split('\n');

  const events: ParsedIcsEvent[] = [];
  let inEvent = false;
  let uid = '';
  let summary = '';
  let dtStart = '';
  let dtEnd = '';
  let status = '';

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (trimmed === 'BEGIN:VEVENT') {
      inEvent = true;
      uid = '';
      summary = '';
      dtStart = '';
      dtEnd = '';
      status = '';
      continue;
    }

    if (trimmed === 'END:VEVENT') {
      if (inEvent && dtStart) {
        const checkIn = parseIcsDateValue(dtStart);
        let checkOut = dtEnd ? parseIcsDateValue(dtEnd) : null;
        if (checkIn) {
          if (!checkOut || checkOut <= checkIn) {
            checkOut = addDaysIso(checkIn, 1);
          }
          if (status.toUpperCase() !== 'CANCELLED') {
            events.push({
              uid: uid || `${checkIn}_${checkOut}_${summary}`,
              summary: unescapeIcsText(summary || 'External Reservation'),
              checkIn,
              checkOut,
              status: status || undefined,
            });
          }
        }
      }
      inEvent = false;
      continue;
    }

    if (!inEvent) continue;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) continue;

    const rawKey = trimmed.slice(0, colonIdx).toUpperCase();
    const keyName = rawKey.split(';')[0];
    const value = trimmed.slice(colonIdx + 1);

    if (keyName === 'UID') uid = value.trim();
    else if (keyName === 'SUMMARY') summary = value;
    else if (keyName === 'DTSTART') dtStart = value;
    else if (keyName === 'DTEND') dtEnd = value;
    else if (keyName === 'STATUS') status = value.trim();
  }

  return events;
}
