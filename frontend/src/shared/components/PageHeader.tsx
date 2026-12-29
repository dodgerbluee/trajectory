import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LuChevronLeft } from 'react-icons/lu';
import styles from './PageHeader.module.css';

interface PageHeaderProps {
  title: ReactNode;
  /** Beside the title, e.g. a count or a badge. */
  note?: ReactNode;
  subtitle?: ReactNode;
  /** Before the title, e.g. an avatar. */
  media?: ReactNode;
  actions?: ReactNode;
  back?: { to: string; label: string; state?: unknown };
}

/** The top of every page: one h1, what it's about, and the main actions. */
function PageHeader({ title, note, subtitle, media, actions, back }: PageHeaderProps) {
  return (
    <header className={styles.root}>
      {back && (
        <Link to={back.to} state={back.state} className={styles.back}>
          <LuChevronLeft aria-hidden="true" />
          {back.label}
        </Link>
      )}
      <div className={styles.row}>
        {media}
        <div className={styles.text}>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>{title}</h1>
            {note}
          </div>
          {subtitle && <div className={styles.subtitle}>{subtitle}</div>}
        </div>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
    </header>
  );
}

export default PageHeader;
