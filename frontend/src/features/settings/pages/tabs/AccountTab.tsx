import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useSSOProviders } from '@features/auth/hooks/useSSOProviders';
import { PhotoButton } from '@shared/components/AvatarPicker';
import Button from '@shared/components/Button';
import ContributorBadge from '@shared/components/ContributorBadge';
import SettingRow from '@shared/components/SettingRow';
import SsoConnections from '@shared/components/SsoConnections';
import UserAvatar from '@shared/components/UserAvatar';
import { useNotify } from '@shared/hooks';
import { authApi } from '@lib/api';
import { formatDateTime } from '@lib/date-utils';
import type { SsoConnection, SsoProvider } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';
import { ConnectDialog, DisconnectDialog, PasswordDialog, PhotoDialog, ProfileDialog } from '../../components/AccountDialogs';

type Editing = 'profile' | 'photo' | 'password' | null;

/** How connecting ended, as the server puts it in the address. */
const SSO_RESULTS: Record<string, string> = {
  connected: 'Single sign-on is connected',
  used: 'That single sign-on login already belongs to another account here.',
  cancelled: 'Single sign-on was not connected, because signing in was cancelled.',
  failed: 'Could not connect single sign-on. Please try again.',
};

function AccountTab() {
  const { user, checkAuth, logout } = useAuth();
  const { providers, allowLocalLogin } = useSSOProviders();
  const [params, setParams] = useSearchParams();
  const [notify, notice] = useNotify();
  const [editing, setEditing] = useState<Editing>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<SsoProvider | null>(null);
  const [disconnecting, setDisconnecting] = useState<SsoConnection | null>(null);
  const close = () => setEditing(null);

  useEffect(() => {
    void checkAuth();
    authApi.getSession().then(
      ({ data }) => setExpiresAt(data.expiresAt),
      () => undefined // The row then leaves the date out
    );
  }, [checkAuth]);

  const ssoResult = params.get('sso');
  useEffect(() => {
    if (!ssoResult) return;
    notify(SSO_RESULTS[ssoResult] ?? SSO_RESULTS.failed, ssoResult === 'connected' ? 'success' : 'error');
    setParams({}, { replace: true });
  }, [ssoResult, notify, setParams]);

  if (!user) return null;
  const name = user.displayName || user.username;
  const hasPassword = user.hasPassword !== false;
  const passwordWorks = hasPassword && (allowLocalLogin || user.isInstanceAdmin === true);
  const connections = user.ssoConnections ?? [];
  const others = providers.filter((provider) => !connections.some((connection) => connection.provider === provider.name));

  return (
    <>
      <SettingRow
        media={
          <PhotoButton label={user.avatar ? 'Change your photo' : 'Add a photo'} onClick={() => setEditing('photo')}>
            <UserAvatar name={name} avatar={user.avatar} size={56} />
          </PhotoButton>
        }
        title={name}
        badge={
          <>
            {user.isInstanceAdmin && <span className={ui.badge}>Instance admin</span>}
            <ContributorBadge />
          </>
        }
        detail={
          <>
            {user.username}
            <br />
            {user.email ?? 'No email'}
          </>
        }
      >
        <Button variant="secondary" onClick={() => setEditing('profile')}>
          Edit profile
        </Button>
      </SettingRow>

      <SettingRow
        title="Password"
        detail={
          hasPassword
            ? 'Changing it signs out your other devices'
            : 'You sign in with single sign-on, so you have no password here. An administrator can set one for you.'
        }
      >
        {hasPassword && (
          <Button variant="secondary" onClick={() => setEditing('password')}>
            Change password
          </Button>
        )}
      </SettingRow>

      {(connections.length > 0 || others.length > 0) && (
        <SsoConnections
          detail={
            connections.length > 0 && !passwordWorks
              ? 'You can’t sign in with a password, so you can’t disconnect these.'
              : 'Sign in with these instead of your password.'
          }
          connections={connections}
          canDisconnect={passwordWorks}
          onDisconnect={setDisconnecting}
        >
          {others.map((provider) => (
            <SettingRow
              key={provider.name}
              title={provider.displayName}
              detail={!hasPassword && 'To connect it, first have an administrator set a password for you'}
            >
              {hasPassword && (
                <Button variant="secondary" onClick={() => setConnecting(provider)} aria-label={`Connect ${provider.displayName}`}>
                  Connect
                </Button>
              )}
            </SettingRow>
          ))}
        </SsoConnections>
      )}

      <SettingRow
        title="This device"
        detail={
          expiresAt
            ? `Signed in until ${formatDateTime(expiresAt)}. Using Trajectory moves that forward, up to 7 days after signing in.`
            : 'You are signed in'
        }
      >
        <Button variant="secondary" onClick={() => void logout()}>
          Sign out
        </Button>
      </SettingRow>

      {editing === 'photo' && <PhotoDialog user={user} notify={notify} onClose={close} />}
      {editing === 'profile' && <ProfileDialog user={user} notify={notify} onClose={close} />}
      {editing === 'password' && <PasswordDialog notify={notify} onClose={close} />}
      {connecting && <ConnectDialog provider={connecting} onClose={() => setConnecting(null)} />}
      {disconnecting && (
        <DisconnectDialog connection={disconnecting} notify={notify} onClose={() => setDisconnecting(null)} />
      )}
      {notice}
    </>
  );
}

export default AccountTab;
