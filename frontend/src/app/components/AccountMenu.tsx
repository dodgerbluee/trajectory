/**
 * AccountMenu – who is signed in, theme, settings, admin, sign out, GitHub and the version. A row at the bottom
 * of the sidebar on larger screens; just the photo or initial in the header on phones.
 */

import { useNavigate } from 'react-router-dom';
import { DropdownMenu } from '@radix-ui/themes';
import {
  LuChevronsUpDown,
  LuCoffee,
  LuGithub,
  LuLogOut,
  LuMoon,
  LuSettings,
  LuShieldCheck,
  LuSun,
  LuTag,
} from 'react-icons/lu';
import { useAuth } from '@/contexts/AuthContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useTheme } from '@/contexts/ThemeContext';
import { REPO_URL, useVersion } from '@lib/version';
import { PersonAvatar } from '@features/people/components';
import ContributorBadge from '@shared/components/ContributorBadge';
import UserAvatar from '@shared/components/UserAvatar';
import styles from './Sidebar.module.css';

function AccountMenu({ compact = false }: { compact?: boolean }) {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { people } = useHealthData();
  const { contributor } = usePreferences();
  const { effectiveTheme, toggleTheme } = useTheme();
  const version = useVersion();

  if (!user) return null;

  const name = user.username;
  // Without a photo of its own, the account shows the one on the person's own record
  const self = !user.avatar && people.find((p) => p.user_id === user.id && p.avatar);
  const isDark = effectiveTheme === 'dark';

  return (
    // Non-modal so the onboarding spotlight can sit above the open menu.
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger>
        <button
          type="button"
          className={compact ? styles.accountButton : styles.account}
          aria-label={`Account menu, signed in as ${name}${contributor ? ', contributor' : ''}`}
          data-onboarding="settings-menu"
        >
          <span className={styles.accountAvatar}>
            {self ? (
              <PersonAvatar avatar={self.avatar} gender={self.gender} alt="" className={styles.accountPhoto} />
            ) : (
              <UserAvatar name={name} avatar={user.avatar} size={32} />
            )}
            {contributor && (
              <span className={styles.contributor}>
                <LuCoffee aria-hidden="true" />
              </span>
            )}
          </span>
          {!compact && (
            <>
              <span className={styles.accountName}>{name}</span>
              <LuChevronsUpDown className={styles.accountChevron} aria-hidden="true" />
            </>
          )}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content side={compact ? 'bottom' : 'top'} align={compact ? 'end' : 'start'} variant="soft" color="gray" className={styles.accountMenu}>
        {/* The row that opens it on larger screens already says the name */}
        {(compact || contributor) && (
          <DropdownMenu.Label className={styles.menuUser}>
            {compact && <b>{name}</b>}
            <ContributorBadge />
          </DropdownMenu.Label>
        )}
        <DropdownMenu.Item onSelect={toggleTheme}>
          {isDark ? <LuSun aria-hidden="true" /> : <LuMoon aria-hidden="true" />}
          {isDark ? 'Light mode' : 'Dark mode'}
        </DropdownMenu.Item>
        <DropdownMenu.Item onSelect={() => navigate('/settings')} data-onboarding="settings-menu-item">
          <LuSettings aria-hidden="true" />
          Settings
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
        <DropdownMenu.Group className={styles.menuBuild}>
          <DropdownMenu.Item asChild>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" aria-label="Trajectory on GitHub">
              <LuGithub aria-hidden="true" />
              GitHub
            </a>
          </DropdownMenu.Item>
          {version && (
            <DropdownMenu.Item asChild>
              <a
                href={`${REPO_URL}/releases`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Version ${version}, release notes`}
                className={styles.menuVersion}
              >
                {version}
                <LuTag aria-hidden="true" />
              </a>
            </DropdownMenu.Item>
          )}
        </DropdownMenu.Group>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}

export default AccountMenu;
