import { useState, type ReactNode } from 'react';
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
import { useCanConfirm } from '../hooks/useCanConfirm';
import CallbackAddress from './CallbackAddress';
import OwnPassword from './OwnPassword';
import styles from './ProviderDialog.module.css';

interface ProviderDialogProps {
  /** null adds a new one. */
  provider: OAuthProviderConfig | null;
  /** Where the provider sends people back to. */
  callback: string;
  onClose: () => void;
  onSaved: () => void;
}

const EMPTY = {
  displayName: '',
  clientId: '',
  issuerUrl: '',
  scopes: 'openid,profile,email',
  autoRegister: false,
  enabled: true,
};

function StepHead({ number, title, children }: { number: number; title: string; children?: ReactNode }) {
  return (
    <div className={styles.stepHead}>
      <span className={styles.number} aria-hidden="true">
        {number}
      </span>
      <div>
        <h3>{title}</h3>
        {children && <p>{children}</p>}
      </div>
    </div>
  );
}

function ProviderDialog({ provider, callback, onClose, onSaved }: ProviderDialogProps) {
  const [initial] = useState(() => ({ ...EMPTY, ...provider, clientSecret: '' }));
  const [form, setForm] = useState(initial);
  const [nameError, setNameError] = useState<string>();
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
  const text = (key: 'displayName' | 'clientId' | 'issuerUrl' | 'scopes' | 'clientSecret') => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(key, e.target.value),
    autoComplete: 'off',
  });

  const save = async () => {
    const { displayName, clientId, clientSecret, issuerUrl, scopes, autoRegister, enabled } = form;
    const shared = { displayName, clientId, issuerUrl, scopes, autoRegister, enabled };
    setNameError(undefined);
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
        await oauthProvidersApi.create({ ...shared, clientSecret, ...proof });
      }
    } catch (err) {
      const [name, secret, own] = ['displayName', 'clientSecret', 'currentPassword'].map((field) => fieldProblem(err, field));
      if (!name && !secret && !own) throw err;
      setNameError(name);
      setSecretError(secret);
      setPasswordError(own);
      if (own) setAsked(true);
      return false;
    }
    onSaved();
  };

  const runTest = async () => {
    setTest({ text: 'Testing…' });
    const { issuerUrl, clientId, clientSecret } = form;
    try {
      const { data } = await oauthProvidersApi.test({
        id: provider?.id,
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
      fromStart={!provider}
    />
  );

  return (
    <FormDialog
      title={provider ? `Edit ${provider.displayName}` : 'Add provider'}
      description="A sign-in service that speaks OpenID Connect."
      size="wide"
      submitLabel={provider ? 'Save provider' : 'Add provider'}
      dirty={password !== '' || JSON.stringify(form) !== JSON.stringify(initial)}
      failed="Could not save the provider"
      canSubmit={!needsPassword || canConfirm}
      onSubmit={save}
      onClose={onClose}
      extraAction={
        <div className={styles.test}>
          <Button type="button" variant="secondary" onClick={() => void runTest()} disabled={!form.issuerUrl.trim()}>
            Test
          </Button>
          <span role="status" className={test?.works === false ? styles.bad : ui.muted}>
            {test?.works ? (
              <span className={`${ui.badge} ${ui.badgeGood}`}>{test.text}</span>
            ) : (
              (test?.text ?? 'Tries these settings without saving')
            )}
          </span>
        </div>
      }
    >
      <div className={styles.steps}>
        <section className={`${styles.step} ${styles.filled}`}>
          <StepHead number={1} title="Set up at your provider">
            {provider ? 'The app there needs this address' : 'Create an app there with this address'}
          </StepHead>
          <CallbackAddress address={callback} />
          <FormField label="Scopes" type="text" hint="Separated by commas" {...text('scopes')} />
        </section>
        <section className={styles.step}>
          <StepHead number={2} title="Bring back from your provider">
            It shows these once the app exists
          </StepHead>
          <FormField
            label="Address"
            type="url"
            required
            placeholder="https://auth.example.com/application/o/trajectory/"
            hint={
              provider
                ? 'The issuer URL. A new one needs the client secret again, and everyone connects again with their password.'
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
        </section>
      </div>
      <section className={`${styles.step} ${styles.last}`}>
        <StepHead number={3} title="Finish here" />
        <div className={styles.columns}>
          <FormField
            label="Name on the button"
            type="text"
            required
            placeholder="Home login"
            error={nameError}
            {...text('displayName')}
          />
          {!underSwitch && confirmation}
        </div>
        <div className={styles.switches}>
          <SettingRow title="Create accounts" detail="Anyone your provider lets in gets an account">
            <Switch checked={form.autoRegister} onCheckedChange={(v) => set('autoRegister', v)} aria-label="Create accounts" />
          </SettingRow>
          <SettingRow title="On" detail="Show it on the sign-in page">
            <Switch checked={form.enabled} onCheckedChange={(v) => set('enabled', v)} aria-label="On" />
          </SettingRow>
        </div>
        {underSwitch && confirmation}
      </section>
    </FormDialog>
  );
}

export default ProviderDialog;
