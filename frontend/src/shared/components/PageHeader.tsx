import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LuChevronLeft } from 'react-icons/lu';
import { usePageTitle } from '../hooks/usePageTitle';
import styles from './PageHeader.module.css';

interface PageHeaderProps {
  title: ReactNode;
  /** Names the browser tab. The title's own text unless given. */
  tabTitle?: string;
  /** Beside the title, e.g. a count or a badge. */
  note?: ReactNode;
  subtitle?: ReactNode;
  /** Before the title, e.g. an avatar. */
  media?: ReactNode;
  actions?: ReactNode;
  back?: { to: string; label: string; state?: unknown };
}

/** The top of every page: one h1, what it's about, and the main actions. */
function PageHeader({ title, tabTitle, note, subtitle, media, actions, back }: PageHeaderProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [text, setText] = useState(tabTitle);
  // The title can be more than text, so read what it came out as
  useEffect(() => setText(tabTitle ?? heading.current?.textContent ?? undefined), [title, tabTitle]);
  usePageTitle(text);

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
            <h1 ref={heading} className={styles.title}>{title}</h1>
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
