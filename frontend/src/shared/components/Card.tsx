import type { HTMLAttributes, ReactNode } from 'react';
import styles from './Card.module.css';

interface CardProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  children: ReactNode;
  title?: ReactNode;
  icon?: ReactNode;
  /** Right side of the title row: a link, a value, a small control. */
  action?: ReactNode;
}

function Card({ children, title, icon, action, className = '', ...rest }: CardProps) {
  return (
    <div {...rest} className={[styles.root, className].filter(Boolean).join(' ')} data-card-root>
      {(title || action) && (
        <div className={styles.header}>
          {title && (
            <h2 className={styles.title} data-card-title>
              {icon && <span className={styles.titleIcon}>{icon}</span>}
              <span>{title}</span>
            </h2>
          )}
          {action && <div className={styles.action}>{action}</div>}
        </div>
      )}
      <div className={styles.content} data-card-content>
        {children}
      </div>
    </div>
  );
}

export default Card;
