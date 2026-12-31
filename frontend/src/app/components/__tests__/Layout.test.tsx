import type { ReactNode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import Layout from '../Layout';

vi.mock('@/contexts/PreferencesContext', () => ({ usePreferences: () => ({ contributor: false }) }));
vi.mock('@/contexts/HealthDataContext', () => ({
  HealthDataProvider: ({ children }: { children: ReactNode }) => children,
  useHealthData: () => ({ reload: async () => {} }),
}));
vi.mock('@features/onboarding/components/OnboardingOverlay', () => ({ default: () => null }));
vi.mock('@features/theme', () => ({ VersionFooter: () => null }));
vi.mock('@shared/components/OfflineIndicator', () => ({ default: () => null }));
vi.mock('@shared/components/UpdateToast', () => ({ default: () => null }));
vi.mock('../AccountMenu', () => ({ default: () => null }));
vi.mock('../BottomTabBar', () => ({ default: () => <p>phone</p> }));
vi.mock('../SearchDialog', () => ({
  default: ({ open }: { open: boolean }) => (open ? <p>searching</p> : null),
}));
vi.mock('../Sidebar', () => ({ default: () => <p>desktop</p> }));

it('keeps what was typed when the screen crosses the phone width', () => {
  type Listener = (e: { matches: boolean }) => void;
  const listeners = new Set<Listener>();
  let phone = true;
  vi.stubGlobal('matchMedia', (media: string) => ({
    media,
    get matches() {
      return phone;
    },
    addEventListener: (_: string, l: Listener) => listeners.add(l),
    removeEventListener: (_: string, l: Listener) => listeners.delete(l),
  }));
  render(
    <MemoryRouter>
      <Layout>
        <input aria-label="Notes" />
      </Layout>
    </MemoryRouter>
  );
  expect(screen.getByText('phone')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'fever' } });
  act(() => {
    phone = false;
    listeners.forEach((l) => l({ matches: false }));
  });
  expect(screen.getByText('desktop')).toBeInTheDocument();
  expect(screen.getByLabelText('Notes')).toHaveValue('fever');

  fireEvent.click(screen.getByRole('button', { name: /^Search/ }));
  expect(screen.getByText('searching')).toBeInTheDocument();
  vi.unstubAllGlobals();
});
