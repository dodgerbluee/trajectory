import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { LuX } from 'react-icons/lu';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import SeverityPicker from '@features/illnesses/components/SeverityPicker';
import { PersonAvatar } from '@features/people/components';
import { LinkButton } from '@shared/components/Button';
import Checkbox from '@shared/components/Checkbox';
import ErrorMessage from '@shared/components/ErrorMessage';
import FileUpload from '@shared/components/FileUpload';
import PageHeader from '@shared/components/PageHeader';
import PageSkeleton from '@shared/components/PageSkeleton';
import PickCards from '@shared/components/PickCards';
import VisitTypeChip from '@shared/components/VisitTypeChip';
import { VISIT_TYPES } from '@shared/components/VisitTypeFilter';
import { useLeaveForm, useNotify } from '@shared/hooks';
import { errorMessage, visitsApi } from '@lib/api';
import { isSickNow, todayKey, visitTypeLabel } from '@lib/health';
import type { VisitType } from '@shared/types/api';
import { emptyDraft, type toPayload } from '../visit-form/model';
import VisitForm from '../visit-form/VisitForm';
import ui from '@shared/styles/ui.module.css';
import form from '@shared/styles/form.module.css';
import styles from './AddVisitPage.module.css';

const isVisitType = (value: string | null): value is VisitType =>
  VISIT_TYPES.includes(value as VisitType);

function AddVisitPage() {
  const params = useParams();
  const [query] = useSearchParams();
  const navigate = useNavigate();
  const { people: everyone, illnesses, loading, error, reload } = useHealthData();
  const people = everyone.filter(useFamilyPermissions().canEditRecords);
  const [notify, notice] = useNotify();
  const [pickedId, setPickedId] = useState<number | null>(null);
  const [draft, setDraft] = useState(() => {
    const type = query.get('type');
    // Booking ahead starts with no date; anything else most likely just happened
    return emptyDraft(isVisitType(type) ? type : 'wellness', query.has('book') ? '' : todayKey());
  });
  const [files, setFiles] = useState<File[]>([]);
  const [severity, setSeverity] = useState<number | null>(null);
  const [trackChoice, setTrackChoice] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);

  const fromUrl = people.find((p) => p.id === Number(params.personId));
  const person = people.find((p) => p.id === pickedId) ?? fromUrl ?? (people.length === 1 ? people[0] : null);
  const leave = useLeaveForm(fromUrl ? `/people/${fromUrl.id}` : '/visits');

  if (loading) return <PageSkeleton cards={2} />;
  if (error) return <ErrorMessage message={error} onRetry={reload} />;
  if (people.length === 0) {
    return (
      <div className={ui.page}>
        <PageHeader title="Log a visit" />
        <p className={ui.empty}>Add someone to your family first.</p>
        <div>
          <LinkButton to="/people/new">Add person</LinkButton>
        </div>
      </div>
    );
  }

  // Already sick in the illness list: don't add the same illness twice
  const alreadyTracked = illnesses.some((i) => i.person_id === person?.id && isSickNow(i));
  const track = trackChoice ?? !alreadyTracked;
  const type = visitTypeLabel(draft.visit_type).toLowerCase();

  const save = async (payload: ReturnType<typeof toPayload>, upcoming: boolean) => {
    if (!person) {
      notify('Pick who the visit was for', 'error');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setSaving(true);
    try {
      const { data } = await visitsApi.create({
        ...payload,
        person_id: person.id,
        ...(!upcoming &&
          draft.visit_type === 'sick' && {
            create_illness: track,
            illness_severity: track ? severity : null,
          }),
      });
      const uploads = upcoming
        ? []
        : await Promise.allSettled(files.map((file) => visitsApi.uploadAttachment(data.id, file)));
      const failed = uploads.filter((u) => u.status === 'rejected').length;
      navigate(`/visits/${data.id}`, {
        replace: true,
        state: failed > 0 ? { problem: 'The visit is saved, but not every file uploaded. Add them again here.' } : null,
      });
    } catch (err) {
      notify(errorMessage(err, 'Could not save the visit'), 'error');
      setSaving(false);
    }
  };

  return (
    <div className={ui.page}>
      <PageHeader title="Log a visit" />
      <VisitForm
        person={person}
        draft={draft}
        onChange={setDraft}
        saveLabel={`Save ${type} visit`}
        saving={saving}
        onSave={(payload, upcoming) => void save(payload, upcoming)}
        onCancel={leave}
        changedElsewhere={files.length > 0 || severity !== null}
        intro={
          <>
            <section className={form.section}>
              <h2>Who is it for?</h2>
              <PickCards
                label="Person"
                value={person?.id ?? null}
                onChange={setPickedId}
                disabled={saving}
                options={people.map((p) => ({
                  value: p.id,
                  label: p.name,
                  media: <PersonAvatar avatar={p.avatar} gender={p.gender} alt="" className={ui.avatarSm} />,
                }))}
              />
            </section>
            <section className={form.section}>
              <h2>What kind of visit?</h2>
              <PickCards
                label="Visit type"
                stacked
                value={draft.visit_type}
                onChange={(visit_type) => setDraft((d) => ({ ...d, visit_type }))}
                disabled={saving}
                options={VISIT_TYPES.map((t) => ({
                  value: t,
                  label: visitTypeLabel(t),
                  media: <VisitTypeChip type={t} />,
                }))}
              />
            </section>
          </>
        }
        illnessExtra={
          draft.visit_type === 'sick' && (
            <>
              {track && <SeverityPicker value={severity} onChange={setSeverity} disabled={saving} />}
              <Checkbox
                label="Add to the illness list, to count sick days"
                checked={track}
                onChange={setTrackChoice}
                disabled={saving}
              />
            </>
          )
        }
      >
        <section className={`${form.section} ${form.divided}`}>
          <h2>Attachments</h2>
          {files.length > 0 && (
            <ul className={styles.files}>
              {files.map((file, i) => (
                <li key={i}>
                  <span>{file.name}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${file.name}`}
                    onClick={() => setFiles((all) => all.filter((_, j) => j !== i))}
                    disabled={saving}
                  >
                    <LuX aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <FileUpload
            multiple
            disabled={saving}
            onUpload={async (file) => setFiles((all) => [...all, file])}
          />
        </section>
      </VisitForm>
      {notice}
    </div>
  );
}

export default AddVisitPage;
