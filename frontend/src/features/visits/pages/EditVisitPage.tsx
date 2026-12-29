import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useHealthData } from '@/contexts/HealthDataContext';
import { PersonAvatar } from '@features/people/components';
import ErrorMessage from '@shared/components/ErrorMessage';
import PageHeader from '@shared/components/PageHeader';
import PageSkeleton from '@shared/components/PageSkeleton';
import { useLeaveForm, useNotify } from '@shared/hooks';
import { ApiClientError, visitsApi } from '@lib/api-client';
import { lowerFirst, visitTitle } from '@lib/health';
import type { Person, Visit } from '@shared/types/api';
import { useVisitDetail } from '../hooks';
import { draftFromVisit, type toPayload } from '../visit-form/model';
import VisitForm from '../visit-form/VisitForm';
import ui from '@shared/styles/ui.module.css';

function EditVisitPage() {
  const { visit, person, loading, error, reload } = useVisitDetail(Number(useParams().id));
  // The form suggests places and doctors from other visits
  const { loading: loadingAll } = useHealthData();

  if (loading || loadingAll) return <PageSkeleton cards={2} />;
  if (error || !visit || !person) {
    return <ErrorMessage message={error ?? 'We couldn’t find this visit'} onRetry={reload} />;
  }
  return <EditVisit key={visit.id} visit={visit} person={person} />;
}

function EditVisit({ visit, person }: { visit: Visit; person: Person }) {
  const navigate = useNavigate();
  const leave = useLeaveForm(`/visits/${visit.id}`);
  const [notify, notice] = useNotify();
  const [draft, setDraft] = useState(() => draftFromVisit(visit));
  const [saving, setSaving] = useState(false);

  const save = async (payload: ReturnType<typeof toPayload>) => {
    setSaving(true);
    try {
      const { illnesses, ...rest } = payload;
      await visitsApi.update(visit.id, {
        ...rest,
        // Leaving an already empty list out keeps it out of the change history
        ...(illnesses && (illnesses.length > 0 || visit.illnesses?.length) ? { illnesses } : {}),
      });
      navigate(`/visits/${visit.id}`, { replace: true });
    } catch (err) {
      notify(err instanceof ApiClientError ? err.message : 'Could not save the visit', 'error');
      setSaving(false);
    }
  };

  return (
    <div className={ui.page}>
      <PageHeader
        title={`Edit ${lowerFirst(visitTitle(visit))}`}
        subtitle={person.name}
        media={<PersonAvatar avatar={person.avatar} gender={person.gender} alt="" className={ui.avatarLg} />}
      />
      <VisitForm
        person={person}
        draft={draft}
        onChange={setDraft}
        saveLabel="Save changes"
        saving={saving}
        onSave={(payload) => void save(payload)}
        onCancel={leave}
      />
      {notice}
    </div>
  );
}

export default EditVisitPage;
