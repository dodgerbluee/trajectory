import type { ReactNode } from 'react';
import styles from './SettingRow.module.css';

interface SettingRowProps {
  title: ReactNode;
  detail?: ReactNode;
  children?: ReactNode;
}

/** One setting: what it is on the left, its control on the right. */
function SettingRow({ title, detail, children }: SettingRowProps) {
  return (
    <div className={styles.root}>
      <div className={styles.text}>
        <div className={styles.title}>{title}</div>
        {detail && <div className={styles.detail}>{detail}</div>}
      </div>
      {children}
    </div>
  );
}

export default SettingRow;
