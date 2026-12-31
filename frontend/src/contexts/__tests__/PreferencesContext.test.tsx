import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PreferencesProvider, usePreferences } from '../PreferencesContext';

const api = vi.hoisted(() => ({ getPreferences: vi.fn(), updatePreferences: vi.fn(), addContributorBadge: vi.fn() }));
vi.mock('@lib/api', () => ({ accountApi: api }));
vi.mock('../AuthContext', () => {
  const user = { id: 1 };
  return { useAuth: () => ({ user }) };
});

function Probe() {
  const { accent, setAccent, theme, setTheme } = usePreferences();
  return (
    <>
      <button onClick={() => setAccent('plum')}>{accent}</button>
      <input type="checkbox" aria-label={theme} onChange={() => setTheme('light')} />
    </>
  );
}

const saved = (accent: string | null) =>
  api.getPreferences.mockResolvedValue({ data: { theme: 'dark', date_format: 'MM/DD/YYYY', accent } });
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
    api.updatePreferences.mockResolvedValue({});
  });

  it('uses the account color over the one on this device', async () => {
    localStorage.setItem('accent', 'amber');
    saved('jade');
    open();
    await waitFor(() => expect(screen.getByRole('button')).toHaveTextContent('jade'));
    expect(localStorage.getItem('accent')).toBe('jade');
    expect(api.updatePreferences).not.toHaveBeenCalled();
  });

  it('moves a color picked on this device to an account without one', async () => {
    localStorage.setItem('accent', 'amber');
    saved(null);
    open();
    await waitFor(() => expect(api.updatePreferences).toHaveBeenCalledWith({ accent: 'amber' }));
    expect(screen.getByRole('button')).toHaveTextContent('amber');
  });

  it('saves a new pick to the account', async () => {
    saved(null);
    open();
    await act(async () => screen.getByRole('button').click());
    expect(api.updatePreferences).toHaveBeenCalledWith({ accent: 'plum' });
  });

  it('says when a pick could not be saved to the account', async () => {
    saved(null);
    api.updatePreferences.mockRejectedValue(new Error('offline'));
    open();
    await act(async () => screen.getByRole('button').click());
    expect(await screen.findByRole('alert')).toHaveTextContent(/only changed on this device/);
    expect(localStorage.getItem('accent')).toBe('plum');
  });
});

it('keeps the theme on this device, whatever the account says', async () => {
  localStorage.clear();
  vi.clearAllMocks();
  saved('jade');
  open();
  await waitFor(() => expect(screen.getByRole('button')).toHaveTextContent('jade'));
  await act(async () => screen.getByLabelText('system').click());
  expect(screen.getByLabelText('light')).toBeInTheDocument();
  expect(localStorage.getItem('theme')).toBe('light');
  expect(api.updatePreferences).not.toHaveBeenCalled();
});

describe('contributor badge', () => {
  function Badge() {
    const { contributor, addContributorBadge } = usePreferences();
    return <button onClick={() => void addContributorBadge('code')}>{contributor ? 'on' : 'off'}</button>;
  }

  it('is off until the server takes the code, and is not kept on the device', async () => {
    localStorage.clear();
    vi.clearAllMocks();
    api.addContributorBadge.mockResolvedValue({});
    saved('jade');
    render(
      <PreferencesProvider>
        <Badge />
      </PreferencesProvider>
    );
    await waitFor(() => expect(localStorage.getItem('accent')).toBe('jade'));
    expect(screen.getByRole('button')).toHaveTextContent('off');
    await act(async () => screen.getByRole('button').click());
    expect(screen.getByRole('button')).toHaveTextContent('on');
    expect(api.addContributorBadge).toHaveBeenCalledWith('code');
    expect(localStorage.getItem('contributor')).toBeNull();
  });
});
