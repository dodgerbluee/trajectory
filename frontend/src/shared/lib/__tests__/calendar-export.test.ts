import { describe, expect, it } from 'vitest';
import { buildIcs, getGoogleCalendarAddEventUrl } from '../calendar-export';

describe('buildIcs', () => {
  it('writes timed and all-day events with special characters escaped', () => {
    const ics = buildIcs([
      { title: 'Noah, cleaning', date: '2026-12-31', time: '9:30', location: 'Main; St', uid: 'visit-1' },
      { title: 'Checkup', date: '2026-12-31', uid: 'visit-2' },
      { title: 'Late', date: '2026-12-31', time: '23:15', uid: 'visit-3' },
    ]).split('\r\n');
    expect(ics).toContain('SUMMARY:Noah\\, cleaning');
    expect(ics).toContain('LOCATION:Main\\; St');
    expect(ics).toContain('DTSTART:20261231T093000');
    expect(ics).toContain('DTEND:20261231T103000');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231');
    expect(ics).toContain('DTEND;VALUE=DATE:20270101');
    expect(ics).toContain('DTEND:20270101T001500');
    expect(ics.filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(3);
  });
});

describe('getGoogleCalendarAddEventUrl', () => {
  const dates = (event: { date: string; time?: string }) =>
    new URL(getGoogleCalendarAddEventUrl({ title: 'Checkup', ...event })).searchParams.get('dates');

  it('ends an hour later, on the next day when that is past midnight', () => {
    expect(dates({ date: '2026-03-01', time: '09:30' })).toBe('20260301T093000/20260301T103000');
    expect(dates({ date: '2026-12-31', time: '23:15:00' })).toBe('20261231T231500/20270101T001500');
  });

  it('lasts all day without a time', () => {
    expect(dates({ date: '2026-02-28' })).toBe('20260228/20260301');
  });
});
