import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Tabs from '../Tabs';

describe('Tabs', () => {
  const tabs = [
    { id: 'profile', label: 'Profile', content: <div>Profile Content</div> },
    { id: 'settings', label: 'Settings', content: <div>Settings Content</div> },
  ];

  it('links to each tab and shows the active one', () => {
    render(<Tabs tabs={tabs} activeTab="profile" onTabChange={() => undefined} />, { wrapper: MemoryRouter });

    expect(screen.getByRole('link', { name: 'Profile' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/?tab=settings');
    expect(screen.getByText('Profile Content')).toBeInTheDocument();
    expect(screen.queryByText('Settings Content')).not.toBeInTheDocument();
  });

  it('calls onTabChange when tab clicked', async () => {
    const user = userEvent.setup();
    const handleTabChange = vi.fn();

    render(<Tabs tabs={tabs} activeTab="profile" onTabChange={handleTabChange} />, { wrapper: MemoryRouter });

    await user.click(screen.getByRole('link', { name: 'Settings' }));
    expect(handleTabChange).toHaveBeenCalledWith('settings');
  });

  it('applies active class to active tab', () => {
    render(<Tabs tabs={tabs} activeTab="settings" onTabChange={() => undefined} />, { wrapper: MemoryRouter });

    const settings = screen.getByRole('link', { name: 'Settings' });
    expect(settings.className).toContain('tabButtonActive');
  });
});
