import type { ReactNode } from 'react';
import ui from '../styles/ui.module.css';
import styles from '../styles/detail.module.css';

interface DetailSectionProps {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}

/** A titled block on a detail page. */
export function DetailSection({ title, action, children }: DetailSectionProps) {
  return (
    <section>
      <div className={styles.head}>
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export type Fact = [label: string, value: ReactNode];

/** Label and value rows; rows without a value are left out. */
export function Facts({ facts }: { facts: Fact[] }) {
  const shown = facts.filter(([, value]) => value != null && value !== '' && value !== false);
  if (shown.length === 0) return null;
  return (
    <dl className={ui.facts}>
      {shown.map(([label, value]) => (
        <div key={label} style={{ display: 'contents' }}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
