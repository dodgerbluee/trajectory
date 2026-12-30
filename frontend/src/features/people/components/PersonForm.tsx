import { useState, type FormEvent } from 'react';
import FormField from '@shared/components/FormField';
import SavePanel from '@shared/components/SavePanel';
import MeasureField from '@shared/components/MeasureField';
import UnitField from '@shared/components/UnitField';
import { todayKey, totalPounds } from '@lib/health';
import { getUnits } from '@lib/units';
import type { usePersonFormState } from '../hooks/usePersonFormState';
import PersonFields from './PersonFields';
import styles from '@shared/styles/form.module.css';

interface PersonFormProps {
  form: ReturnType<typeof usePersonFormState>;
  avatar?: string | null;
  saveLabel: string;
  saving: boolean;
  /** Called once the fields are valid. */
  onSave: (photo: File | null) => void;
  onCancel: () => void;
}

const toText = (value: number | null) => (value == null ? '' : String(value));
const toNumber = (text: string) => (text === '' ? null : Number(text));

function PersonForm({ form, avatar, saveLabel, saving, onSave, onCancel }: PersonFormProps) {
  const { formData, updateField, errors, validate } = form;
  const [initial] = useState(formData);
  const [photo, setPhoto] = useState<File | null>(null);
  const hasErrors = Object.values(errors).some(Boolean);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (validate()) onSave(photo);
  };

  return (
    <form onSubmit={submit} className={styles.layout} noValidate>
      <div className={styles.main}>
        <section className={styles.section}>
          <PersonFields form={form} avatar={avatar} photo={photo} onPhoto={setPhoto} disabled={saving} />
        </section>
        <section className={`${styles.section} ${styles.divided}`}>
          <h2>At birth</h2>
          <div className={styles.fields}>
            {getUnits() === 'metric' ? (
              <MeasureField
                label="Weight"
                measure="weight"
                value={totalPounds(toNumber(formData.birth_weight), toNumber(formData.birth_weight_ounces))}
                onChange={(v) => {
                  updateField('birth_weight', toText(v));
                  updateField('birth_weight_ounces', '');
                }}
                disabled={saving}
              />
            ) : (
              <>
                <UnitField
                  label="Weight"
                  unit="lb"
                  value={toNumber(formData.birth_weight)}
                  onChange={(v) => updateField('birth_weight', toText(v))}
                  disabled={saving}
                />
                <UnitField
                  label="Ounces"
                  unit="oz"
                  step={1}
                  max={15}
                  value={toNumber(formData.birth_weight_ounces)}
                  onChange={(v) => updateField('birth_weight_ounces', toText(v))}
                  disabled={saving}
                />
              </>
            )}
            <MeasureField
              label="Length"
              measure="length"
              value={toNumber(formData.birth_height)}
              onChange={(v) => updateField('birth_height', toText(v))}
              disabled={saving}
            />
            <FormField
              label="Due date"
              type="date"
              value={formData.due_date}
              max={todayKey()}
              onChange={(e) => updateField('due_date', e.target.value)}
              disabled={saving}
            />
          </div>
        </section>
        <section className={`${styles.section} ${styles.divided}`}>
          <h2>Notes</h2>
          <FormField
            type="textarea"
            aria-label="Notes"
            placeholder="Allergies, conditions, anything a sitter should know"
            rows={4}
            value={formData.notes}
            onChange={(e) => updateField('notes', e.target.value)}
            disabled={saving}
          />
        </section>
      </div>
      <SavePanel
        label={saveLabel}
        changed={photo !== null || JSON.stringify(formData) !== JSON.stringify(initial)}
        saving={saving}
        onCancel={onCancel}
        problem={hasErrors ? 'Fix the fields marked in red.' : null}
      />
    </form>
  );
}

export default PersonForm;
