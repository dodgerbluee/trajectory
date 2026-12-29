import { useId, type InputHTMLAttributes } from 'react';
import { FormFieldGroup } from './FormField';
import styles from './UnitField.module.css';

interface UnitFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  label: string;
  /** Shown inside the box, e.g. "lb". */
  unit?: string;
  value: number | null | undefined;
  onChange: (value: number | null) => void;
}

/** A number with its unit. Empty means not measured, which is not zero. */
function UnitField({ label, unit, value, onChange, step = 'any', min = 0, ...props }: UnitFieldProps) {
  const id = useId();
  return (
    <FormFieldGroup label={label} labelFor={id}>
      <div className={styles.wrap}>
        <input
          inputMode="decimal"
          {...props}
          id={id}
          type="number"
          step={step}
          min={min}
          className="form-input"
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
        />
        {unit && (
          <span className={styles.unit} aria-hidden="true">
            {unit}
          </span>
        )}
      </div>
    </FormFieldGroup>
  );
}

export default UnitField;
