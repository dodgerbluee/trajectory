/**
 * Export events to iCalendar (.ics) for import into Google Calendar, Apple Calendar, etc.
 */

export interface CalendarEvent {
  /** Event title (e.g. "Emma, cleaning") */
  title: string;
  /** Date in YYYY-MM-DD format */
  date: string;
  /** "HH:MM", local. Without it the event lasts all day. */
  time?: string | null;
  location?: string | null;
  /** Unique id for the event (e.g. "visit-123@trajectory") */
  uid: string;
}

/** Escape special characters for ICS text (RFC 5545) */
function escapeIcsText(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

/** Convert YYYY-MM-DD to YYYYMMDD for ICS VALUE=DATE */
function toIcsDate(isoDate: string): string {
  return isoDate.replace(/-/g, '');
}

const pad = (n: number) => String(n).padStart(2, '0');

function icsEvent(event: CalendarEvent, dtstamp: string): string {
  const date = event.date.split('T')[0];
  const lines = ['BEGIN:VEVENT', `UID:${escapeIcsText(event.uid)}`, `DTSTAMP:${dtstamp}`];

  const time = /^(\d{1,2}):(\d{2})/.exec(event.time?.trim() ?? '');
  if (time) {
    const [h, m] = [Number(time[1]), time[2]];
    lines.push(
      `DTSTART:${toIcsDate(date)}T${pad(h)}${m}00`,
      `DTEND:${toIcsDate(date)}T${h === 23 ? '235900' : `${pad(h + 1)}${m}00`}`
    );
  } else {
    const end = new Date(`${date}T12:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 1);
    lines.push(
      `DTSTART;VALUE=DATE:${toIcsDate(date)}`,
      `DTEND;VALUE=DATE:${toIcsDate(end.toISOString().slice(0, 10))}`
    );
  }

  lines.push(`SUMMARY:${escapeIcsText(event.title)}`);
  if (event.location?.trim()) lines.push(`LOCATION:${escapeIcsText(event.location.trim())}`);
  lines.push('END:VEVENT');
  return lines.join('\r\n');
}

/** Build iCalendar (RFC 5545) content for one or more events. */
export function buildIcs(events: CalendarEvent[]): string {
  const dtstamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Trajectory//Visits//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...events.map((e) => icsEvent(e, dtstamp)),
    'END:VCALENDAR',
  ].join('\r\n');
}

/**
 * Build a Google Calendar "add event" URL. Opens in browser with event pre-filled; user clicks Save.
 * - All-day: date in YYYY-MM-DD, no time.
 * - Timed: date + time "HH:MM" (local); end is start + 1 hour.
 * - Location added to URL when provided.
 */
export function getGoogleCalendarAddEventUrl(event: {
  title: string;
  date: string;
  time?: string | null;
  location?: string | null;
}): string {
  const params = new URLSearchParams({ action: 'TEMPLATE', text: event.title });

  if (event.time && /^\d{1,2}:\d{2}$/.test(event.time.trim())) {
    const [h, m] = event.time.trim().split(':').map((s) => parseInt(s, 10));
    const datePart = event.date.replace(/-/g, '');
    const start = `${datePart}T${String(h).padStart(2, '0')}${String(m).padStart(2, '0')}00`;
    const endHour = h + 1;
    const endH = endHour >= 24 ? endHour - 24 : endHour;
    const end = `${datePart}T${String(endH).padStart(2, '0')}${String(m).padStart(2, '0')}00`;
    params.set('dates', `${start}/${end}`);
  } else {
    const start = event.date.replace(/-/g, '');
    const endDate = new Date(event.date + 'T12:00:00Z');
    endDate.setUTCDate(endDate.getUTCDate() + 1);
    const end =
      endDate.getUTCFullYear() +
      String(endDate.getUTCMonth() + 1).padStart(2, '0') +
      String(endDate.getUTCDate()).padStart(2, '0');
    params.set('dates', `${start}/${end}`);
  }

  if (event.location && event.location.trim()) {
    params.set('location', event.location.trim());
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/**
 * Trigger download of an .ics file in the browser.
 */
export function downloadIcs(icsContent: string, filename: string): void {
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.ics') ? filename : `${filename}.ics`;
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
