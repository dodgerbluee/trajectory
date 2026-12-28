import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { Theme } from '@radix-ui/themes';
import Sidebar from '../Sidebar';

const { logout, toggleTheme, auth } = vi.hoisted(() => ({
  logout: vi.fn(),
  toggleTheme: vi.fn(),
  auth: { isInstanceAdmin: false },
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 1, username: 'jordan', email: 'jordan@example.com', ...auth },
    logout,
  }),
}));

vi.mock('@/contexts/ThemeContext', () => ({
  useTheme: () => ({ effectiveTheme: 'dark', toggleTheme }),
}));

vi.mock('@lib/api-client', () => ({
  peopleApi: {
    getAll: () =>
      Promise.resolve({
        data: [
          { id: 2, name: 'Ella', date_of_birth: '2017-02-02', gender: 'female', avatar: null },
          { id: 1, name: 'Noah', date_of_birth: '2015-02-02', gender: 'male', avatar: null },
        ],
      }),
  },
  illnessesApi: {
    getAll: () =>
      Promise.resolve({
        data: [
          { id: 1, person_id: 2, end_date: null },
          { id: 2, person_id: 1, end_date: '2026-11-14' },
        ],
      }),
  },
}));

vi.mock('@features/people/components', () => ({ PersonAvatar: () => null }));

function Where() {
  const { pathname, state } = useLocation();
  return <output>{`${pathname} ${(state as { tab?: string } | null)?.tab ?? ''}`.trim()}</output>;
}

function renderSidebar(path = '/') {
  return render(
    <Theme>
      <MemoryRouter initialEntries={[path]}>
        <Sidebar />
        <Where />
      </MemoryRouter>
    </Theme>
  );
}

const openMenu = async () => {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: /account menu/i }));
  return user;
};

describe('Sidebar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.isInstanceAdmin = false;
  });

  it('lists people oldest first and marks only who is sick now', async () => {
    renderSidebar();
    const people = await screen.findByRole('navigation', { name: 'People' });
    const links = within(people).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['Noah', 'EllaSick']);
  });

  it('switches views and marks the current one', async () => {
    renderSidebar();
    const user = userEvent.setup();
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    await user.click(screen.getByRole('link', { name: 'Trends' }));
    expect(screen.getByRole('status')).toHaveTextContent('/ trends');
    expect(screen.getByRole('link', { name: 'Trends' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('marks the person whose page is open', async () => {
    renderSidebar('/people/2');
    expect(await screen.findByRole('link', { name: /Ella/ })).toHaveAttribute('aria-current', 'page');
  });

  it('navigates, toggles theme and signs out from the account menu', async () => {
    renderSidebar();
    let user = await openMenu();
    await user.click(screen.getByRole('menuitem', { name: 'Settings' }));
    expect(screen.getByRole('status')).toHaveTextContent('/settings');

    user = await openMenu();
    await user.click(screen.getByRole('menuitem', { name: 'Light mode' }));
    expect(toggleTheme).toHaveBeenCalledTimes(1);

    user = await openMenu();
    await user.click(screen.getByRole('menuitem', { name: 'Sign out' }));
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('shows Admin only to instance admins', async () => {
    const { unmount } = renderSidebar();
    await openMenu();
    expect(screen.queryByRole('menuitem', { name: 'Admin' })).not.toBeInTheDocument();
    unmount();

    auth.isInstanceAdmin = true;
    renderSidebar();
    await openMenu();
    expect(screen.getByRole('menuitem', { name: 'Admin' })).toBeInTheDocument();
  });
});
