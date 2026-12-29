import { describe, expect, it } from 'vitest';
import { buildIcs } from '../calendar-export';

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
    expect(ics).toContain('DTEND:20261231T235900');
    expect(ics.filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(3);
  });
});
