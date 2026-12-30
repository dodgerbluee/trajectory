import { useState, type InputHTMLAttributes } from 'react';
import { LuEye, LuEyeOff } from 'react-icons/lu';
import { useFieldIds } from '../hooks/useFieldIds';
import { FormFieldGroup } from './FormField';
import styles from './PasswordField.module.css';

interface PasswordFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
  error?: string;
  hint?: string;
}

/** A password input with a button to show what was typed. */
function PasswordField({ label, error, hint, required, id, ...props }: PasswordFieldProps) {
  const ids = useFieldIds(id, { error, hint });
  const [shown, setShown] = useState(false);

  return (
    <FormFieldGroup label={label} error={error} hint={hint} required={required} {...ids.group}>
      <div className={styles.wrap}>
        <input
          {...props}
          {...ids.input}
          type={shown ? 'text' : 'password'}
          required={required}
          className={['form-input', styles.input, error && 'error'].filter(Boolean).join(' ')}
        />
        <button
          type="button"
          className={styles.toggle}
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? 'Hide password' : 'Show password'}
        >
          {shown ? <LuEyeOff aria-hidden="true" /> : <LuEye aria-hidden="true" />}
        </button>
      </div>
    </FormFieldGroup>
  );
}

export default PasswordField;
