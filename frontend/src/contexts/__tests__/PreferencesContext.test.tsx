import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PreferencesProvider, usePreferences } from '../PreferencesContext';

const api = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn() }));
vi.mock('../../shared/lib/api-client', () => ({ preferencesApi: api }));
vi.mock('../AuthContext', () => {
  const user = { id: 1 };
  return { useAuth: () => ({ user }) };
});

function Probe() {
  const { accent, setAccent } = usePreferences();
  return <button onClick={() => setAccent('plum')}>{accent}</button>;
}

const saved = (accent: string | null) =>
  api.get.mockResolvedValue({ data: { theme: 'dark', date_format: 'MM/DD/YYYY', accent } });
const open = () =>
  render(
    <PreferencesProvider>
      <Probe />
    </PreferencesProvider>
  );

describe('accent color', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    api.update.mockResolvedValue({});
  });

  it('uses the account color over the one on this device', async () => {
    localStorage.setItem('accent', 'amber');
    saved('jade');
    open();
    await waitFor(() => expect(screen.getByRole('button')).toHaveTextContent('jade'));
    expect(localStorage.getItem('accent')).toBe('jade');
    expect(api.update).not.toHaveBeenCalled();
  });

  it('moves a color picked on this device to an account without one', async () => {
    localStorage.setItem('accent', 'amber');
    saved(null);
    open();
    await waitFor(() => expect(api.update).toHaveBeenCalledWith({ accent: 'amber' }));
    expect(screen.getByRole('button')).toHaveTextContent('amber');
  });

  it('saves a new pick to the account', async () => {
    saved(null);
    open();
    await act(async () => screen.getByRole('button').click());
    expect(api.update).toHaveBeenCalledWith({ accent: 'plum' });
  });
});
