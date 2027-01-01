import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { Theme } from '@radix-ui/themes';
import { fakeServer, ok } from '@/test/server';
import AccountMenu from '../AccountMenu';
import Sidebar from '../Sidebar';

const { logout, toggleTheme, auth, self, prefs } = vi.hoisted(() => ({
  logout: vi.fn(),
  toggleTheme: vi.fn(),
  auth: { isInstanceAdmin: false },
  self: { list: [] as unknown[] },
  prefs: { contributor: false },
}));

vi.mock('@/contexts/PreferencesContext', () => ({ usePreferences: () => prefs }));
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
      ...self.list,
    ],
    sickIds: new Set([2]),
  }),
}));

vi.mock('@features/people/components', () => ({
  PersonAvatar: ({ avatar }: { avatar: string | null }) => (avatar ? <i data-testid={avatar} /> : null),
}));

function Where() {
  return <output>{useLocation().pathname}</output>;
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
    self.list = [];
    prefs.contributor = false;
    fakeServer({ 'GET /api/version': () => ok({ version: '1.4.2' }) });
  });

  it.each([false, true])('names the contributor badge in the account menu, on a phone: %s', async (compact) => {
    prefs.contributor = true;
    render(
      <Theme>
        <MemoryRouter>
          <AccountMenu compact={compact} />
        </MemoryRouter>
      </Theme>
    );
    expect(screen.getByRole('button', { name: 'Account menu, signed in as jordan, contributor' })).toBeInTheDocument();
    expect(screen.queryByText('Contributor')).toBeNull();
    await openMenu();
    expect(screen.getByText('Contributor')).toBeInTheDocument();
  });

  it('shows the username once, in the row or on a phone in the menu', async () => {
    renderSidebar();
    await openMenu();
    expect(screen.getAllByText('jordan')).toHaveLength(1);
  });

  it.each([
    [true, 'var(--color-gold)'],
    [false, 'var(--color-link)'],
  ])('draws the logo in gold only for contributors: %s', (contributor, stroke) => {
    prefs.contributor = contributor;
    renderSidebar();
    expect(screen.getByRole('link', { name: 'Trajectory' }).querySelector('path')).toHaveAttribute('stroke', stroke);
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

  it('shows your own photo on the account menu, or your initial without one', () => {
    const me = { id: 3, name: 'Jordan', date_of_birth: '1985-01-01', gender: 'male', user_id: 1 };
    const button = () => screen.getByRole('button', { name: /account menu/i });
    self.list = [{ ...me, avatar: 'me.jpg' }, { ...me, id: 4, user_id: 9, avatar: 'other.jpg' }];
    const { unmount } = renderSidebar();
    expect(within(button()).getByTestId('me.jpg')).toBeInTheDocument();
    expect(within(button()).queryByText('J')).toBeNull();
    unmount();

    self.list = [{ ...me, avatar: null }];
    renderSidebar();
    expect(within(button()).getByText('J')).toBeInTheDocument();
  });

  it('ends the account menu with GitHub and the release number, both reachable by keyboard', async () => {
    renderSidebar();
    const user = await openMenu();
    const version = await screen.findByRole('menuitem', { name: 'Version 1.4.2, release notes' });
    const github = screen.getByRole('menuitem', { name: 'Trajectory on GitHub' });
    expect(screen.getAllByRole('menuitem').slice(-2)).toEqual([github, version]);
    expect(github).toHaveAttribute('href', 'https://github.com/trajectoryapp/trajectory');
    expect(version).toHaveTextContent(/^1\.4\.2$/);
    expect(version).toHaveAttribute('href', 'https://github.com/trajectoryapp/trajectory/releases');

    await user.keyboard('{End}');
    expect(version).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(github).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(version).toHaveFocus();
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
