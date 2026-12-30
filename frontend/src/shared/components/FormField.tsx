import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { useFieldIds } from '../hooks/useFieldIds';
import styles from './FormField.module.css';

interface FieldText {
  label?: string;
  error?: string;
  hint?: string;
}

interface InputFieldProps extends FieldText, InputHTMLAttributes<HTMLInputElement> {
  type?: 'text' | 'date' | 'time' | 'number' | 'email' | 'search' | 'tel' | 'url';
}

interface SelectFieldProps extends FieldText, SelectHTMLAttributes<HTMLSelectElement> {
  type: 'select';
  options: { value: string; label: string }[];
}

interface TextareaFieldProps extends FieldText, TextareaHTMLAttributes<HTMLTextAreaElement> {
  type: 'textarea';
}

type FormFieldProps = InputFieldProps | TextareaFieldProps | SelectFieldProps;

interface FormFieldGroupProps extends FieldText {
  required?: boolean;
  /** The input this labels. Leave it out when the children are not one input. */
  labelFor?: string;
  /** For the error or hint, so the input can point to it with aria-describedby. */
  messageId?: string;
  children: ReactNode;
}

/** A label, any kind of input, and the error or hint below it. */
export function FormFieldGroup({ label, required, error, hint, labelFor, messageId, children }: FormFieldGroupProps) {
  const Label = labelFor ? 'label' : 'span';
  return (
    <div className={styles.root}>
      {label && (
        <Label htmlFor={labelFor} className={styles.label}>
          {label}
          {required && (
            <span className={styles.requiredIndicator} aria-hidden="true">
              *
            </span>
          )}
        </Label>
      )}
      {children}
      {error ? (
        <span id={messageId} role="alert" className={styles.error}>
          {error}
        </span>
      ) : (
        hint && (
          <span id={messageId} className={styles.hint}>
            {hint}
          </span>
        )
      )}
    </div>
  );
}

// Which keyboard phones show. Measurements need the decimal point.
const INPUT_MODES: Record<string, InputHTMLAttributes<HTMLInputElement>['inputMode']> = {
  number: 'decimal',
  email: 'email',
  tel: 'tel',
  url: 'url',
  search: 'search',
};

function FormField({ label, error, hint, ...field }: FormFieldProps) {
  const ids = useFieldIds(field.id, { error, hint });
  const inputClass = error ? 'form-input error' : 'form-input';

  return (
    <FormFieldGroup label={label} required={field.required} error={error} hint={hint} {...ids.group}>
      {field.type === 'select' ? (
        <SelectInput {...field} {...ids.input} className={inputClass} />
      ) : field.type === 'textarea' ? (
        <textarea {...field} {...ids.input} className={error ? 'form-textarea error' : 'form-textarea'} />
      ) : (
        <input
          type="text"
          inputMode={field.type && INPUT_MODES[field.type]}
          {...field}
          {...ids.input}
          className={inputClass}
        />
      )}
    </FormFieldGroup>
  );
}

function SelectInput({ options, type: _type, ...props }: Omit<SelectFieldProps, keyof FieldText>) {
  return (
    <select {...props}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export default FormField;
