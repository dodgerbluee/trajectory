import type { ReactNode } from 'react';
import styles from './PickCards.module.css';

interface PickCardsProps<T extends string | number> {
  label: string;
  options: { value: T; label: string; media: ReactNode }[];
  value: T | null;
  onChange: (value: T) => void;
  /** Picture above the name instead of beside it. */
  stacked?: boolean;
  disabled?: boolean;
}

/** One choice out of a few, each with a picture. */
function PickCards<T extends string | number>({
  label,
  options,
  value,
  onChange,
  stacked,
  disabled,
}: PickCardsProps<T>) {
  return (
    <div role="group" aria-label={label} className={styles.root} data-stacked={stacked || undefined}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          className={styles.card}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.media}
          <span className={styles.name}>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export default PickCards;
