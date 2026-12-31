import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Link, Outlet, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OnboardingProvider } from '@/contexts/OnboardingContext';
import { fakeServer, ok } from '@/test/server';
import OnboardingOverlay from '../OnboardingOverlay';

vi.mock('@/contexts/AuthContext', () => {
  const auth = { user: { id: 1 }, checkAuth: () => Promise.resolve() };
  return { useAuth: () => auth };
});

// jsdom lays nothing out, and the spotlight skips what takes up no room
Element.prototype.getClientRects = () => [{}] as unknown as DOMRectList;

function open() {
  const router = createMemoryRouter([
    {
      element: (
        <OnboardingProvider>
          <main id="main" tabIndex={-1}>
            <Outlet />
          </main>
          <OnboardingOverlay />
        </OnboardingProvider>
      ),
      children: [
        {
          path: '/',
          element: (
            <Link to="/settings/family" data-onboarding="settings-menu">
              Sam
            </Link>
          ),
        },
        { path: '*', element: <button data-onboarding="add-family">Create a family</button> },
      ],
    },
  ]);
  render(<RouterProvider router={router} />);
  return router;
}

beforeEach(() => localStorage.clear());

describe('guided setup', () => {
  it('leads from page to page, and back again', async () => {
    const user = userEvent.setup();
    const router = open();
    await user.click(screen.getByRole('button', { name: 'Get started' }));
    expect(screen.getByRole('dialog', { name: 'Open Settings' })).toHaveFocus();

    await user.click(screen.getByRole('link', { name: 'Sam' }));
    expect(await screen.findByRole('dialog', { name: 'Create a family' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(await screen.findByRole('dialog', { name: 'Open Settings' })).toBeInTheDocument();
  });

  it('keeps Tab between the card and what it points at', async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole('button', { name: 'Get started' }));
    const stops = [];
    for (let i = 0; i < 4; i++) {
      await user.tab();
      stops.push(document.activeElement?.textContent);
    }
    expect(stops).toEqual(['Back', 'Skip', 'Sam', 'Back']);
  });

  it('is gone for good once skipped, and gives the focus back', async () => {
    fakeServer({ 'PATCH /api/users/me/onboarding': () => ok({}) });
    open();
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('main')).toHaveFocus();
    expect(localStorage.getItem('trajectory_onboarding_completed_1')).toBe('true');
  });
});
