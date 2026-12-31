import styles from './ChipSelect.module.css';

interface ChipSelectProps<T extends string> {
  label: string;
  options: { value: T; label: string }[];
  value: T[];
  onChange: (value: T[]) => void;
  disabled?: boolean;
}

/** Every choice in view; press to add or remove. */
function ChipSelect<T extends string>({ label, options, value, onChange, disabled }: ChipSelectProps<T>) {
  return (
    <div role="group" data-first-field aria-label={label} className={styles.root}>
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            className={styles.chip}
            disabled={disabled}
            onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export default ChipSelect;
