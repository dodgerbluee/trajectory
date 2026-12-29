import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { Theme } from '@radix-ui/themes';
import SearchDialog from '../SearchDialog';

vi.mock('@/contexts/HealthDataContext', () => ({
  useHealthData: () => ({
    people: [{ id: 2, name: 'Ella', date_of_birth: '2017-02-02' }],
    visits: [
      { id: 7, person_id: 2, visit_type: 'sick', visit_date: '2026-01-05', illnesses: ['strep'], notes: 'Rapid test' },
      { id: 8, person_id: 2, visit_type: 'dental', visit_date: '2026-01-06' },
    ],
    illnesses: [],
  }),
}));
vi.mock('@features/people/components', () => ({ PersonAvatar: () => null }));

function Where() {
  return <output>{useLocation().pathname}</output>;
}

describe('SearchDialog', () => {
  it('matches every word anywhere in a record and opens it with Enter', async () => {
    Element.prototype.scrollIntoView ??= () => {};
    const onOpenChange = vi.fn();
    render(
      <Theme>
        <MemoryRouter>
          <SearchDialog open onOpenChange={onOpenChange} />
          <Where />
        </MemoryRouter>
      </Theme>
    );
    const user = userEvent.setup();
    const box = screen.getByRole('combobox');
    await user.type(box, 'zzz');
    expect(screen.getByText(/Nothing matches/)).toBeInTheDocument();
    await user.clear(box);
    await user.type(box, 'ella rapid');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    await user.keyboard('{Enter}');
    expect(document.querySelector('output')).toHaveTextContent('/visits/7');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
