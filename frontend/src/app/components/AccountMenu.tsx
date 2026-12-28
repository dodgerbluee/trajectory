/**
 * AccountMenu – the row at the bottom of the sidebar. Opens a menu above it with
 * theme, settings, family, admin and sign out.
 */

import { useNavigate } from 'react-router-dom';
import { DropdownMenu } from '@radix-ui/themes';
import {
  LuChevronsUpDown,
  LuLogOut,
  LuMoon,
  LuSettings,
  LuShieldCheck,
  LuSun,
  LuUsers,
} from 'react-icons/lu';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import styles from './Sidebar.module.css';

function AccountMenu() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { effectiveTheme, toggleTheme } = useTheme();

  if (!user) return null;

  const isDark = effectiveTheme === 'dark';

  return (
    // Non-modal so the onboarding spotlight can sit above the open menu.
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger>
        <button
          type="button"
          className={styles.account}
          aria-label={`Account menu, signed in as ${user.username}`}
          data-onboarding="settings-menu"
        >
          <span className={styles.initial} aria-hidden="true">
            {user.username.charAt(0).toUpperCase()}
          </span>
          <span className={styles.accountName}>{user.username}</span>
          <LuChevronsUpDown className={styles.accountChevron} aria-hidden="true" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content side="top" align="start" variant="soft" color="gray" className={styles.accountMenu}>
        <DropdownMenu.Label className={styles.accountEmail}>{user.email}</DropdownMenu.Label>
        <DropdownMenu.Item onSelect={toggleTheme}>
          {isDark ? <LuSun aria-hidden="true" /> : <LuMoon aria-hidden="true" />}
          {isDark ? 'Light mode' : 'Dark mode'}
        </DropdownMenu.Item>
        <DropdownMenu.Item onSelect={() => navigate('/settings')} data-onboarding="settings-menu-item">
          <LuSettings aria-hidden="true" />
          Settings
        </DropdownMenu.Item>
        <DropdownMenu.Item onSelect={() => navigate('/family')} data-onboarding="family-menu-item">
          <LuUsers aria-hidden="true" />
          Family
        </DropdownMenu.Item>
        {user.isInstanceAdmin && (
          <DropdownMenu.Item onSelect={() => navigate('/admin')}>
            <LuShieldCheck aria-hidden="true" />
            Admin
          </DropdownMenu.Item>
        )}
        <DropdownMenu.Separator />
        <DropdownMenu.Item onSelect={() => void logout()}>
          <LuLogOut aria-hidden="true" />
          Sign out
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}

export default AccountMenu;
