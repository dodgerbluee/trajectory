import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { setUnits } from '@lib/units';
import type { Person } from '@shared/types/api';
import { emptyDraft, findProblem, type VisitDraft } from '../model';
import { MeasurementsSection } from '../sections';

const person = { id: 1, name: 'Ella', gender: 'female', date_of_birth: '2020-06-15' } as Person;
let saved: VisitDraft;

function Form({ start }: { start: Partial<VisitDraft> }) {
  const [draft, setDraft] = useState<VisitDraft>({ ...emptyDraft('wellness', '2025-06-15'), ...start });
  saved = draft;
  return (
    <MeasurementsSection
      person={person}
      draft={draft}
      set={(patch) => setDraft((d) => ({ ...d, ...patch }))}
      disabled={false}
      adult={false}
    />
  );
}

const box = (label: string) => screen.getByLabelText<HTMLInputElement>(label);

afterEach(() => setUnits('us'));

describe('measurements in a visit', () => {
  it('takes metric, stores US, and keeps what was typed', () => {
    setUnits('metric');
    render(<Form start={{ weight_value: 39, weight_ounces: 8 }} />);
    expect(box('Weight').value).toBe('17.92');
    expect(screen.queryByLabelText('Ounces')).toBeNull();

    fireEvent.change(box('Weight'), { target: { value: '18.25' } });
    fireEvent.change(box('Height'), { target: { value: '107.96' } });
    expect([box('Weight').value, box('Height').value]).toEqual(['18.25', '107.96']);
    expect(saved).toMatchObject({ weight_value: 40.23, weight_ounces: null, height_value: 42.5 });
  });

  it('suggests BMI and percentiles without saving them, and lets the doctor’s number win', () => {
    render(<Form start={{ height_value: 42.5, weight_value: 39.7 }} />);
    expect(box('BMI').placeholder).toBe('15.5 (auto)');
    expect(box('Height percentile').placeholder).toBe('52nd (auto)');
    expect(saved.height_percentile).toBeNull();
    expect(saved.bmi_value).toBeNull();

    fireEvent.change(box('Height percentile'), { target: { value: '40' } });
    expect(saved.height_percentile).toBe(40);
  });

  it('names limits in the units on screen', () => {
    setUnits('metric');
    const draft = { ...emptyDraft('sick', '2025-06-15'), illnesses: ['flu' as const], temperature: 120 };
    expect(findProblem(draft, ['illness'], false)).toBe('Temperature should be from 35 to 43.3.');
  });
});
