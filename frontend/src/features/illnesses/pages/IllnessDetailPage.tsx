import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DropdownMenu, IconButton } from '@radix-ui/themes';
import { LuCheck, LuEllipsis, LuPencil } from 'react-icons/lu';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import { PersonAvatar } from '@features/people/components';
import Button, { LinkButton } from '@shared/components/Button';
import ConfirmDialog from '@shared/components/ConfirmDialog';
import { DetailSection, Facts } from '@shared/components/DetailSection';
import ErrorMessage from '@shared/components/ErrorMessage';
import NotFoundMessage from '@shared/components/NotFoundMessage';
import PageHeader from '@shared/components/PageHeader';
import PageSkeleton from '@shared/components/PageSkeleton';
import VisitTypeChip from '@shared/components/VisitTypeChip';
import { useNotify } from '@shared/hooks';
import { errorMessage, illnessesApi } from '@lib/api';
import {
  formatDay,
  illnessDays,
  illnessSpan,
  illnessTitle,
  isSickNow,
  plural,
  todayKey,
  visitPlace,
  visitTitle,
} from '@lib/health';
import { severityLabel } from '../severity';
import { formatTemperature } from '@lib/units';
import ui from '@shared/styles/ui.module.css';
import detail from '@shared/styles/detail.module.css';

function IllnessDetailPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { canEditRecords } = useFamilyPermissions();
  const { people, visits, illnesses, loading, error, reload } = useHealthData();
  const [notify, notice] = useNotify();
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);

  if (loading) return <PageSkeleton cards={2} />;
  const illness = illnesses.find((i) => i.id === id);
  const person = people.find((p) => p.id === illness?.person_id);
  if (error) return <ErrorMessage message={error} onRetry={reload} />;
  if (!illness || !person) return <NotFoundMessage>We couldn’t find this illness.</NotFoundMessage>;
  const canEdit = canEditRecords(person);

  const title = illnessTitle(illness.illness_types);
  const now = isSickNow(illness);
  const visit = visits.find((v) => v.id === illness.visit_id);

  const markRecovered = async () => {
    setBusy(true);
    try {
      await illnessesApi.update(illness.id, { end_date: todayKey() });
      await reload();
      notify(`${person.name} is better`);
    } catch (err) {
      notify(errorMessage(err, 'Could not save it'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await illnessesApi.delete(illness.id);
      navigate(`/people/${person.id}?tab=illnesses`, { replace: true });
    } catch (err) {
      notify(errorMessage(err, 'Could not delete the illness'), 'error');
      setBusy(false);
      setDeleting(false);
    }
  };

  return (
    <div className={ui.page}>
      <PageHeader
        back={{ to: '/illnesses', label: 'Illness' }}
        media={
          <PersonAvatar avatar={person.avatar} gender={person.gender} alt="" className={ui.avatarLg} />
        }
        title={title}
        note={now && <span className={`${ui.badge} ${ui.badgeSick}`}>Sick now</span>}
        subtitle={
          <span className={detail.meta}>
            <span className={detail.metaItem}>
              <Link to={`/people/${person.id}`}>{person.name}</Link>
            </span>
            <span>{now ? `Since ${formatDay(illness.start_date)}` : illnessSpan(illness)}</span>
          </span>
        }
        actions={
          canEdit && (
            <>
              <LinkButton to={`/illnesses/${illness.id}/edit`} variant="secondary">
                <LuPencil aria-hidden="true" />
                Edit
              </LinkButton>
              {now && (
                <Button onClick={() => void markRecovered()} disabled={busy}>
                  <LuCheck aria-hidden="true" />
                  Mark as recovered
                </Button>
              )}
              <DropdownMenu.Root>
                <DropdownMenu.Trigger>
                  <IconButton variant="soft" color="gray" highContrast aria-label="More">
                    <LuEllipsis aria-hidden="true" />
                  </IconButton>
                </DropdownMenu.Trigger>
                <DropdownMenu.Content variant="soft" align="end">
                  <DropdownMenu.Item color="red" onSelect={() => setDeleting(true)}>
                    Delete illness
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Root>
            </>
          )
        }
      />

      <div className={detail.columns}>
        <div className={detail.column}>
          <DetailSection title={now ? 'Right now' : 'How it went'}>
            <dl className={detail.stats}>
              <div>
                <dt>{now ? 'Day' : 'Lasted'}</dt>
                <dd>{now ? illnessDays(illness) : plural(illnessDays(illness), 'day')}</dd>
              </div>
              {illness.temperature != null && (
                <div>
                  <dt>Temperature</dt>
                  <dd>{formatTemperature(illness.temperature)}</dd>
                </div>
              )}
              {illness.severity != null && (
                <div>
                  <dt>Severity</dt>
                  <dd>
                    {illness.severity} of 10{' '}
                    <span className={detail.note}>{severityLabel(illness.severity)}</span>
                  </dd>
                </div>
              )}
            </dl>
            <Facts
              facts={[
                ['Symptoms', illness.symptoms],
                ['Started', formatDay(illness.start_date)],
                ['Ended', illness.end_date && formatDay(illness.end_date)],
              ]}
            />
          </DetailSection>
          {illness.notes?.trim() && (
            <DetailSection title="Notes">
              <p className={detail.notes}>{illness.notes}</p>
            </DetailSection>
          )}
        </div>

        <div className={detail.column}>
          <DetailSection title="Doctor visit">
            {visit ? (
              <Link to={`/visits/${visit.id}`} className={ui.row}>
                <VisitTypeChip type={visit.visit_type} size={36} />
                <span className={ui.rowText}>
                  <span className={ui.rowTitle}>{visitTitle(visit)}</span>
                  <span className={ui.rowSub}>{visitPlace(visit)}</span>
                </span>
                <span className={ui.rowEnd}>{formatDay(visit.visit_date)}</span>
              </Link>
            ) : (
              <p className={ui.empty}>No visit for this one.</p>
            )}
          </DetailSection>
        </div>
      </div>

      {deleting && (
        <ConfirmDialog
          title="Delete this illness?"
          confirmLabel="Delete illness"
          busyLabel="Deleting…"
          danger
          busy={busy}
          onCancel={() => setDeleting(false)}
          onConfirm={() => void remove()}
        >
          {person.name}’s {illnessSpan(illness)} record is deleted. This can’t be undone.
        </ConfirmDialog>
      )}
      {notice}
    </div>
  );
}

export default IllnessDetailPage;
