import { severityLabel } from '../severity';
import styles from './SeverityPicker.module.css';

interface SeverityPickerProps {
  value: number | null;
  onChange: (value: number | null) => void;
  disabled?: boolean;
}

/** 1 to 10. Pressing the current number clears it. */
function SeverityPicker({ value, onChange, disabled }: SeverityPickerProps) {
  return (
    <div>
      <div className={styles.head}>
        Severity
        {value != null && (
          <span className={styles.meaning}>
            {value} of 10, {severityLabel(value).toLowerCase()}
          </span>
        )}
      </div>
      <div role="group" aria-label="Severity" className={styles.scale}>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={n === value}
            aria-label={`${n}, ${severityLabel(n).toLowerCase()}`}
            data-filled={(value != null && n <= value) || undefined}
            disabled={disabled}
            onClick={() => onChange(n === value ? null : n)}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

export default SeverityPicker;
