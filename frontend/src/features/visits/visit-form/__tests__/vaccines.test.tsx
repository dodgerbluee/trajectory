import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { emptyDraft, type VisitDraft } from '../model';
import { VaccinesSection } from '../sections';

let saved: VisitDraft;
function Form({ given }: { given: string[] }) {
  const [draft, setDraft] = useState<VisitDraft>({ ...emptyDraft('wellness', '2024-05-01'), vaccines_administered: given });
  saved = draft;
  return <VaccinesSection person={null} draft={draft} set={(p) => setDraft({ ...draft, ...p })} disabled={false} adult={false} />;
}

it('takes any vaccine, and keeps ones saved before the list changed', async () => {
  const user = userEvent.setup();
  render(<Form given={['PCV13']} />);
  expect(screen.getByRole('button', { name: 'PCV13', pressed: true })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'HPV' }));

  const other = screen.getByLabelText('Another vaccine');
  await user.type(other, '  Yellow   fever {Enter}');
  expect(other).toHaveValue('');
  // Typed another way, it is still the one on the list
  await user.type(other, 'mmr');
  await user.click(screen.getByRole('button', { name: 'Add' }));
  await user.type(other, 'Typhoid');
  await user.tab();
  expect(saved.vaccines_administered).toEqual(['PCV13', 'HPV', 'Yellow fever', 'MMR', 'Typhoid']);

  await user.click(screen.getByRole('button', { name: 'Typhoid' }));
  expect(screen.getByRole('button', { name: 'Typhoid', pressed: false })).toBeInTheDocument();
  expect(saved.vaccines_administered).not.toContain('Typhoid');
});
