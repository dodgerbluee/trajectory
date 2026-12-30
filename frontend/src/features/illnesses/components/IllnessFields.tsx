import type { ReactNode } from 'react';
import ChipSelect from '@shared/components/ChipSelect';
import FormField from '@shared/components/FormField';
import MeasureField from '@shared/components/MeasureField';
import { ILLNESS_LABELS } from '@lib/health';
import type { IllnessType } from '@shared/types/api';
import styles from '@shared/styles/form.module.css';

const OPTIONS = (Object.keys(ILLNESS_LABELS) as IllnessType[]).map((value) => ({
  value,
  label: value === 'other' ? 'Other' : ILLNESS_LABELS[value],
}));

interface IllnessValues {
  types: IllnessType[];
  start: string | null;
  end: string | null;
  temperature: number | null;
  symptoms: string | null;
}

interface IllnessFieldsProps {
  value: IllnessValues;
  onChange: (patch: Partial<IllnessValues>) => void;
  /** The illness can't start after this. */
  maxStart?: string;
  disabled?: boolean;
  /** Below the shared fields. */
  children?: ReactNode;
}

/** What someone had and how it went. Shared by sick visits and illnesses. */
function IllnessFields({ value, onChange, maxStart, disabled, children }: IllnessFieldsProps) {
  return (
    <>
      <ChipSelect
        label="Illness"
        options={OPTIONS}
        value={value.types}
        onChange={(types) => onChange({ types })}
        disabled={disabled}
      />
      <div className={`${styles.fields} ${styles.three}`}>
        <FormField
          label="Started"
          type="date"
          value={value.start ?? ''}
          max={maxStart}
          onChange={(e) => onChange({ start: e.target.value || null })}
          disabled={disabled}
        />
        <FormField
          label="Ended"
          type="date"
          value={value.end ?? ''}
          min={value.start ?? undefined}
          onChange={(e) => onChange({ end: e.target.value || null })}
          disabled={disabled}
        />
        <MeasureField
          label="Temperature"
          measure="temperature"
          value={value.temperature}
          onChange={(temperature) => onChange({ temperature })}
          min={95}
          max={110}
          disabled={disabled}
        />
      </div>
      <FormField
        label="Symptoms"
        type="textarea"
        rows={2}
        value={value.symptoms ?? ''}
        placeholder="Sore throat, fever"
        onChange={(e) => onChange({ symptoms: e.target.value || null })}
        disabled={disabled}
      />
      {children}
    </>
  );
}

export default IllnessFields;
