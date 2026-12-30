import { useCallback, useEffect, useState } from 'react';
import { SegmentedControl } from '@radix-ui/themes';
import { LuPencil, LuPlus } from 'react-icons/lu';
import { useSSOProviders } from '@features/auth/hooks/useSSOProviders';
import Button from '@shared/components/Button';
import Card from '@shared/components/Card';
import ConfirmDialog from '@shared/components/ConfirmDialog';
import ErrorMessage from '@shared/components/ErrorMessage';
import LoadingSpinner from '@shared/components/LoadingSpinner';
import SettingRow from '@shared/components/SettingRow';
import { useNotify } from '@shared/hooks';
import { adminApi, errorMessage, oauthProvidersApi } from '@lib/api';
import type { OAuthProviderConfig } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';
import ProviderDialog from './ProviderDialog';
import styles from './AdminSignIn.module.css';

function AdminSignIn() {
  const { allowLocalLogin } = useSSOProviders();
  const [providers, setProviders] = useState<OAuthProviderConfig[] | null>(null);
  const [registrationOpen, setRegistrationOpen] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<OAuthProviderConfig | 'new' | null>(null);
  const [deleting, setDeleting] = useState<OAuthProviderConfig | null>(null);
  const [busy, setBusy] = useState(false);
  const [notify, notice] = useNotify();

  const load = useCallback(() => {
    oauthProvidersApi
      .list()
      .then((res) => {
        setProviders(res.data);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);

  useEffect(load, [load]);

  useEffect(() => {
    adminApi.getConfig().then(
      ({ data }) => setRegistrationOpen(data.registration_open),
      () => undefined
    );
  }, []);

  const changeRegistration = async (open: boolean) => {
    setRegistrationOpen(open);
    try {
      await adminApi.updateConfig({ registration_open: open });
      notify(open ? 'Anyone who can reach this server can create an account' : 'New people need an invite');
    } catch (err) {
      setRegistrationOpen(!open);
      notify(errorMessage(err, 'Could not change it'), 'error');
    }
  };

  const remove = async (provider: OAuthProviderConfig) => {
    setBusy(true);
    try {
      await oauthProvidersApi.remove(provider.id);
      notify(`${provider.displayName} was deleted`);
      setDeleting(null);
      load();
    } catch (err) {
      notify(errorMessage(err, 'Could not delete it'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={ui.page}>
      <SettingRow
        title="Username and password"
        detail={allowLocalLogin ? 'People can sign in with a password' : 'Turned off in the server’s settings'}
      >
        <span className={ui.badge}>{allowLocalLogin ? 'On' : 'Off'}</span>
      </SettingRow>
      {allowLocalLogin && registrationOpen !== null && (
        <SettingRow title="New accounts" detail="An invite link always works, even when only invites can join">
          <SegmentedControl.Root
            value={registrationOpen ? 'open' : 'closed'}
            onValueChange={(v) => void changeRegistration(v === 'open')}
            aria-label="New accounts"
          >
            <SegmentedControl.Item value="closed">Invite only</SegmentedControl.Item>
            <SegmentedControl.Item value="open">Anyone</SegmentedControl.Item>
          </SegmentedControl.Root>
        </SettingRow>
      )}

      <div className={styles.head}>
        <h2>Single sign-on</h2>
        <Button variant="secondary" onClick={() => setEditing('new')}>
          <LuPlus aria-hidden="true" />
          Add provider
        </Button>
      </div>

      {!providers &&
        (failed ? (
          <ErrorMessage message="Could not load providers" onRetry={load} />
        ) : (
          <LoadingSpinner message="Loading providers…" />
        ))}
      {providers?.length === 0 && (
        <p className={ui.empty}>
          Add an OpenID Connect provider, such as Authentik, Keycloak or Okta, so people can sign in with it.
        </p>
      )}
      {providers?.map((p) => (
        <Card
          key={p.id}
          title={
            <span className={styles.title}>
              {p.displayName}
              <span className={`${ui.badge} ${p.enabled ? ui.badgeGood : ''}`}>{p.enabled ? 'On' : 'Off'}</span>
            </span>
          }
          action={
            <span className={styles.actions}>
              <Button variant="secondary" onClick={() => setEditing(p)}>
                <LuPencil aria-hidden="true" />
                Edit
              </Button>
              <Button variant="secondary" onClick={() => setDeleting(p)}>
                Delete
              </Button>
            </span>
          }
        >
          <dl className={styles.facts}>
            <dt>Address</dt>
            <dd>{p.issuerUrl}</dd>
            <dt>Client ID</dt>
            <dd>{p.clientId}</dd>
            <dt>Scopes</dt>
            <dd>{p.scopes.split(/[,\s]+/).join(', ')}</dd>
            <dt>New people</dt>
            <dd>{p.autoRegister ? 'Get an account the first time they sign in' : 'Need an account first'}</dd>
          </dl>
        </Card>
      ))}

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
      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.displayName}?`}
          confirmLabel="Delete provider"
          busyLabel="Deleting…"
          danger
          busy={busy}
          onCancel={() => setDeleting(null)}
          onConfirm={() => void remove(deleting)}
        >
          People who sign in with it will need a password instead.
        </ConfirmDialog>
      )}
      {notice}
    </div>
  );
}

export default AdminSignIn;
