import type { ReactNode } from 'react';
import { LuUsers } from 'react-icons/lu';
import PersonAvatar from '@features/people/components/PersonAvatar';
import type { Person } from '@shared/types/api';
import styles from './PersonTabs.module.css';

interface PersonTabsProps {
  people: Person[];
  /** null means everyone. */
  value: number | null;
  onChange: (personId: number | null) => void;
  /** Leave out the Everyone tab where only one person makes sense. */
  showEveryone?: boolean;
  /** Small text after each name, e.g. a count or a height. */
  detail?: (personId: number | null) => ReactNode;
  /** Other filters, kept on the same row. */
  children?: ReactNode;
}

/** Filters a page by person. The only person filter in the app. */
function PersonTabs({ people, value, onChange, showEveryone = true, detail, children }: PersonTabsProps) {
  const tab = (id: number | null, name: string, picture: ReactNode) => {
    const extra = detail?.(id);
    return (
      <button
        key={id ?? 'everyone'}
        type="button"
        className={styles.tab}
        aria-pressed={value === id}
        onClick={() => onChange(id)}
      >
        {picture}
        <span className={styles.name}>{name}</span>
        {extra != null && extra !== '' && <span className={styles.detail}>{extra}</span>}
      </button>
    );
  };

  return (
    <div className={styles.root}>
    <div className={children ? `${styles.row} ${styles.hasExtra}` : styles.row}>
      <div className={styles.tabs} role="group" aria-label="Show">
        {showEveryone &&
          tab(
            null,
            'Everyone',
            <span className={styles.everyone}>
              <LuUsers aria-hidden="true" />
            </span>
          )}
        {people.map((p) =>
          tab(
            p.id,
            p.name,
            <PersonAvatar avatar={p.avatar} gender={p.gender} alt="" className={styles.avatar} />
          )
        )}
      </div>
      {children && <div className={styles.extra}>{children}</div>}
    </div>
    </div>
  );
}

export default PersonTabs;
