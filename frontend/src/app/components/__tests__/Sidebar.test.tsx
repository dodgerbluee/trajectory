import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { Theme } from '@radix-ui/themes';
import Sidebar from '../Sidebar';

const { onSearch, logout, toggleTheme, auth } = vi.hoisted(() => ({
  onSearch: vi.fn(),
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

vi.mock('@/contexts/HealthDataContext', () => ({
  useHealthData: () => ({
    people: [
      { id: 1, name: 'Noah', date_of_birth: '2015-02-02', gender: 'male', avatar: null },
      { id: 2, name: 'Ella', date_of_birth: '2017-02-02', gender: 'female', avatar: null },
    ],
    sickIds: new Set([2]),
  }),
}));

vi.mock('@features/people/components', () => ({ PersonAvatar: () => null }));

function Where() {
  return <output>{useLocation().pathname}</output>;
}

function renderSidebar(path = '/') {
  return render(
    <Theme>
      <MemoryRouter initialEntries={[path]}>
        <Sidebar onSearch={onSearch} />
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

  it('lists people and marks only who is sick now', async () => {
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
    expect(screen.getByRole('status')).toHaveTextContent('/trends');
    expect(screen.getByRole('link', { name: 'Trends' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('opens search', async () => {
    renderSidebar();
    await userEvent.setup().click(screen.getByRole('button', { name: /search/i }));
    expect(onSearch).toHaveBeenCalledTimes(1);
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
