import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Person, Visit } from '@shared/types/api';
import TrendsPage from '../TrendsPage';

const data = vi.hoisted(() => ({ people: [] as unknown[], visits: [] as unknown[] }));
vi.mock('@/contexts/HealthDataContext', () => ({
  useHealthData: () => ({ ...data, loading: false, error: null, reload: () => {} }),
}));

const person = (id: number, name: string, born: string) =>
  ({ id, name, date_of_birth: born, gender: 'male' }) as Person;
let nextId = 1;
const visit = (person_id: number, visit_date: string, height_value: number, height_percentile: number | null) =>
  ({ id: nextId++, person_id, visit_date, height_value, height_percentile }) as Visit;

const open = (url = '/trends') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <TrendsPage />
    </MemoryRouter>
  );

describe('TrendsPage', () => {
  beforeEach(() => {
    data.people = [person(1, 'Ada', '2015-01-01'), person(2, 'Ben', '2018-01-01'), person(3, 'Cy', '1980-01-01')];
    data.visits = [
      visit(1, '2020-01-01', 42, 50),
      visit(1, '2022-01-01', 48, 55),
      visit(2, '2022-01-01', 40, 30),
      visit(2, '2024-01-01', 46, 35),
      visit(3, '2024-01-01', 70, null),
    ];
  });

  it('opens with the kids overlaid on value and percentile charts', () => {
    open();
    expect(screen.getByRole('button', { name: 'Everyone' })).toHaveAttribute('aria-pressed', 'true');
    for (const name of [/^Height by age/, /^Height percentile by age/]) {
      const chart = screen.getByRole('button', { name });
      expect(chart).toHaveAccessibleName(expect.stringMatching(/Ada .*Ben /));
      expect(chart).not.toHaveAccessibleName(expect.stringContaining('Cy'));
    }
  });

  it('hides a person on every chart from any legend, and brings them back', () => {
    open();
    const legend = () => screen.getAllByRole('button', { name: 'Ben', pressed: undefined }).filter((b) => b.closest('[aria-label="People on the charts"]'));
    fireEvent.click(legend()[0]);
    expect(legend().map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false']);
    expect(screen.getByRole('button', { name: /^Height percentile by age/ })).not.toHaveAccessibleName(
      expect.stringContaining('Ben')
    );
    fireEvent.click(legend()[1]);
    expect(screen.getByRole('button', { name: /^Height by age/ })).toHaveAccessibleName(
      expect.stringContaining('Ben')
    );
  });

  it('still shows one person on their own', () => {
    open('/trends?person=2');
    expect(screen.getByRole('button', { name: /^Height for Ben/ })).toBeInTheDocument();
  });

  it('skips the overlay when only one person has measurements', () => {
    data.visits = data.visits.slice(0, 2);
    open();
    expect(screen.queryByRole('button', { name: 'Everyone' })).toBeNull();
    expect(screen.getByRole('button', { name: /^Height for Ada/ })).toBeInTheDocument();
  });

  it('lists everyone’s closest reading to the age under the pointer', () => {
    open();
    const chart = screen.getByRole('button', { name: /^Height by age/ });
    fireEvent.pointerMove(chart, { clientX: 40 });
    expect(within(chart).getByText(/^Around/)).toBeInTheDocument();
    expect(within(chart).getByText('Ada')).toBeInTheDocument();
    expect(within(chart).getByText('Ben')).toBeInTheDocument();
    fireEvent.pointerLeave(chart);
    expect(within(chart).queryByText(/^Around/)).toBeNull();
  });

  it('opens a bigger chart when one is pressed', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: /^Height by age/ }));
    const dialog = screen.getByRole('dialog', { name: 'Height' });
    expect(within(dialog).getByRole('img', { name: /^Height by age/ })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens the bigger chart from the keyboard', () => {
    open();
    const chart = screen.getByRole('button', { name: /^Height by age/ });
    chart.focus();
    expect(chart).toHaveFocus();
    fireEvent.keyDown(chart, { key: 'Enter' });
    expect(screen.getByRole('dialog', { name: 'Height' })).toBeInTheDocument();
  });
});
