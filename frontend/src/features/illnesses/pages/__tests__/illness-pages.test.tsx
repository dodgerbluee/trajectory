import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { openFormPage } from '@/test/form-page';
import { fakeServer, ok, sentTo } from '@/test/server';
import AddIllnessPage from '../AddIllnessPage';
import EditIllnessPage from '../EditIllnessPage';

vi.mock('@/contexts/HealthDataContext', () => {
  const flu = {
    id: 4,
    person_id: 1,
    illness_types: ['flu'],
    start_date: '2024-01-01',
    end_date: '2024-01-05',
    symptoms: 'Cough',
    temperature: 101.5,
    severity: 5,
    visit_id: null,
    notes: 'Rest',
    updated_at: '2024-01-06T10:00:00.000Z',
  };
  const health = {
    people: [{ id: 1, name: 'Ada', date_of_birth: '2015-01-01', gender: 'female', avatar: null }],
    visits: [],
    illnesses: [flu],
    loading: false,
    error: null,
    reload: () => Promise.resolve(),
  };
  return { useHealthData: () => health };
});

it('logs an illness', async () => {
  const user = userEvent.setup();
  const calls = fakeServer({ 'POST /api/illnesses': () => ok({ id: 9 }) });
  const router = openFormPage('/illnesses/new', '/illnesses/new', <AddIllnessPage />);

  await user.click(screen.getByRole('button', { name: 'Save illness' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Pick at least one illness.');

  await user.click(screen.getByRole('button', { name: 'Flu' }));
  fireEvent.change(screen.getByLabelText('Started'), { target: { value: '2024-02-01' } });
  await user.type(screen.getByLabelText('Notes'), 'Lots of water');
  await user.click(screen.getByRole('button', { name: 'Save illness' }));

  await waitFor(() => expect(router.state.location.pathname).toBe('/illnesses/9'));
  expect(sentTo(calls, 'POST /api/illnesses')).toEqual([
    expect.objectContaining({
      person_id: 1,
      illness_types: ['flu'],
      start_date: '2024-02-01',
      end_date: null,
      notes: 'Lots of water',
    }),
  ]);
});

it('clears what was deleted from a saved illness', async () => {
  const user = userEvent.setup();
  const calls = fakeServer({ 'PUT /api/illnesses/4': () => ok({ id: 4 }) });
  const router = openFormPage('/illnesses/:id/edit', '/illnesses/4/edit', <EditIllnessPage />);
  await user.clear(screen.getByLabelText('Symptoms'));
  await user.clear(screen.getByLabelText('Notes'));
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/illnesses/4'));
  expect(sentTo(calls, 'PUT /api/illnesses/4')[0]).toMatchObject({
    symptoms: null,
    notes: null,
    severity: 5,
    updated_at: '2024-01-06T10:00:00.000Z',
  });
});
