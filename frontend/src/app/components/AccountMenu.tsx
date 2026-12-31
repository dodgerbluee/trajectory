/**
 * AccountMenu – theme, settings, family, admin and sign out. A row at the bottom
 * of the sidebar on larger screens; just the photo or initial in the header on phones.
 */

import { useNavigate } from 'react-router-dom';
import { DropdownMenu } from '@radix-ui/themes';
import {
  LuChevronsUpDown,
  LuCoffee,
  LuLogOut,
  LuMoon,
  LuSettings,
  LuShieldCheck,
  LuSun,
  LuUsers,
} from 'react-icons/lu';
import { useAuth } from '@/contexts/AuthContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useTheme } from '@/contexts/ThemeContext';
import { APP_VERSION, releaseUrl } from '@lib/version';
import { PersonAvatar } from '@features/people/components';
import styles from './Sidebar.module.css';

function AccountMenu({ compact = false }: { compact?: boolean }) {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { people } = useHealthData();
  const { contributor } = usePreferences();
  const { effectiveTheme, toggleTheme } = useTheme();

  if (!user) return null;

  // The account holder's own record, if they made one and gave it a photo
  const self = people.find((p) => p.user_id === user.id && p.avatar);
  const isDark = effectiveTheme === 'dark';

  const badge = contributor && (
    <span className={styles.contributor}>
      <LuCoffee aria-hidden="true" />
      Contributor
    </span>
  );

  return (
    // Non-modal so the onboarding spotlight can sit above the open menu.
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger>
        <button
          type="button"
          className={compact ? styles.accountButton : styles.account}
          aria-label={`Account menu, signed in as ${user.username}${contributor ? ', contributor' : ''}`}
          data-onboarding="settings-menu"
        >
          {self ? (
            <PersonAvatar avatar={self.avatar} gender={self.gender} alt="" className={styles.accountPhoto} />
          ) : (
            <span className={styles.initial} aria-hidden="true">
              {user.username.charAt(0).toUpperCase()}
            </span>
          )}
          {!compact && (
            <>
              <span className={styles.accountText}>
                <span className={styles.accountName}>{user.username}</span>
                {badge}
              </span>
              <LuChevronsUpDown className={styles.accountChevron} aria-hidden="true" />
            </>
          )}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content side={compact ? 'bottom' : 'top'} align={compact ? 'end' : 'start'} variant="soft" color="gray" className={styles.accountMenu}>
        {compact && badge && <DropdownMenu.Label>{badge}</DropdownMenu.Label>}
        <DropdownMenu.Item onSelect={toggleTheme}>
          {isDark ? <LuSun aria-hidden="true" /> : <LuMoon aria-hidden="true" />}
          {isDark ? 'Light mode' : 'Dark mode'}
        </DropdownMenu.Item>
        <DropdownMenu.Item onSelect={() => navigate('/settings/appearance')}>
          <LuSettings aria-hidden="true" />
          Settings
        </DropdownMenu.Item>
        <DropdownMenu.Item onSelect={() => navigate('/settings/family')} data-onboarding="family-menu-item">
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
        <DropdownMenu.Item asChild>
          <a
            href={releaseUrl(APP_VERSION)}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.menuVersion}
            aria-label={`Version ${APP_VERSION}, release notes`}
          >
            <span>{APP_VERSION}</span>
          </a>
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}

export default AccountMenu;
