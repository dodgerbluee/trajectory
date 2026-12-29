import { useState } from 'react';
import { RadioCards } from '@radix-ui/themes';
import { LuCopy } from 'react-icons/lu';
import Button from '@shared/components/Button';
import Dialog from '@shared/components/Dialog';
import type { Notify } from '@shared/hooks';
import { ApiClientError, familiesApi } from '@lib/api-client';
import type { Family } from '@shared/types/api';
import { ROLES } from '../roles';
import { copyInviteLink, inviteLink, rememberInviteToken } from '../inviteLinks';
import styles from './InviteDialog.module.css';

interface InviteDialogProps {
  family: Family;
  notify: Notify;
  onCreated: () => void;
  onClose: () => void;
}

/** Pick what they can do, then get a link to send them. */
function InviteDialog({ family, notify, onCreated, onClose }: InviteDialogProps) {
  const [role, setRole] = useState<'parent' | 'read_only'>('parent');
  const [token, setToken] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const create = async () => {
    setCreating(true);
    try {
      const { data } = await familiesApi.createInvite(family.id, role);
      rememberInviteToken(data.id, data.token);
      setToken(data.token);
      onCreated();
    } catch (err) {
      notify(err instanceof ApiClientError ? err.message : 'Could not create the invite', 'error');
    } finally {
      setCreating(false);
    }
  };

  if (token) {
    return (
      <Dialog
        title="Send them this link"
        onClose={onClose}
        actions={
          <>
            <Button variant="secondary" onClick={onClose}>
              Done
            </Button>
            <Button onClick={() => void copyInviteLink(token, notify)}>
              <LuCopy aria-hidden="true" />
              Copy link
            </Button>
          </>
        }
      >
        <p>They sign in or create an account, and then they can join {family.name}.</p>
        <input
          className="form-input"
          readOnly
          aria-label="Invite link"
          value={inviteLink(token)}
          onFocus={(e) => e.target.select()}
        />
      </Dialog>
    );
  }

  return (
    <Dialog
      title={`Invite someone to ${family.name}`}
      onClose={onClose}
      busy={creating}
      actions={
        <>
          <Button variant="secondary" onClick={onClose} disabled={creating}>
            Cancel
          </Button>
          <Button onClick={create} disabled={creating}>
            {creating ? 'Creating…' : 'Create link'}
          </Button>
        </>
      }
    >
      <RadioCards.Root
        value={role}
        onValueChange={(v) => setRole(v as typeof role)}
        aria-label="What they can do"
        columns="1"
      >
        {(['parent', 'read_only'] as const).map((r) => (
          <RadioCards.Item key={r} value={r} className={styles.role}>
            <span>
              <b>{ROLES[r].label}</b>
              <span className={styles.detail}>{ROLES[r].detail}</span>
            </span>
          </RadioCards.Item>
        ))}
      </RadioCards.Root>
    </Dialog>
  );
}

export default InviteDialog;
