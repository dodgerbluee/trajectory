import { describe, expect, it } from 'vitest';
import type { Visit } from '@shared/types/api';
import { draftFromVisit, emptyDraft, findProblem, hasResults, openSections, toPayload } from '../model';

const draft = (type: Parameters<typeof emptyDraft>[0] = 'wellness') => emptyDraft(type, '2026-01-05');

describe('visit form model', () => {
  it('counts a zero as a result but not an unticked box', () => {
    expect(hasResults(draft('dental'))).toBe(false);
    expect(hasResults({ ...draft('dental'), xrays_taken: false })).toBe(false);
    expect(hasResults({ ...draft('dental'), cavities_found: 0 })).toBe(true);
  });

  it('opens the main section and any that hold something', () => {
    expect(openSections('sick', draft('sick'))).toEqual(['illness']);
    expect(openSections('sick', { ...draft('sick'), weight_value: 40, vaccines_administered: ['flu'] })).toEqual([
      'illness',
      'measurements',
      'vaccines',
    ]);
  });

  it('clears sections that were turned off', () => {
    const payload = toPayload(
      { ...draft(), height_value: 44, temperature: 101, vaccines_administered: ['flu'] },
      ['measurements'],
      false
    );
    expect(payload.height_value).toBe(44);
    expect(payload.temperature).toBeNull();
    expect(payload.vaccines_administered).toEqual([]);
  });

  it('sends only the appointment for an upcoming visit', () => {
    const payload = toPayload({ ...draft('dental'), location: 'Main St', cavities_found: 0 }, ['dental'], true);
    expect(Object.keys(payload).sort()).toEqual(
      ['doctor_name', 'location', 'notes', 'tags', 'title', 'visit_date', 'visit_time', 'visit_type']
    );
  });

  it('drops prescriptions left empty and asks for the rest of half-filled ones', () => {
    const blank = { medication: '', dosage: '', duration: '', notes: '' };
    const half = { ...blank, medication: 'Amoxicillin' };
    const sections = ['measurements', 'prescriptions'] as const;
    expect(findProblem({ ...draft(), prescriptions: [blank] }, [...sections], false)).toBeNull();
    expect(toPayload({ ...draft(), prescriptions: [blank] }, [...sections], false).prescriptions).toEqual([]);
    expect(findProblem({ ...draft(), prescriptions: [half] }, [...sections], false)).toMatch(/needs a name, a dose/);
  });

  it('says what is missing', () => {
    expect(findProblem({ ...draft(), visit_date: '' }, [], false)).toMatch(/date/);
    expect(findProblem(draft('sick'), ['illness'], false)).toMatch(/illness/);
    expect(findProblem(draft('sick'), ['illness'], true)).toBeNull();
    expect(findProblem(draft('injury'), ['injury'], false)).toMatch(/injury/);
  });

  it('catches numbers and dates that can’t be right, only in open sections', () => {
    const check = (over: object, section: Parameters<typeof findProblem>[1][number]) =>
      findProblem({ ...draft(), ...over }, [section], false);
    expect(check({ height_percentile: 101 }, 'measurements')).toBe('Height percentile should be from 0 to 100.');
    expect(check({ heart_rate: 20 }, 'measurements')).toMatch(/Heart rate/);
    expect(check({ heart_rate: 20 }, 'dental')).toBeNull();
    expect(check({ temperature: 38 }, 'illness')).toBe('Temperature should be from 95 to 110.');
    expect(check({ illness_start_date: '2026-01-06' }, 'illness')).toMatch(/start after/);
    expect(check({ illness_start_date: '2026-01-04', end_date: '2026-01-03' }, 'illness')).toMatch(/end before/);
    expect(check({ cavities_found: 1, cavities_filled: 2 }, 'dental')).toMatch(/filled than found/);
    expect(check({ cavities_found: 2, cavities_filled: 2 }, 'dental')).toBeNull();
    expect(check({ cavities_filled: 1 }, 'dental')).toBeNull();
  });

  it('reads an old visit, taking glasses from the field used before', () => {
    const visit = { visit_type: 'vision', visit_date: '2024-03-01T00:00:00.000Z', needs_glasses: true };
    const read = draftFromVisit(visit as unknown as Visit);
    expect(read.visit_date).toBe('2024-03-01');
    expect(read.ordered_glasses).toBe(true);
    expect(read.illnesses).toEqual([]);
  });
});
