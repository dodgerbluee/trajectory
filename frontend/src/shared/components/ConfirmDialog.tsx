import { useState, type ReactNode } from 'react';
import { problemText } from '@lib/problems';
import Button from './Button';
import Dialog from './Dialog';
import FormField from './FormField';
import styles from './Dialog.module.css';

interface ConfirmDialogProps {
  /** Asks about the named thing: "Delete Rosemary?" */
  title: string;
  /** What is lost and what stays. */
  children: ReactNode;
  /** Repeats the verb: "Delete plant". */
  confirmLabel: string;
  cancelLabel?: string;
  busyLabel?: string;
  /** Turns the button red. */
  danger?: boolean;
  /** When set, the person has to type this first. */
  phrase?: string;
  /** Does it, then closes the window or leaves the page. The window stays, with the reason, when it throws. */
  onConfirm: () => Promise<unknown> | void;
  /** Shown when it fails without a reason. */
  failed?: string;
  onCancel: () => void;
}

/** Asks before doing something that is hard to undo. */
function ConfirmDialog({
  title,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  busyLabel,
  danger,
  phrase,
  onConfirm,
  failed = 'That did not work. Please try again.',
  onCancel,
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setError(null);
    setBusy(true);
    try {
      await onConfirm();
    } catch (err) {
      setError(problemText(err, failed));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={title}
      onClose={onCancel}
      busy={busy}
      error={error}
      actions={(close) => (
        <>
          <Button type="button" variant="secondary" onClick={close} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={danger ? 'danger' : 'primary'}
            onClick={() => void confirm()}
            disabled={busy || (phrase !== undefined && typed.trim() !== phrase)}
          >
            {busy ? (busyLabel ?? confirmLabel) : confirmLabel}
          </Button>
        </>
      )}
    >
      <div className={styles.text}>{children}</div>
      {phrase !== undefined && (
        <FormField
          id="confirm-phrase"
          label={`Type “${phrase}” to confirm`}
          type="text"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          autoCapitalize="off"
        />
      )}
    </Dialog>
  );
}

export default ConfirmDialog;
