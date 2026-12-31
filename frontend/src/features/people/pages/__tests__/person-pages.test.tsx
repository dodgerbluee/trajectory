import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { openFormPage } from '@/test/form-page';
import { fail, fakeServer, ok, sentTo } from '@/test/server';
import EditPersonPage from '../EditPersonPage';
import PersonDetailPage from '../PersonDetailPage';

vi.mock('@/contexts/HealthDataContext', () => {
  const ada = {
    id: 1,
    family_id: 1,
    user_id: null,
    name: 'Ada',
    date_of_birth: '2015-01-01',
    gender: 'female',
    avatar: null,
    notes: 'Peanut allergy',
  };
  const health = {
    people: [ada],
    visits: [],
    illnesses: [],
    loading: false,
    error: null,
    reload: () => Promise.resolve(),
  };
  return { useHealthData: () => health };
});

const edit = () => openFormPage('/people/:id/edit', '/people/1/edit', <EditPersonPage />);

describe('editing a person', () => {
  it('clears notes that were deleted', async () => {
    const user = userEvent.setup();
    const calls = fakeServer({ 'PUT /api/people/1': () => ok({ id: 1 }) });
    const router = edit();
    await user.clear(screen.getByLabelText('Notes'));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/people/1'));
    expect(sentTo(calls, 'PUT /api/people/1')[0]).toMatchObject({ name: 'Ada', notes: null });
  });

  it('asks before leaving with unsaved changes', async () => {
    const user = userEvent.setup();
    const router = edit();
    const question = () => screen.getByRole('dialog', { name: 'Discard changes?' });
    await user.type(screen.getByLabelText('Name'), ' Lovelace');

    // Going to another page, for example with the browser's Back button
    await act(() => router.navigate('/elsewhere'));
    await user.click(within(question()).getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByLabelText('Name')).toHaveValue('Ada Lovelace');

    // Every way to close it asks the same
    for (const close of [
      () => user.keyboard('{Escape}'),
      () => user.click(screen.getByRole('button', { name: 'Cancel' })),
      () => user.click(screen.getByRole('button', { name: 'Close' })),
    ]) {
      await close();
      await user.click(within(question()).getByRole('button', { name: 'Keep editing' }));
      expect(screen.getByLabelText('Name')).toHaveValue('Ada Lovelace');
    }

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(within(question()).getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/people/1'));
  });

  it('leaves without asking when nothing changed', async () => {
    const router = edit();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/people/1'));
  });

  it('keeps what was typed when saving fails', async () => {
    const user = userEvent.setup();
    fakeServer({ 'PUT /api/people/1': () => fail(500, 'Database is down') });
    edit();
    await user.type(screen.getByLabelText('Name'), '!');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Database is down');
    expect(screen.getByLabelText('Name')).toHaveValue('Ada!');
  });
});

it('offers a way home when the person doesn’t exist', () => {
  fakeServer({});
  openFormPage('/people/:id', '/people/99', <PersonDetailPage />);
  expect(screen.getByText('We couldn’t find this person.')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Go home' })).toHaveAttribute('href', '/');
  expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
});
