import { useRef, useState, type ReactNode } from 'react';
import { Dialog as RadixDialog } from '@radix-ui/themes';
import { LuX } from 'react-icons/lu';
import { useKeepPage } from '@shared/hooks/useKeepPage';
import DiscardChanges from './DiscardChanges';
import UnsavedChanges from './UnsavedChanges';
import styles from './Dialog.module.css';

const WIDTHS = { compact: '420px', regular: '680px', wide: '960px' };

export interface DialogProps {
  title: ReactNode;
  /** One line under the title. */
  description?: ReactNode;
  children?: ReactNode;
  /** Buttons, main one last. `close` asks first when there is something to lose. */
  actions?: (close: () => void) => ReactNode;
  /** Why it did not work, above the buttons. */
  error?: string | null;
  onClose: () => void;
  /** While true it cannot be closed. */
  busy?: boolean;
  /** Something would be lost by closing it. */
  dirty?: boolean;
  /** Compact for questions and up to three fields. */
  size?: keyof typeof WIDTHS;
  'data-onboarding'?: string;
}

const FIELDS = 'input:not([hidden], [type="hidden"]), select, textarea, [data-first-field] button';

/** Where each open window gives the focus back to. */
const openersOf = new WeakMap<Element, HTMLElement[]>();

/**
 * What opened the window, best first. A menu is gone by then, so what opened the menu. When
 * this window takes the place of another one, what opened that.
 */
function findOpeners(): HTMLElement[] {
  const active = document.activeElement as HTMLElement | null;
  const trigger = active?.closest('[role="menu"]')?.getAttribute('aria-labelledby');
  const opener = trigger ? document.getElementById(trigger) : active;
  const around = opener?.closest('[role="dialog"]');
  return [...(opener ? [opener] : []), ...((around && openersOf.get(around)) ?? [])];
}

/** A window over the page. Render it only while it should be open. */
function Dialog({
  title,
  description,
  children,
  actions,
  error,
  onClose,
  busy = false,
  dirty = false,
  size = 'compact',
  ...rest
}: DialogProps) {
  const [openers] = useState(findOpeners);
  const [asking, setAsking] = useState(false);
  const discarded = useRef(false);
  useKeepPage();

  const close = () => {
    if (busy) return;
    if (dirty) setAsking(true);
    else onClose();
  };

  return (
    <RadixDialog.Root open onOpenChange={(open) => !open && close()}>
      <RadixDialog.Content
        // Radix's own maxWidth needs its utilities stylesheet, which isn't loaded
        style={{ maxWidth: WIDTHS[size] }}
        {...(description ? {} : { 'aria-describedby': undefined })}
        className={styles.root}
        onOpenAutoFocus={(e) => {
          openersOf.set(e.currentTarget as HTMLElement, openers);
          const first = (e.currentTarget as HTMLElement).querySelector<HTMLElement>(`.${styles.body} :is(${FIELDS})`);
          if (!first) return;
          e.preventDefault();
          first.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          openers.find((opener) => opener.isConnected)?.focus({ preventScroll: true });
        }}
        {...rest}
      >
        <div className={styles.head}>
          <RadixDialog.Title as="h2" className={styles.title}>{title}</RadixDialog.Title>
          {description && <RadixDialog.Description className={styles.description}>{description}</RadixDialog.Description>}
        </div>
        {children && <div className={styles.body}>{children}</div>}
        {(error || actions) && (
          <div className={styles.foot}>
            {error && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
            {actions && <div className={styles.actions}>{actions(close)}</div>}
          </div>
        )}
        {/* Last, so that opening a question does not start on it */}
        <button type="button" className={styles.close} aria-label="Close" onClick={close} disabled={busy}>
          <LuX aria-hidden="true" />
        </button>
        {dirty && !busy && <UnsavedChanges unless={discarded} />}
        {asking && (
          <DiscardChanges
            onKeep={() => setAsking(false)}
            onDiscard={() => {
              discarded.current = true;
              onClose();
            }}
          />
        )}
      </RadixDialog.Content>
    </RadixDialog.Root>
  );
}

export default Dialog;
