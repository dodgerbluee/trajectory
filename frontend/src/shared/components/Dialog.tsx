import type { ReactNode } from 'react';
import { Dialog as RadixDialog } from '@radix-ui/themes';
import styles from './Dialog.module.css';

interface DialogProps {
  title: ReactNode;
  children: ReactNode;
  /** Buttons, main one last. */
  actions?: ReactNode;
  onClose: () => void;
  /** While true, Escape and clicking outside do nothing. */
  busy?: boolean;
  width?: string;
  'data-onboarding'?: string;
}

/** A window over the page. Render it only while it should be open. */
function Dialog({ title, children, actions, onClose, busy, width = '480px', ...rest }: DialogProps) {
  return (
    <RadixDialog.Root open onOpenChange={(open) => !open && !busy && onClose()}>
      <RadixDialog.Content
        // Radix's own maxWidth needs its utilities stylesheet, which isn't loaded
        style={{ maxWidth: width }}
        aria-describedby={undefined}
        className={styles.root}
        {...rest}
      >
        <RadixDialog.Title className={styles.title}>{title}</RadixDialog.Title>
        {children}
        {actions && <div className={styles.actions}>{actions}</div>}
      </RadixDialog.Content>
    </RadixDialog.Root>
  );
}

export default Dialog;
