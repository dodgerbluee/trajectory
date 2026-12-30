import { useState, type FormEvent } from 'react';
import { Switch } from '@radix-ui/themes';
import Button from '@shared/components/Button';
import Dialog from '@shared/components/Dialog';
import FormField from '@shared/components/FormField';
import PasswordField from '@shared/components/PasswordField';
import SettingRow from '@shared/components/SettingRow';
import { errorMessage, oauthProvidersApi } from '@lib/api';
import type { OAuthProviderConfig } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';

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
  const [form, setForm] = useState(() => ({ ...EMPTY, ...provider, clientSecret: '' }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const text = (key: 'name' | 'displayName' | 'clientId' | 'issuerUrl' | 'scopes' | 'clientSecret') => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(key, e.target.value),
    disabled: saving,
    autoComplete: 'off',
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const { displayName, providerType, clientId, clientSecret, issuerUrl, scopes, autoRegister, enabled } = form;
    const shared = { displayName, providerType, clientId, issuerUrl, scopes, autoRegister, enabled };
    try {
      if (provider) {
        await oauthProvidersApi.update(provider.id, { ...shared, clientSecret: clientSecret || undefined });
      } else {
        await oauthProvidersApi.create({ ...shared, name: form.name.trim(), clientSecret });
      }
      onSaved();
    } catch (err) {
      setError(errorMessage(err, 'Could not save the provider'));
      setSaving(false);
    }
  };

  return (
    <Dialog
      title={provider ? `Edit ${provider.displayName}` : 'Add a sign-in provider'}
      width="560px"
      onClose={onClose}
      busy={saving}
      actions={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="provider-form" disabled={saving}>
            {saving ? 'Saving…' : provider ? 'Save' : 'Add provider'}
          </Button>
        </>
      }
    >
      <form id="provider-form" onSubmit={submit} className={ui.page} noValidate>
        <FormField
          label="Name on the button"
          type="text"
          required
          placeholder="Home login"
          {...text('displayName')}
        />
        <FormField
          label="Identifier"
          type="text"
          required
          placeholder="authentik"
          hint={provider ? 'Can’t be changed' : 'A short lowercase name that can’t be changed later'}
          {...text('name')}
          disabled={saving || provider !== null}
        />
        <FormField
          label="Type"
          type="select"
          value={form.providerType}
          onChange={(e) => set('providerType', e.target.value as typeof form.providerType)}
          disabled={saving}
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
          hint="The issuer URL from your provider"
          {...text('issuerUrl')}
        />
        <FormField label="Client ID" type="text" required {...text('clientId')} />
        <PasswordField
          label="Client secret"
          required={!provider}
          hint={provider ? 'Leave blank to keep the current one' : undefined}
          {...text('clientSecret')}
          autoComplete="new-password"
        />
        <FormField label="Scopes" type="text" hint="Separated by commas" {...text('scopes')} />
        <div>
          <SettingRow title="Create accounts" detail="Give new people an account the first time they sign in">
            <Switch
              checked={form.autoRegister}
              onCheckedChange={(v) => set('autoRegister', v)}
              disabled={saving}
              aria-label="Create accounts"
            />
          </SettingRow>
          <SettingRow title="On" detail="Show it on the sign-in page">
            <Switch
              checked={form.enabled}
              onCheckedChange={(v) => set('enabled', v)}
              disabled={saving}
              aria-label="On"
            />
          </SettingRow>
        </div>
        {error && (
          <p role="alert" style={{ color: 'var(--color-danger)' }}>
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}

export default ProviderDialog;
