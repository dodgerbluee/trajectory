import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { Theme } from '@radix-ui/themes';
import { expect, it, vi } from 'vitest';
import { fail, fakeServer, sentTo } from '@/test/server';
import { SelfRecordPromptModal } from '@features/people/components';
import type { FamilyRole } from '@shared/types/api';
import FamilySection from '../FamilySection';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 1 } }) }));
vi.mock('@/contexts/FamilyPermissionsContext', () => ({
  useFamilyPermissions: () => ({ canEdit: false, editableFamilies: [], canEditDetails: () => true, refreshPermissions: vi.fn() }),
}));

function Section({ role }: { role: FamilyRole }) {
  const [name, setName] = useState('Lee family');
  return (
    <Theme>
      <FamilySection
        family={{ id: 3, name, role, members: [], invites: [] }}
        people={[]}
        moveTargets={[]}
        isFirst
        notify={vi.fn()}
        onChanged={async () => setName('Lee and Park')}
      />
    </Theme>
  );
}
const noContent = () => new Response(null, { status: 204 });
const open = (page: React.ReactNode) =>
  render(<RouterProvider router={createMemoryRouter([{ path: '*', element: page }])} />);

it('renames a family in its heading, on Enter or on leaving it', async () => {
  const user = userEvent.setup();
  let answer = () => fail(400, 'That name is too long');
  const calls = fakeServer({ 'PATCH /api/families/3': () => answer() });
  open(<Section role="owner" />);
  const field = screen.getByLabelText('Family name');

  await user.type(field, 'x{Escape}');
  expect(field).toHaveValue('Lee family');
  await user.clear(field);
  await user.tab();
  expect(screen.getByRole('alert')).toHaveTextContent('Enter a name');
  expect(calls).toEqual([]);

  await user.type(field, 'Lee and Park{Enter}');
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('too long'));
  expect(field).toHaveValue('Lee and Park');
  answer = noContent;
  await user.tab();
  expect(await screen.findByRole('heading', { name: 'Lee and Park' })).toBeInTheDocument();
  expect(sentTo(calls, 'PATCH /api/families/3')).toEqual([{ name: 'Lee and Park' }, { name: 'Lee and Park' }]);
});

it('only lets the owner rename it', () => {
  open(<Section role="parent" />);
  expect(screen.getByRole('heading', { name: 'Lee family' })).toBeInTheDocument();
  expect(screen.queryByLabelText('Family name')).toBeNull();
});

it('asks before dropping a changed invite', async () => {
  const user = userEvent.setup();
  open(<Section role="owner" />);
  await user.click(screen.getByRole('button', { name: 'Invite someone' }));
  await user.click(screen.getAllByRole('radio')[1]);
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByRole('button', { name: 'Keep editing' })).toBeInTheDocument();
});

it('asks before dropping your own half-filled record, and only then stops offering it', async () => {
  const user = userEvent.setup();
  const calls = fakeServer({ 'POST /api/me/self-record/dismiss': noContent });
  const onResolved = vi.fn();
  open(
    <Theme>
      <SelfRecordPromptModal onResolved={onResolved} />
    </Theme>
  );
  await user.type(screen.getByLabelText(/^Name/), 'Sam');
  await user.click(screen.getByRole('button', { name: 'Not now' }));
  await user.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(screen.getByLabelText(/^Name/)).toHaveValue('Sam');
  expect([calls.length, onResolved.mock.calls.length]).toEqual([0, 0]);
});
