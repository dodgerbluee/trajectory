import { useState, type ReactNode } from 'react';
import Button from './Button';
import Dialog from './Dialog';
import FormField from './FormField';

interface ConfirmDialogProps {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  busyLabel?: string;
  busy?: boolean;
  /** Turns the button red. */
  danger?: boolean;
  /** When set, the person has to type this first. */
  phrase?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Asks before doing something that is hard to undo. */
function ConfirmDialog({
  title,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  busyLabel,
  busy,
  danger,
  phrase,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState('');

  return (
    <Dialog
      title={title}
      onClose={onCancel}
      busy={busy}
      actions={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            onClick={onConfirm}
            disabled={busy || (phrase !== undefined && typed.trim() !== phrase)}
          >
            {busy ? (busyLabel ?? confirmLabel) : confirmLabel}
          </Button>
        </>
      }
    >
      <div>{children}</div>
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
