import { useState } from 'react';
import { Switch } from '@radix-ui/themes';
import Button from '@shared/components/Button';
import FormDialog from '@shared/components/FormDialog';
import FormField from '@shared/components/FormField';
import PasswordField from '@shared/components/PasswordField';
import SettingRow from '@shared/components/SettingRow';
import { errorMessage, oauthProvidersApi } from '@lib/api';
import { fieldProblem } from '@lib/problems';
import type { OAuthProviderConfig } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';
import styles from './AdminSignIn.module.css';
import { useCanConfirm } from '../hooks/useCanConfirm';
import OwnPassword from './OwnPassword';

interface ProviderDialogProps {
  /** null adds a new one. */
  provider: OAuthProviderConfig | null;
  onClose: () => void;
  onSaved: () => void;
}

const EMPTY = {
  name: '',
  displayName: '',
  providerType: 'authentik' as OAuthProviderConfig['providerType'],
  clientId: '',
  issuerUrl: '',
  scopes: 'openid,profile,email',
  autoRegister: true,
  enabled: true,
};

function ProviderDialog({ provider, onClose, onSaved }: ProviderDialogProps) {
  const [initial] = useState(() => ({ ...EMPTY, ...provider, clientSecret: '' }));
  const [form, setForm] = useState(initial);
  const [secretError, setSecretError] = useState<string>();
  const [test, setTest] = useState<{ works?: boolean | null; text: string } | null>(null);

  const canConfirm = useCanConfirm();
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string>();
  /** The server wants the password although it did not look needed here: the provider changed meanwhile. */
  const [asked, setAsked] = useState(false);

  // Whoever controls where people sign in can sign in as anyone, so these take your own password
  const newClient =
    !provider ||
    form.issuerUrl !== provider.issuerUrl ||
    form.clientId !== provider.clientId ||
    form.clientSecret !== '';
  const turnsOn = provider !== null && form.enabled && !provider.enabled;
  const needsPassword = newClient || turnsOn || asked;
  const underSwitch = turnsOn && !newClient;

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setTest(null);
    setForm((f) => ({ ...f, [key]: value }));
  };
  const text = (key: 'name' | 'displayName' | 'clientId' | 'issuerUrl' | 'scopes' | 'clientSecret') => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(key, e.target.value),
    autoComplete: 'off',
  });

  const save = async () => {
    const { displayName, providerType, clientId, clientSecret, issuerUrl, scopes, autoRegister, enabled } = form;
    const shared = { displayName, providerType, clientId, issuerUrl, scopes, autoRegister, enabled };
    setSecretError(undefined);
    setPasswordError(undefined);
    if (needsPassword && !password) {
      setPasswordError('Enter your current password');
      return false;
    }
    const proof = needsPassword ? { currentPassword: password } : {};
    try {
      if (provider) {
        await oauthProvidersApi.update(provider.id, { ...shared, clientSecret: clientSecret || undefined, ...proof });
      } else {
        await oauthProvidersApi.create({ ...shared, name: form.name.trim(), clientSecret, ...proof });
      }
    } catch (err) {
      const [secret, own] = [fieldProblem(err, 'clientSecret'), fieldProblem(err, 'currentPassword')];
      if (!secret && !own) throw err;
      setSecretError(secret);
      setPasswordError(own);
      if (own) setAsked(true);
      return false;
    }
    onSaved();
  };

  const runTest = async () => {
    setTest({ text: 'Testing…' });
    const { providerType, issuerUrl, clientId, clientSecret } = form;
    try {
      const { data } = await oauthProvidersApi.test({
        id: provider?.id,
        providerType,
        issuerUrl,
        clientId,
        clientSecret: clientSecret || undefined,
      });
      setTest({ works: data.works, text: data.works ? 'It works' : (data.reason ?? 'It did not work') });
    } catch (err) {
      setTest({ works: false, text: errorMessage(err, 'Could not test it') });
    }
  };

  const confirmation = needsPassword && (
    <OwnPassword
      purpose={!provider ? 'add a provider' : underSwitch ? 'turn a provider on' : 'change where people sign in'}
      value={password}
      onChange={setPassword}
      error={passwordError}
      inRows={underSwitch}
    />
  );

  return (
    <FormDialog
      title={provider ? `Edit ${provider.displayName}` : 'Add provider'}
      description="A sign-in service that speaks OpenID Connect."
      size="regular"
      submitLabel={provider ? 'Save provider' : 'Add provider'}
      dirty={password !== '' || JSON.stringify(form) !== JSON.stringify(initial)}
      failed="Could not save the provider"
      canSubmit={!needsPassword || canConfirm}
      onSubmit={save}
      onClose={onClose}
    >
      <FormField label="Name on the button" type="text" required placeholder="Home login" {...text('displayName')} />
      <FormField
        label="Identifier"
        type="text"
        required
        placeholder="authentik"
        hint={provider ? 'Can’t be changed' : 'A short lowercase name that can’t be changed later'}
        {...text('name')}
        disabled={provider !== null}
      />
      <FormField
        label="Type"
        type="select"
        value={form.providerType}
        onChange={(e) => set('providerType', e.target.value as typeof form.providerType)}
        options={[
          { value: 'authentik', label: 'Authentik' },
          { value: 'generic_oidc', label: 'Other OpenID Connect' },
        ]}
      />
      <FormField
        label="Address"
        type="url"
        required
        placeholder="https://auth.example.com/application/o/trajectory/"
        hint={
          provider
            ? 'The issuer URL. Changing it needs the client secret again, and disconnects everyone. They connect again with their password. Set one in Users for people who have none, or they can’t get in.'
            : 'The issuer URL from your provider'
        }
        {...text('issuerUrl')}
      />
      <FormField label="Client ID" type="text" required {...text('clientId')} />
      <PasswordField
        label="Client secret"
        required={!provider?.hasClientSecret}
        error={secretError}
        hint={
          provider?.hasClientSecret
            ? 'Saved. Leave blank to keep it.'
            : provider
              ? 'The saved one can’t be read any more. Enter it again.'
              : undefined
        }
        {...text('clientSecret')}
        autoComplete="new-password"
      />
      {!underSwitch && confirmation}
      <FormField label="Scopes" type="text" hint="Separated by commas" {...text('scopes')} />
      <div>
        <SettingRow title="Create accounts" detail="Give new people an account the first time they sign in">
          <Switch checked={form.autoRegister} onCheckedChange={(v) => set('autoRegister', v)} aria-label="Create accounts" />
        </SettingRow>
        <SettingRow title="On" detail="Show it on the sign-in page">
          <Switch checked={form.enabled} onCheckedChange={(v) => set('enabled', v)} aria-label="On" />
        </SettingRow>
        {underSwitch && confirmation}
      </div>
      <div className={styles.test}>
        <Button type="button" variant="secondary" onClick={() => void runTest()} disabled={!form.issuerUrl.trim()}>
          Test
        </Button>
        <span role="status" className={test?.works === false ? styles.bad : ui.muted}>
          {test?.text ?? 'Tries these settings without saving them'}
        </span>
      </div>
    </FormDialog>
  );
}

export default ProviderDialog;
