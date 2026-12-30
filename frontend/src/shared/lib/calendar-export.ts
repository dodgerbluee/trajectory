/**
 * Export events to iCalendar (.ics) for import into Google Calendar, Apple Calendar, etc.
 */

import { saveFile } from './save-file';

export interface CalendarEvent {
  /** Event title (e.g. "Emma, cleaning") */
  title: string;
  /** Date in YYYY-MM-DD format */
  date: string;
  /** "HH:MM" or "HH:MM:SS", local. Without it the event lasts all day. */
  time?: string | null;
  location?: string | null;
  /** Unique id for the event (e.g. "visit-123@trajectory") */
  uid: string;
}

/** Escape special characters for ICS text (RFC 5545) */
function escapeIcsText(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

/** Date-only for a whole day, or an hour starting at the time. Ends the next day when that runs past midnight. */
function startAndEnd(date: string, time?: string | null): { start: string; end: string; allDay: boolean } {
  const [day] = date.split('T');
  const at = /^(\d{1,2}):(\d{2})/.exec(time?.trim() ?? '');
  // Worked out in UTC only so that daylight saving can't shift it. The result has no time zone.
  const start = new Date(`${day}T${at ? `${at[1].padStart(2, '0')}:${at[2]}` : '00:00'}:00Z`);
  const end = new Date(start);
  end.setUTCHours(end.getUTCHours() + (at ? 1 : 24));
  const format = (d: Date) => d.toISOString().replace(/[-:]/g, '').slice(0, at ? 15 : 8);
  return { start: format(start), end: format(end), allDay: !at };
}

function icsEvent(event: CalendarEvent, dtstamp: string): string {
  const { start, end, allDay } = startAndEnd(event.date, event.time);
  const type = allDay ? ';VALUE=DATE' : '';
  const lines = [
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(event.uid)}`,
    `DTSTAMP:${dtstamp}`,
    `DTSTART${type}:${start}`,
    `DTEND${type}:${end}`,
  ];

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

/** Opens Google Calendar with the event filled in, for the user to save. */
export function getGoogleCalendarAddEventUrl(event: Omit<CalendarEvent, 'uid'>): string {
  const { start, end } = startAndEnd(event.date, event.time);
  const params = new URLSearchParams({ action: 'TEMPLATE', text: event.title, dates: `${start}/${end}` });
  if (event.location?.trim()) params.set('location', event.location.trim());
  return `https://calendar.google.com/calendar/render?${params}`;
}

export function downloadIcs(events: CalendarEvent[], filename: string): void {
  saveFile(new Blob([buildIcs(events)], { type: 'text/calendar;charset=utf-8' }), filename);
}
