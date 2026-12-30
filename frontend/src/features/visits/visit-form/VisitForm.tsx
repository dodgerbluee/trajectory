import { useMemo, useState, type ComponentType, type FormEvent, type ReactNode } from 'react';
import { LuCheck, LuPlus } from 'react-icons/lu';
import FormField, { FormFieldGroup } from '@shared/components/FormField';
import SavePanel from '@shared/components/SavePanel';
import TagInput from '@shared/components/TagInput';
import { useHealthData } from '@/contexts/HealthDataContext';
import { isFutureDate } from '@lib/date-utils';
import { isAdult } from '@lib/health';
import type { Person } from '@shared/types/api';
import {
  findProblem,
  hasResults,
  MAIN_SECTION,
  openSections,
  SECTION_IDS,
  SECTION_LABELS,
  toPayload,
  type SectionId,
  type VisitDraft,
} from './model';
import {
  DentalSection,
  IllnessSection,
  InjurySection,
  MeasurementsSection,
  PrescriptionsSection,
  VaccinesSection,
  VisionSection,
  type SectionProps,
} from './sections';
import styles from '@shared/styles/form.module.css';

const SECTIONS: Record<SectionId, ComponentType<SectionProps>> = {
  measurements: MeasurementsSection,
  illness: IllnessSection,
  injury: InjurySection,
  vision: VisionSection,
  dental: DentalSection,
  vaccines: VaccinesSection,
  prescriptions: PrescriptionsSection,
};

interface VisitFormProps {
  person: Person | null;
  draft: VisitDraft;
  onChange: (update: (draft: VisitDraft) => VisitDraft) => void;
  saveLabel: string;
  saving: boolean;
  onSave: (payload: ReturnType<typeof toPayload>, upcoming: boolean) => void;
  onCancel: () => void;
  /** First, above the date: who and what kind. */
  intro?: ReactNode;
  /** At the end of the illness section. */
  illnessExtra?: ReactNode;
  /** Something outside the draft has changed too, so leaving would lose it. */
  changedElsewhere?: boolean;
  /** After the notes. Not shown for an upcoming visit. */
  children?: ReactNode;
}

const unique = (values: (string | null)[]) => [...new Set(values.filter((v): v is string => !!v?.trim()))];

function VisitForm({
  person,
  draft,
  onChange,
  saveLabel,
  saving,
  onSave,
  onCancel,
  intro,
  illnessExtra,
  changedElsewhere = false,
  children,
}: VisitFormProps) {
  const { visits } = useHealthData();
  const [initial] = useState(draft);
  const changed = changedElsewhere || JSON.stringify(draft) !== JSON.stringify(initial);
  const type = draft.visit_type;
  const main = MAIN_SECTION[type];
  const [extra, setExtra] = useState<SectionId[]>(() => openSections(type, draft).slice(1));
  const [showAll, setShowAll] = useState(() => hasResults(draft));
  const [problem, setProblem] = useState<string | null>(null);

  const future = !draft.visit_date || isFutureDate(draft.visit_date);
  const upcoming = future && !showAll;
  const sections = [main, ...SECTION_IDS.filter((id) => id !== main && extra.includes(id))];

  // Where this person has been before, newest first
  const [places, doctors] = useMemo(() => {
    const own = visits.filter((v) => v.person_id === person?.id);
    return [unique(own.map((v) => v.location)), unique(own.map((v) => v.doctor_name))];
  }, [visits, person?.id]);

  const set = (patch: Partial<VisitDraft>) => {
    setProblem(null);
    onChange((d) => ({ ...d, ...patch }));
  };

  const adult = person !== null && isAdult(person.date_of_birth, draft.visit_date || undefined);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const found = findProblem(draft, sections, upcoming);
    setProblem(found);
    if (!found) onSave(toPayload(draft, sections, upcoming), upcoming);
  };

  const toggle = (id: SectionId) =>
    setExtra((open) => (open.includes(id) ? open.filter((s) => s !== id) : [...open, id]));

  return (
    <form onSubmit={submit} className={styles.layout} noValidate>
      <div className={styles.main}>
        {intro}

        <section className={`${styles.section} ${intro ? styles.divided : ''}`}>
          <h2>When and where</h2>
          <div className={styles.fields}>
            <FormField label="Date" type="date" value={draft.visit_date} onChange={(e) => set({ visit_date: e.target.value })} disabled={saving} />
            <FormField label="Time" type="time" value={draft.visit_time ?? ''} onChange={(e) => set({ visit_time: e.target.value || null })} disabled={saving} />
            <FormField label="Location" type="text" list="visit-places" value={draft.location ?? ''} onChange={(e) => set({ location: e.target.value || null })} disabled={saving} />
            <FormField label="Doctor" type="text" list="visit-doctors" value={draft.doctor_name ?? ''} onChange={(e) => set({ doctor_name: e.target.value || null })} disabled={saving} />
            {(type === 'wellness' || draft.title) && (
              <div className={styles.wide}>
                <FormField
                  label="Title"
                  type="text"
                  placeholder="9 year checkup"
                  value={draft.title ?? ''}
                  onChange={(e) => set({ title: e.target.value || null })}
                  disabled={saving}
                />
              </div>
            )}
          </div>
          <datalist id="visit-places">
            {places.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
          <datalist id="visit-doctors">
            {doctors.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
        </section>

        {!upcoming &&
          sections.map((id) => {
            const Section = SECTIONS[id];
            return (
              <section key={id} className={`${styles.section} ${styles.divided}`}>
                <h2>{SECTION_LABELS[id]}</h2>
                <Section person={person} draft={draft} set={set} disabled={saving} adult={adult} />
                {id === 'illness' && illnessExtra}
              </section>
            );
          })}

        <section className={`${styles.section} ${styles.divided}`}>
          <h2>Notes</h2>
          <FormField
            type="textarea"
            aria-label="Notes"
            rows={4}
            placeholder={upcoming ? 'Questions to ask' : 'What the doctor said'}
            value={draft.notes ?? ''}
            onChange={(e) => set({ notes: e.target.value || null })}
            disabled={saving}
          />
          <FormFieldGroup label="Tags" labelFor="visit-tags">
            <TagInput id="visit-tags" tags={draft.tags ?? []} onChange={(tags) => set({ tags })} disabled={saving} placeholder="Follow-up" />
          </FormFieldGroup>
        </section>

        {!upcoming && children}
      </div>

      <SavePanel label={saveLabel} changed={changed} saving={saving} onCancel={onCancel} problem={problem}>
        {upcoming ? (
          <>
            <h2>Upcoming visit</h2>
            <p>Add how it went after the appointment.</p>
            <button type="button" className={styles.toggle} onClick={() => setShowAll(true)}>
              <LuPlus aria-hidden="true" />
              Add results now
            </button>
          </>
        ) : (
          <>
            <h2>Add to this visit</h2>
            {SECTION_IDS.filter((id) => id !== main).map((id) => {
              const on = extra.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={on}
                  className={styles.toggle}
                  onClick={() => toggle(id)}
                  disabled={saving}
                >
                  {on ? <LuCheck aria-hidden="true" /> : <LuPlus aria-hidden="true" />}
                  {SECTION_LABELS[id]}
                </button>
              );
            })}
          </>
        )}
      </SavePanel>
    </form>
  );
}

export default VisitForm;
