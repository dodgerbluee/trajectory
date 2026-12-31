import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { problemText } from '@lib/problems';
import Button from './Button';
import Dialog, { type DialogProps } from './Dialog';
import styles from './Dialog.module.css';

interface FormDialogProps extends Omit<DialogProps, 'actions' | 'busy' | 'error' | 'children'> {
  children: ReactNode;
  submitLabel: string;
  cancelLabel?: string;
  busyLabel?: string;
  canSubmit?: boolean;
  /** Turns the main button red. */
  danger?: boolean;
  /**
   * Saves, then closes the window or leaves the page. Return false when a field says what is
   * wrong. Anything thrown is shown above the buttons, and everything typed stays.
   */
  onSubmit: () => Promise<unknown> | false | void;
  /** Shown when saving fails without a reason. */
  failed: string;
  /** Before Cancel, for example Delete. */
  extraAction?: ReactNode;
}

/** A form in a window. Its fields are off while it saves. */
function FormDialog({
  children,
  submitLabel,
  cancelLabel = 'Cancel',
  busyLabel = 'Saving…',
  canSubmit = true,
  danger,
  onSubmit,
  failed,
  extraAction,
  ...dialog
}: FormDialogProps) {
  const id = useId();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);

  /** Back to what has to be fixed, or to where they were: turning the fields off took the focus away. */
  const stay = (before: Element | null) => {
    setSaving(false);
    setTimeout(() => {
      const field = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? (before as HTMLElement | null);
      field?.focus();
    });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // React bubbles this through a window to the form that opened it
    e.stopPropagation();
    if (saving || !canSubmit) return;
    const before = document.activeElement;
    setError(null);
    setSaving(true);
    try {
      if ((await onSubmit()) === false) stay(before);
    } catch (err) {
      setError(problemText(err, failed));
      stay(before);
    }
  };

  return (
    <Dialog
      {...dialog}
      busy={saving}
      error={error}
      actions={(close) => (
        <>
          {extraAction}
          <Button type="button" variant="secondary" onClick={close} disabled={saving}>
            {cancelLabel}
          </Button>
          <Button type="submit" variant={danger ? 'danger' : 'primary'} form={id} disabled={saving || !canSubmit}>
            {saving ? busyLabel : submitLabel}
          </Button>
        </>
      )}
    >
      <form id={id} ref={form} onSubmit={(e) => void submit(e)} noValidate>
        <fieldset disabled={saving} className={styles.fields}>
          {children}
        </fieldset>
      </form>
    </Dialog>
  );
}

export default FormDialog;
