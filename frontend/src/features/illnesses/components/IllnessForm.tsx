import { useState, type ReactNode } from 'react';
import { useHealthData } from '@/contexts/HealthDataContext';
import FormDialog from '@shared/components/FormDialog';
import FormField from '@shared/components/FormField';
import { formatDay, todayKey, visitTitle } from '@lib/health';
import { FormProblem } from '@lib/problems';
import type { Illness, IllnessType } from '@shared/types/api';
import { temperatureProblem } from '@features/visits/visit-form/model';
import IllnessFields from './IllnessFields';
import SeverityPicker from './SeverityPicker';
import styles from '@shared/styles/form.module.css';

export interface IllnessPayload {
  illness_types: IllnessType[];
  start_date: string;
  end_date: string | null;
  symptoms: string | null;
  temperature: number | null;
  severity: number | null;
  visit_id: number | null;
  notes: string | null;
}

interface IllnessFormProps {
  title: string;
  description?: string;
  /** Whose illness. Null until picked. */
  personId: number | null;
  illness?: Illness;
  saveLabel: string;
  /** Saves and leaves. What it throws is shown in the form. */
  onSave: (payload: IllnessPayload) => Promise<void>;
  onCancel: () => void;
  /** Above the illness itself. */
  intro?: ReactNode;
}

function IllnessForm({ title, description, personId, illness, saveLabel, onSave, onCancel, intro }: IllnessFormProps) {
  const { visits } = useHealthData();
  const [initial] = useState<IllnessPayload>(() => ({
    illness_types: illness?.illness_types ?? [],
    start_date: illness?.start_date.split('T')[0] ?? todayKey(),
    end_date: illness?.end_date?.split('T')[0] ?? null,
    symptoms: illness?.symptoms ?? null,
    temperature: illness?.temperature ?? null,
    severity: illness?.severity ?? null,
    visit_id: illness?.visit_id ?? null,
    notes: illness?.notes ?? null,
  }));
  const [value, setValue] = useState(initial);
  const set = (patch: Partial<IllnessPayload>) => setValue((v) => ({ ...v, ...patch }));

  const linkable = visits.filter(
    (v) => v.person_id === personId && (v.visit_type === 'sick' || v.id === illness?.visit_id)
  );
  // Picking someone else drops a link to the first person's visit
  const visitId = linkable.some((v) => v.id === value.visit_id) ? value.visit_id : null;

  const submit = async () => {
    const problem = !personId
      ? 'Pick who was sick.'
      : value.illness_types.length === 0
        ? 'Pick at least one illness.'
        : !value.start_date
          ? 'Say when it started.'
          : value.end_date && value.end_date < value.start_date
            ? 'It can’t end before it started.'
            : temperatureProblem(value.temperature);
    if (problem) throw new FormProblem(problem);
    await onSave({ ...value, visit_id: visitId });
  };

  return (
    <FormDialog
      title={title}
      description={description}
      size="regular"
      dirty={JSON.stringify(value) !== JSON.stringify(initial)}
      submitLabel={saveLabel}
      failed="Could not save the illness"
      onSubmit={submit}
      onClose={onCancel}
    >
      <div className={styles.main}>
        {intro}
        <section className={`${styles.section} ${intro ? styles.divided : ''}`}>
          <h2>Illness</h2>
          <IllnessFields
            value={{
              types: value.illness_types,
              start: value.start_date,
              end: value.end_date,
              temperature: value.temperature,
              symptoms: value.symptoms,
            }}
            onChange={({ types, start, end, ...rest }) =>
              set({
                ...rest,
                ...(types && { illness_types: types }),
                ...(start !== undefined && { start_date: start ?? '' }),
                ...(end !== undefined && { end_date: end }),
              })
            }
            maxStart={todayKey()}
          >
            <SeverityPicker value={value.severity} onChange={(severity) => set({ severity })} />
          </IllnessFields>
        </section>
        <section className={`${styles.section} ${styles.divided}`}>
          {linkable.length > 0 && (
            <FormField
              label="Doctor visit for this"
              type="select"
              value={visitId?.toString() ?? ''}
              onChange={(e) => set({ visit_id: e.target.value ? Number(e.target.value) : null })}
              options={[
                { value: '', label: 'None' },
                ...linkable.map((v) => ({
                  value: v.id.toString(),
                  label: `${visitTitle(v)}, ${formatDay(v.visit_date)}`,
                })),
              ]}
            />
          )}
          <FormField
            label="Notes"
            type="textarea"
            rows={4}
            value={value.notes ?? ''}
            onChange={(e) => set({ notes: e.target.value || null })}
          />
        </section>
      </div>
    </FormDialog>
  );
}

export default IllnessForm;
