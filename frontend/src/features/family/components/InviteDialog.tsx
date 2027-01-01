import { useState } from 'react';
import { RadioCards } from '@radix-ui/themes';
import { LuCopy } from 'react-icons/lu';
import Button from '@shared/components/Button';
import Dialog from '@shared/components/Dialog';
import FormDialog from '@shared/components/FormDialog';
import type { Notify } from '@shared/hooks';
import { familiesApi } from '@lib/api';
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

  const create = async () => {
    const { data } = await familiesApi.createInvite(family.id, role);
    rememberInviteToken(data.id, data.token);
    setToken(data.token);
    onCreated();
  };

  if (token) {
    return (
      <Dialog
        title="Send them this link"
        description={`They sign in or create an account, and then they can join ${family.name}.`}
        onClose={onClose}
        actions={(close) => (
          <>
            <Button variant="secondary" onClick={close}>
              Done
            </Button>
            <Button onClick={() => void copyInviteLink(token, notify)}>
              <LuCopy aria-hidden="true" />
              Copy link
            </Button>
          </>
        )}
      >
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
    <FormDialog
      title={`Invite someone to ${family.name}`}
      description="The link works once and expires after 7 days."
      submitLabel="Create link"
      busyLabel="Creating…"
      failed="Could not create the invite"
      dirty={role !== 'parent'}
      onSubmit={create}
      onClose={onClose}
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
    </FormDialog>
  );
}

export default InviteDialog;
