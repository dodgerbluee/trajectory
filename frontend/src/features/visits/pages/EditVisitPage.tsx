import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import { EditorState } from '@shared/components/EditorNotice';
import { useLeaveForm } from '@shared/hooks';
import { visitsApi } from '@lib/api';
import { lowerFirst, visitTitle } from '@lib/health';
import type { Person, Visit } from '@shared/types/api';
import { useVisitDetail } from '../hooks/useVisitDetail';
import { draftFromVisit, type toPayload } from '../visit-form/model';
import VisitForm from '../visit-form/VisitForm';

function EditVisitPage() {
  const id = Number(useParams().id);
  const { visit, person, loading, error, reload } = useVisitDetail(id);
  const leave = useLeaveForm(`/visits/${id}`);
  // The form suggests places and doctors from other visits
  const { loading: loadingAll } = useHealthData();
  const { canEditRecords } = useFamilyPermissions();

  if (loading || loadingAll || !visit || !person || !canEditRecords(person)) {
    return (
      <EditorState
        title="Edit visit"
        onClose={leave}
        loading={loading || loadingAll}
        error={error}
        onRetry={() => void reload()}
        missing={visit && person ? undefined : 'We couldn’t find this visit.'}
      />
    );
  }
  return <EditVisit key={visit.id} visit={visit} person={person} leave={leave} />;
}

function EditVisit({ visit, person, leave }: { visit: Visit; person: Person; leave: () => void }) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState(() => draftFromVisit(visit));

  const save = async (payload: ReturnType<typeof toPayload>) => {
    const { illnesses, ...rest } = payload;
    await visitsApi.update(visit.id, {
      ...rest,
      updated_at: visit.updated_at,
      // Leaving an already empty list out keeps it out of the change history
      ...(illnesses && (illnesses.length > 0 || visit.illnesses?.length) ? { illnesses } : {}),
    });
    navigate(`/visits/${visit.id}`, { replace: true });
  };

  return (
    <VisitForm
      title={`Edit ${lowerFirst(visitTitle(visit))}`}
      description={person.name}
      person={person}
      draft={draft}
      onChange={setDraft}
      saveLabel="Save changes"
      onSave={save}
      onCancel={leave}
    />
  );
}

export default EditVisitPage;
