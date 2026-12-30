import ui from '@shared/styles/ui.module.css';
import { fieldLabel, formatChangeValue, realChanges, type FieldChanges } from '../field-changes';
import styles from './AuditDiffView.module.css';

/** Before and after for each changed field in a change history entry. */
function AuditDiffView({ changes }: { changes: FieldChanges }) {
  const shown = realChanges(changes);
  if (shown.length === 0) return <p className={ui.empty}>No details were recorded.</p>;

  return (
    <dl className={styles.list}>
      {shown.map(([name, { before, after }]) => (
        <div key={name} className={styles.change}>
          <dt>{fieldLabel(name)}</dt>
          <dd>
            <span className={ui.srOnly}>Before: </span>
            <span className={styles.before}>{formatChangeValue(before, name) || 'Empty'}</span>
          </dd>
          <dd>
            <span className={ui.srOnly}>After: </span>
            {formatChangeValue(after, name) || 'Empty'}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default AuditDiffView;
