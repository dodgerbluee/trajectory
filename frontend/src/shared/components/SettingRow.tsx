import type { ReactNode } from 'react';
import styles from './SettingRow.module.css';

interface SettingRowProps {
  title: ReactNode;
  /** Beside the title, for a fact such as On or Connected. */
  badge?: ReactNode;
  detail?: ReactNode;
  /** Before the title, e.g. a photo. */
  media?: ReactNode;
  children?: ReactNode;
}

/** One setting: what it is on the left, its control on the right. */
function SettingRow({ title, badge, detail, media, children }: SettingRowProps) {
  return (
    <div className={styles.root}>
      {media}
      <div className={styles.text}>
        <div className={styles.title}>
          {title}
          {badge}
        </div>
        {detail && <div className={styles.detail}>{detail}</div>}
      </div>
      {children && <div className={styles.controls}>{children}</div>}
    </div>
  );
}

export default SettingRow;
