import type { ReactNode } from 'react';
import Button from './Button';
import styles from '../styles/form.module.css';

interface SavePanelProps {
  /** On the main button, e.g. "Save sick visit". */
  label: string;
  saving: boolean;
  onCancel: () => void;
  /** Why it can't be saved yet. */
  problem?: string | null;
  /** Above the buttons. */
  children?: ReactNode;
}

/** The save and cancel buttons of a form page. Goes last inside the form. */
function SavePanel({ label, saving, onCancel, problem, children }: SavePanelProps) {
  return (
    <aside className={styles.panel}>
      {children && <div className={styles.toggles}>{children}</div>}
      <div className={styles.save}>
        {problem && (
          <p role="alert" className={styles.problem}>
            {problem}
          </p>
        )}
        <Button type="submit" fullWidth disabled={saving}>
          {saving ? 'Saving…' : label}
        </Button>
        <Button type="button" variant="secondary" fullWidth onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      </div>
    </aside>
  );
}

export default SavePanel;
