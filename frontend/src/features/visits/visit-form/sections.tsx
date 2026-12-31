import { useState } from 'react';
import { LuPlus, LuX } from 'react-icons/lu';
import Button from '@shared/components/Button';
import Checkbox from '@shared/components/Checkbox';
import ChipSelect from '@shared/components/ChipSelect';
import FormField from '@shared/components/FormField';
import MeasureField from '@shared/components/MeasureField';
import UnitField from '@shared/components/UnitField';
import IllnessFields from '@features/illnesses/components/IllnessFields';
import { formatPercentile, growthAt, totalPounds } from '@lib/health';
import { getUnits } from '@lib/units';
import type { EyeRefraction, Person, Prescription } from '@shared/types/api';
import type { VisitDraft } from './model';
import form from '@shared/styles/form.module.css';
import styles from './sections.module.css';

export interface SectionProps {
  /** Null until one is picked. */
  person: Person | null;
  draft: VisitDraft;
  set: (patch: Partial<VisitDraft>) => void;
  disabled: boolean;
  /** Adults aren't on growth charts, so they get no percentiles. */
  adult: boolean;
}

export function MeasurementsSection({ person, draft, set, disabled, adult }: SectionProps) {
  const metric = getUnits() === 'metric';
  // Left blank, these are worked out from the rest
  const growth =
    person && draft.visit_date
      ? growthAt(person, draft.visit_date, {
          ...draft,
          bmi_value: draft.bmi_value ?? null,
          height_percentile: null,
          weight_percentile: null,
          bmi_percentile: null,
          head_circumference_percentile: null,
        })
      : null;
  const percentile = (
    field: 'weight_percentile' | 'height_percentile' | 'bmi_percentile' | 'head_circumference_percentile',
    of: string,
    value: number | null | undefined
  ) =>
    !adult && (
      <UnitField
        label={`${of} percentile`}
        unit="%"
        max={100}
        placeholder={value == null ? undefined : `${formatPercentile(value)} (auto)`}
        value={draft[field]}
        onChange={(v) => set({ [field]: v })}
        disabled={disabled}
      />
    );
  return (
    <div className={form.fields}>
      <MeasureField label="Height" measure="length" value={draft.height_value} onChange={(v) => set({ height_value: v })} disabled={disabled} />
      {percentile('height_percentile', 'Height', growth?.heightPercentile)}
      {metric ? (
        <MeasureField
          label="Weight"
          measure="weight"
          value={totalPounds(draft.weight_value, draft.weight_ounces)}
          onChange={(v) => set({ weight_value: v, weight_ounces: null })}
          disabled={disabled}
        />
      ) : (
        <div className={adult ? undefined : styles.pair}>
          <UnitField label="Weight" unit="lb" value={draft.weight_value} onChange={(v) => set({ weight_value: v })} disabled={disabled} />
          {!adult && (
            <UnitField
              label="Ounces"
              unit="oz"
              step={1}
              max={15}
              value={draft.weight_ounces}
              onChange={(v) => set({ weight_ounces: v })}
              disabled={disabled}
            />
          )}
        </div>
      )}
      {percentile('weight_percentile', 'Weight', growth?.weightPercentile)}
      <UnitField label="BMI" placeholder={growth?.bmi == null ? undefined : `${growth.bmi} (auto)`} value={draft.bmi_value} onChange={(v) => set({ bmi_value: v })} disabled={disabled} />
      {percentile('bmi_percentile', 'BMI', growth?.bmiPercentile)}
      {!adult && (
        <MeasureField
          label="Head size"
          measure="length"
          value={draft.head_circumference_value}
          onChange={(v) => set({ head_circumference_value: v })}
          disabled={disabled}
        />
      )}
      {percentile('head_circumference_percentile', 'Head size', growth?.headPercentile)}
      <FormField
        label="Blood pressure"
        type="text"
        placeholder="100/65"
        value={draft.blood_pressure ?? ''}
        onChange={(e) => set({ blood_pressure: e.target.value || null })}
        disabled={disabled}
      />
      <UnitField label="Heart rate" unit="bpm" step={1} max={250} value={draft.heart_rate} onChange={(v) => set({ heart_rate: v })} disabled={disabled} />
    </div>
  );
}

export function IllnessSection({ draft, set, disabled }: SectionProps) {
  return (
    <IllnessFields
      value={{
        types: draft.illnesses,
        start: draft.illness_start_date ?? null,
        end: draft.end_date ?? null,
        temperature: draft.temperature ?? null,
        symptoms: draft.symptoms ?? null,
      }}
      onChange={(patch) =>
        set({
          ...('types' in patch && { illnesses: patch.types }),
          ...('start' in patch && { illness_start_date: patch.start }),
          ...('end' in patch && { end_date: patch.end }),
          ...('temperature' in patch && { temperature: patch.temperature }),
          ...('symptoms' in patch && { symptoms: patch.symptoms }),
        })
      }
      maxStart={draft.visit_date || undefined}
      disabled={disabled}
    />
  );
}

export function InjurySection({ draft, set, disabled }: SectionProps) {
  return (
    <div className={form.fields}>
      <FormField
        label="What happened"
        type="text"
        placeholder="Sprain, cut, burn"
        value={draft.injury_type ?? ''}
        onChange={(e) => set({ injury_type: e.target.value || null })}
        disabled={disabled}
      />
      <FormField
        label="Where on the body"
        type="text"
        placeholder="Left ankle"
        value={draft.injury_location ?? ''}
        onChange={(e) => set({ injury_location: e.target.value || null })}
        disabled={disabled}
      />
      <div className={form.wide}>
        <FormField
          label="Treatment"
          type="text"
          placeholder="Splint and rest"
          value={draft.treatment ?? ''}
          onChange={(e) => set({ treatment: e.target.value || null })}
          disabled={disabled}
        />
      </div>
    </div>
  );
}

const NO_REFRACTION: EyeRefraction = { sphere: null, cylinder: null, axis: null };

export function VisionSection({ draft, set, disabled }: SectionProps) {
  const refraction = draft.vision_refraction ?? { od: NO_REFRACTION, os: NO_REFRACTION };
  return (
    <>
      {(
        [
          ['od', 'Right eye'],
          ['os', 'Left eye'],
        ] as const
      ).map(([side, name]) => {
        const eye = refraction[side] ?? NO_REFRACTION;
        const setEye = (patch: Partial<EyeRefraction>) =>
          set({ vision_refraction: { ...refraction, [side]: { ...eye, ...patch } } });
        return (
          <div key={side} role="group" aria-label={name} className={styles.eye}>
            <span className={styles.eyeName}>{name}</span>
            <UnitField label="Sphere" step={0.25} min={-30} max={30} inputMode="text" value={eye.sphere} onChange={(sphere) => setEye({ sphere })} disabled={disabled} />
            <UnitField label="Cylinder" step={0.25} min={-15} max={15} inputMode="text" value={eye.cylinder} onChange={(cylinder) => setEye({ cylinder })} disabled={disabled} />
            <UnitField label="Axis" unit="°" step={1} max={180} value={eye.axis} onChange={(axis) => setEye({ axis })} disabled={disabled} />
          </div>
        );
      })}
      <FormField
        label="Vision notes"
        type="text"
        value={refraction.notes ?? ''}
        onChange={(e) => set({ vision_refraction: { ...refraction, notes: e.target.value || undefined } })}
        disabled={disabled}
      />
      <div className={form.checks}>
        <Checkbox label="Ordered glasses" checked={!!draft.ordered_glasses} onChange={(v) => set({ ordered_glasses: v })} disabled={disabled} />
        <Checkbox label="Ordered contacts" checked={!!draft.ordered_contacts} onChange={(v) => set({ ordered_contacts: v })} disabled={disabled} />
      </div>
    </>
  );
}

const PROCEDURES = [
  { value: '', label: 'Choose one' },
  { value: 'checkup', label: 'Checkup' },
  { value: 'cleaning', label: 'Cleaning' },
  { value: 'filling', label: 'Filling' },
  { value: 'extraction', label: 'Extraction' },
  { value: 'xray', label: 'X-ray' },
  { value: 'fluoride', label: 'Fluoride' },
  { value: 'sealant', label: 'Sealant' },
  { value: 'orthodontic', label: 'Orthodontic' },
  { value: 'emergency', label: 'Emergency' },
  { value: 'other', label: 'Other' },
];

const CLEANINGS = [
  { value: '', label: 'Choose one' },
  { value: 'routine', label: 'Routine' },
  { value: 'deep', label: 'Deep' },
  { value: 'polish', label: 'Polish' },
];

export function DentalSection({ draft, set, disabled }: SectionProps) {
  return (
    <>
      <div className={form.fields}>
        <FormField
          label="Procedure"
          type="select"
          options={PROCEDURES}
          value={draft.dental_procedure_type ?? ''}
          onChange={(e) => set({ dental_procedure_type: e.target.value || null })}
          disabled={disabled}
        />
        {draft.dental_procedure_type === 'cleaning' && (
          <FormField
            label="Cleaning"
            type="select"
            options={CLEANINGS}
            value={draft.cleaning_type ?? ''}
            onChange={(e) => set({ cleaning_type: e.target.value || null })}
            disabled={disabled}
          />
        )}
      </div>
      <div className={form.fields}>
        <UnitField label="Cavities found" step={1} inputMode="numeric" value={draft.cavities_found} onChange={(v) => set({ cavities_found: v })} disabled={disabled} />
        <UnitField label="Cavities filled" step={1} inputMode="numeric" value={draft.cavities_filled} onChange={(v) => set({ cavities_filled: v })} disabled={disabled} />
      </div>
      <div className={form.checks}>
        <Checkbox label="X-rays" checked={!!draft.xrays_taken} onChange={(v) => set({ xrays_taken: v })} disabled={disabled} />
        <Checkbox label="Fluoride" checked={!!draft.fluoride_treatment} onChange={(v) => set({ fluoride_treatment: v })} disabled={disabled} />
        <Checkbox label="Sealants" checked={!!draft.sealants_applied} onChange={(v) => set({ sealants_applied: v })} disabled={disabled} />
      </div>
    </>
  );
}

const COMMON_VACCINES = [
  'DTaP',
  'Tdap',
  'Hib',
  'IPV',
  'Pneumococcal',
  'Rotavirus',
  'RSV',
  'MMR',
  'Varicella',
  'Hepatitis A',
  'Hepatitis B',
  'HPV',
  'Influenza',
  'COVID-19',
  'Meningococcal',
  'Meningococcal B',
  'Shingles',
];

export function VaccinesSection({ draft, set, disabled }: SectionProps) {
  const given = draft.vaccines_administered ?? [];
  const [other, setOther] = useState('');
  // Ones added by hand stay in view when unticked, until the form closes
  const [added, setAdded] = useState(() => given.filter((v) => !COMMON_VACCINES.includes(v)));
  const names = [...COMMON_VACCINES, ...added];

  const add = () => {
    const typed = other.trim().replace(/\s+/g, ' ');
    if (!typed) return;
    const name = names.find((n) => n.toLowerCase() === typed.toLowerCase()) ?? typed;
    if (!names.includes(name)) setAdded([...added, name]);
    if (!given.includes(name)) set({ vaccines_administered: [...given, name] });
    setOther('');
  };

  return (
    <>
      <ChipSelect
        label="Vaccines"
        options={names.map((name) => ({ value: name, label: name }))}
        value={given}
        onChange={(vaccines_administered) => set({ vaccines_administered })}
        disabled={disabled}
      />
      <div className={styles.other}>
        <FormField
          label="Another vaccine"
          type="text"
          placeholder="Typhoid, or HPV 2nd dose"
          maxLength={100}
          value={other}
          onChange={(e) => setOther(e.target.value)}
          // Typed but not added is easy to miss, so leaving the field adds it
          onBlur={add}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            add();
          }}
          disabled={disabled}
        />
        <Button type="button" variant="secondary" onClick={add} disabled={disabled || !other.trim()}>
          <LuPlus aria-hidden="true" />
          Add
        </Button>
      </div>
    </>
  );
}

const NO_PRESCRIPTION: Prescription = { medication: '', dosage: '', duration: '', notes: '' };

export function PrescriptionsSection({ draft, set, disabled }: SectionProps) {
  const list = draft.prescriptions?.length ? draft.prescriptions : [NO_PRESCRIPTION];
  const update = (index: number, patch: Partial<Prescription>) =>
    set({ prescriptions: list.map((rx, i) => (i === index ? { ...rx, ...patch } : rx)) });

  return (
    <>
      {list.map((rx, i) => {
        // Labels must stay unique when there are several
        const suffix = list.length > 1 ? ` ${i + 1}` : '';
        return (
          <div key={i} role="group" aria-label={`Prescription${suffix}`} className={styles.prescription}>
            <div className={form.fields}>
              <FormField label={`Medicine${suffix}`} type="text" placeholder="Amoxicillin" value={rx.medication} onChange={(e) => update(i, { medication: e.target.value })} disabled={disabled} />
              <FormField label={`Dose${suffix}`} type="text" placeholder="400 mg twice a day" value={rx.dosage} onChange={(e) => update(i, { dosage: e.target.value })} disabled={disabled} />
              <FormField label={`How long${suffix}`} type="text" placeholder="10 days" value={rx.duration} onChange={(e) => update(i, { duration: e.target.value })} disabled={disabled} />
              <FormField label={`Instructions${suffix}`} type="text" placeholder="With food" value={rx.notes ?? ''} onChange={(e) => update(i, { notes: e.target.value })} disabled={disabled} />
            </div>
            {list.length > 1 && (
              <Button type="button" variant="secondary" onClick={() => set({ prescriptions: list.filter((_, j) => j !== i) })} disabled={disabled}>
                <LuX aria-hidden="true" />
                Remove
              </Button>
            )}
          </div>
        );
      })}
      <div>
        <Button type="button" variant="secondary" onClick={() => set({ prescriptions: [...list, NO_PRESCRIPTION] })} disabled={disabled}>
          <LuPlus aria-hidden="true" />
          Add another
        </Button>
      </div>
    </>
  );
}
