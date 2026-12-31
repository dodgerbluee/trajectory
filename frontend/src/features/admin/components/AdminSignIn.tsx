import { useCallback, useEffect, useState } from 'react';
import { SegmentedControl } from '@radix-ui/themes';
import { LuCopy, LuPlus } from 'react-icons/lu';
import { useSSOProviders } from '@features/auth/hooks/useSSOProviders';
import Button from '@shared/components/Button';
import ConfirmDialog from '@shared/components/ConfirmDialog';
import ErrorMessage from '@shared/components/ErrorMessage';
import LoadingSpinner from '@shared/components/LoadingSpinner';
import SettingRow from '@shared/components/SettingRow';
import { useNotify } from '@shared/hooks';
import { adminApi, errorMessage, oauthProvidersApi } from '@lib/api';
import type { AdminConfig, OAuthProviderConfig } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';
import ProviderDialog from './ProviderDialog';
import styles from './AdminSignIn.module.css';

function AdminSignIn() {
  const { allowLocalLogin } = useSSOProviders();
  const [providers, setProviders] = useState<OAuthProviderConfig[] | null>(null);
  const [config, setConfig] = useState<AdminConfig | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<OAuthProviderConfig | 'new' | null>(null);
  const [removing, setRemoving] = useState<OAuthProviderConfig | null>(null);
  const [opening, setOpening] = useState(false);
  const [testing, setTesting] = useState<number | null>(null);
  const [notify, notice] = useNotify();

  const load = useCallback(() => {
    Promise.all([oauthProvidersApi.list(), adminApi.getConfig()])
      .then(([list, settings]) => {
        setProviders(list.data);
        setConfig(settings.data);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);

  useEffect(load, [load]);

  if (!providers || !config) {
    return failed ? (
      <ErrorMessage message="Could not load the sign-in settings" onRetry={load} />
    ) : (
      <LoadingSpinner message="Loading sign-in settings…" />
    );
  }

  const setRegistration = async (registration_open: boolean) => {
    const { data } = await adminApi.updateConfig({ registration_open });
    setConfig(data);
  };

  const closeRegistration = async () => {
    try {
      await setRegistration(false);
      notify('New people need an invite');
    } catch (err) {
      notify(errorMessage(err, 'Could not change it'), 'error');
    }
  };

  const test = async (provider: OAuthProviderConfig) => {
    setTesting(provider.id);
    try {
      const { data } = await oauthProvidersApi.test(provider);
      if (data.works) notify(`${provider.displayName} works`);
      else notify(`${provider.displayName}: ${data.reason}`, data.works === null ? 'info' : 'error');
    } catch (err) {
      notify(errorMessage(err, 'Could not test it'), 'error');
    } finally {
      setTesting(null);
    }
  };

  const callback = config.sso_callback_url;
  const copyCallback = async () => {
    try {
      await navigator.clipboard.writeText(callback);
      notify('Callback address copied');
    } catch {
      // The clipboard only works over HTTPS
      notify('Could not copy. Select the address and copy it yourself.', 'error');
    }
  };

  return (
    <div className={ui.page}>
      <section>
        <div className={styles.head}>
          <h2>Ways to sign in</h2>
        </div>
        <SettingRow
          title="Username and password"
          badge={<span className={`${ui.badge} ${allowLocalLogin ? ui.badgeGood : ''}`}>{allowLocalLogin ? 'On' : 'Admins only'}</span>}
          detail={allowLocalLogin ? 'People can sign in with a password' : 'Only administrators can use one. The server’s settings turn it off for everyone else.'}
        />
        {allowLocalLogin && (
          <SettingRow title="New accounts" detail="An invite link always works, even when only invites can join">
            <SegmentedControl.Root
              value={config.registration_open ? 'open' : 'closed'}
              onValueChange={(v) => (v === 'open' ? setOpening(true) : void closeRegistration())}
              aria-label="New accounts"
            >
              <SegmentedControl.Item value="closed">Invite only</SegmentedControl.Item>
              <SegmentedControl.Item value="open">Anyone</SegmentedControl.Item>
            </SegmentedControl.Root>
          </SettingRow>
        )}
      </section>

      <section>
        <div className={styles.head}>
          <h2>Single sign-on</h2>
          <Button variant="secondary" onClick={() => setEditing('new')}>
            <LuPlus aria-hidden="true" />
            Add provider
          </Button>
        </div>
        {providers.length === 0 && (
          <p className={ui.empty}>
            Add an OpenID Connect provider, such as Authentik, Keycloak or Okta, so people can sign in with it.
          </p>
        )}
        {providers.map((p) => (
          <SettingRow
            key={p.id}
            title={p.displayName}
            badge={
              !p.hasClientSecret ? (
                <span className={`${ui.badge} ${ui.badgeSick}`}>Error</span>
              ) : (
                <span className={`${ui.badge} ${p.enabled ? ui.badgeGood : ''}`}>{p.enabled ? 'On' : 'Off'}</span>
              )
            }
            detail={
              <>
                {p.issuerUrl}
                <br />
                {!p.hasClientSecret
                  ? 'Its client secret can’t be read any more. Press Edit and enter it again.'
                  : p.autoRegister
                    ? 'New people get an account the first time they sign in'
                    : 'New people need an account first'}
              </>
            }
          >
            <Button variant="secondary" onClick={() => void test(p)} disabled={testing !== null} aria-label={`Test ${p.displayName}`}>
              {testing === p.id ? 'Testing…' : 'Test'}
            </Button>
            <Button variant="secondary" onClick={() => setEditing(p)} aria-label={`Edit ${p.displayName}`}>
              Edit
            </Button>
            <Button variant="secondary" onClick={() => setRemoving(p)} aria-label={`Remove ${p.displayName}`}>
              Remove
            </Button>
          </SettingRow>
        ))}
        <SettingRow
          title="Callback address"
          detail={
            <>
              Enter it at your provider: <code className={styles.address}>{callback}</code>
              {!callback.startsWith(`${window.location.origin}/`) && (
                <>
                  <br />
                  It does not start with the address you are using now. Behind a proxy, set TRUST_PROXY.
                </>
              )}
            </>
          }
        >
          <Button variant="secondary" onClick={() => void copyCallback()}>
            <LuCopy aria-hidden="true" />
            Copy
          </Button>
        </SettingRow>
      </section>

      {editing && (
        <ProviderDialog
          provider={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            notify('Provider saved');
            load();
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={`Remove ${removing.displayName}?`}
          confirmLabel="Remove provider"
          busyLabel="Removing…"
          danger
          failed="Could not remove it"
          onCancel={() => setRemoving(null)}
          onConfirm={async () => {
            await oauthProvidersApi.remove(removing.id);
            notify(`${removing.displayName} was removed`);
            setRemoving(null);
            load();
          }}
        >
          People who sign in with it need a password instead, which you can set in Users. Their accounts and records stay. To pause it, turn it off
          in Edit.
        </ConfirmDialog>
      )}
      {opening && (
        <ConfirmDialog
          title="Let anyone create an account?"
          confirmLabel="Let anyone join"
          busyLabel="Saving…"
          failed="Could not change it"
          onCancel={() => setOpening(false)}
          onConfirm={async () => {
            await setRegistration(true);
            notify('Anyone who can reach this server can create an account');
            setOpening(false);
          }}
        >
          Anyone who can reach this server can then make an account. They only see families they are invited to.
        </ConfirmDialog>
      )}
      {notice}
    </div>
  );
}

export default AdminSignIn;
