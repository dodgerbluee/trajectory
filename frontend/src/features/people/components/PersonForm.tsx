import { useState } from 'react';
import FormDialog from '@shared/components/FormDialog';
import FormField from '@shared/components/FormField';
import MeasureField from '@shared/components/MeasureField';
import UnitField from '@shared/components/UnitField';
import { todayKey, totalPounds } from '@lib/health';
import { getUnits } from '@lib/units';
import type { usePersonFormState } from '../hooks/usePersonFormState';
import PersonFields from './PersonFields';
import styles from '@shared/styles/form.module.css';

interface PersonFormProps {
  title: string;
  form: ReturnType<typeof usePersonFormState>;
  avatar?: string | null;
  saveLabel: string;
  /** Called once the fields are valid. Saves and leaves. */
  onSave: (photo: File | null) => Promise<void>;
  onCancel: () => void;
}

const toText = (value: number | null) => (value == null ? '' : String(value));
const toNumber = (text: string) => (text === '' ? null : Number(text));

function PersonForm({ title, form, avatar, saveLabel, onSave, onCancel }: PersonFormProps) {
  const { formData, updateField, validate } = form;
  const [initial] = useState(formData);
  const [photo, setPhoto] = useState<File | null>(null);

  return (
    <FormDialog
      title={title}
      size="regular"
      dirty={photo !== null || JSON.stringify(formData) !== JSON.stringify(initial)}
      submitLabel={saveLabel}
      failed="Could not save the changes"
      onSubmit={() => validate() && onSave(photo)}
      onClose={onCancel}
    >
      <div className={styles.main}>
        <section className={styles.section}>
          <PersonFields form={form} avatar={avatar} photo={photo} onPhoto={setPhoto} />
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
              />
            ) : (
              <>
                <UnitField
                  label="Weight"
                  unit="lb"
                  value={toNumber(formData.birth_weight)}
                  onChange={(v) => updateField('birth_weight', toText(v))}
                />
                <UnitField
                  label="Ounces"
                  unit="oz"
                  step={1}
                  max={15}
                  value={toNumber(formData.birth_weight_ounces)}
                  onChange={(v) => updateField('birth_weight_ounces', toText(v))}
                />
              </>
            )}
            <MeasureField
              label="Length"
              measure="length"
              value={toNumber(formData.birth_height)}
              onChange={(v) => updateField('birth_height', toText(v))}
            />
            <FormField
              label="Due date"
              type="date"
              value={formData.due_date}
              max={todayKey()}
              onChange={(e) => updateField('due_date', e.target.value)}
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
          />
        </section>
      </div>
    </FormDialog>
  );
}

export default PersonForm;
