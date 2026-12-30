import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { openFormPage } from '@/test/form-page';
import { fakeServer, ok, sentTo } from '@/test/server';
import AddVisitPage from '../AddVisitPage';

vi.mock('@/contexts/HealthDataContext', () => {
  const health = {
    people: [{ id: 1, name: 'Ada', date_of_birth: '2015-01-01', gender: 'female', avatar: null }],
    visits: [],
    illnesses: [],
    loading: false,
    error: null,
    reload: () => Promise.resolve(),
  };
  return { useHealthData: () => health };
});

const open = () => openFormPage('/visits/new', '/visits/new', <AddVisitPage />);
const choose = (...files: File[]) =>
  fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files } });

describe('logging a visit', () => {
  it('saves what was filled in, then the attachments', async () => {
    const user = userEvent.setup();
    const calls = fakeServer({
      'POST /api/visits': () => ok({ id: 7 }),
      'POST /api/visits/7/attachments': () => ok({ id: 1 }),
    });
    const router = open();
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2024-05-01' } });
    await user.type(screen.getByLabelText('Doctor'), 'Dr. Lee');
    await user.type(screen.getByLabelText('Blood pressure'), '110/70');
    await user.type(screen.getByLabelText('Heart rate'), '80');
    choose(new File(['x'], 'results.pdf', { type: 'application/pdf' }));
    await screen.findByText('results.pdf');
    await user.click(screen.getByRole('button', { name: 'Save wellness visit' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/visits/7'));
    expect(sentTo(calls, 'POST /api/visits')[0]).toMatchObject({
      person_id: 1,
      visit_type: 'wellness',
      visit_date: '2024-05-01',
      doctor_name: 'Dr. Lee',
      blood_pressure: '110/70',
      heart_rate: 80,
    });
    expect(calls.map((c) => c.path)).toContain('/api/visits/7/attachments');
  });

  it('refuses files the server would refuse, before anything is saved', async () => {
    open();
    choose(new File(['x'], 'photo.heic', { type: 'image/heic' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('photo.heic is not a JPEG, PNG, GIF, WebP or PDF.');

    const big = new File(['x'], 'scan.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 });
    choose(big);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('scan.pdf is over 10 MB.'));
    expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull();
  });
});
