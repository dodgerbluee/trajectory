import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { SegmentedControl } from '@radix-ui/themes';
import { LuPencil, LuPlus } from 'react-icons/lu';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import { useOnboarding } from '@/contexts/OnboardingContext';
import { ChangeHistory, PersonDocuments } from '@features/documents';
import IllnessList from '@features/illnesses/components/IllnessList';
import IllnessYear from '@features/illnesses/components/IllnessYear';
import GrowthPanels from '@features/medical/components/GrowthPanels';
import VaccineTable from '@features/medical/components/VaccineTable';
import VisitList from '@features/visits/components/VisitList';
import VisitNotes from '@features/visits/components/VisitNotes';
import AvatarPicker from '@shared/components/AvatarPicker';
import { LinkButton } from '@shared/components/Button';
import Card from '@shared/components/Card';
import ErrorMessage from '@shared/components/ErrorMessage';
import NotFoundMessage from '@shared/components/NotFoundMessage';
import PageHeader from '@shared/components/PageHeader';
import PageSkeleton from '@shared/components/PageSkeleton';
import Tabs from '@shared/components/Tabs';
import VisitTypeFilter from '@shared/components/VisitTypeFilter';
import YearPicker from '@shared/components/YearPicker';
import { useArrivalProblem, useNotify } from '@shared/hooks';
import { peopleApi } from '@lib/api';
import { calculateAge, formatAge } from '@lib/date-utils';
import {
  formatDay,
  formatWeight,
  growthPoints,
  illnessDays,
  illnessTitle,
  isSickNow,
  lowerFirst,
} from '@lib/health';
import type { AuditHistoryEvent, Illness, Person, Visit, VisitType } from '@shared/types/api';
import PersonAvatar from '../components/PersonAvatar';
import PersonOverview from '../components/PersonOverview';
import { formatShortLength, formatTemperature } from '@lib/units';
import ui from '@shared/styles/ui.module.css';
import styles from './PersonDetailPage.module.css';

/** "Born Feb 2, 2017 at 7 lb 8 oz, 20″. Last measured Nov 30." */
function birthLine(person: Person, visits: Visit[]): string {
  const size = [
    person.birth_weight || person.birth_weight_ounces
      ? formatWeight(Number(person.birth_weight ?? 0), Number(person.birth_weight_ounces ?? 0))
      : '',
    person.birth_height ? formatShortLength(Number(person.birth_height)) : '',
  ].filter(Boolean);
  const born = `Born ${formatDay(person.date_of_birth)}${size.length ? ` at ${size.join(', ')}` : ''}.`;
  const due = person.due_date ? ` Due ${formatDay(person.due_date)}.` : '';
  const measured = growthPoints(person, visits).filter((p) => p.visitId != null).pop();
  return born + due + (measured ? ` Last measured ${formatDay(measured.date)}.` : '');
}

function PersonDetailPage() {
  const id = Number(useParams().id);
  const [params, setParams] = useSearchParams();
  const { people, visits: allVisits, illnesses: allIllnesses, loading, error, reload } = useHealthData();
  const { canEditRecords, canEditDetails } = useFamilyPermissions();
  const onboarding = useOnboarding();
  const [notify, notice] = useNotify();
  const [hasOwnFiles, setHasOwnFiles] = useState(false);
  const [moves, setMoves] = useState<AuditHistoryEvent[]>([]);
  useArrivalProblem(notify);

  const visits = useMemo(() => allVisits.filter((v) => v.person_id === id), [allVisits, id]);
  const illnesses = useMemo(() => allIllnesses.filter((i) => i.person_id === id), [allIllnesses, id]);

  const tab = params.get('tab') ?? 'overview';

  const step = onboarding?.isActive ? onboarding.step : null;
  const advance = onboarding?.advance;
  useEffect(() => {
    let active = true;
    peopleApi
      .getAttachments(id)
      .then((res) => active && setHasOwnFiles(res.data.length > 0))
      .catch(() => active && setHasOwnFiles(false));
    peopleApi
      .getHistory(id)
      .then((res) => active && setMoves(res.data))
      .catch(() => active && setMoves([]));
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) return <PageSkeleton cards={4} />;
  if (error) return <ErrorMessage message={error} onRetry={reload} />;
  const person = people.find((p) => p.id === id);
  if (!person) return <NotFoundMessage>We couldn’t find this person.</NotFoundMessage>;

  const onTab = (next: string) => {
    if (step === 'feature_visits' && next === 'illnesses') advance?.();
    if (step === 'feature_illness' && next === 'metrics') advance?.();
  };
  const openTab = (next: string) => {
    onTab(next);
    setParams(next === 'overview' ? {} : { tab: next }, { replace: true });
    window.scrollTo(0, 0);
  };

  const age = calculateAge(person.date_of_birth);
  const sick = illnesses.find(isSickNow);
  const photo = (
    <PersonAvatar avatar={person.avatar} gender={person.gender} alt="" className={styles.photo} />
  );

  const tabs: { id: string; label: string; empty?: boolean; content: ReactNode }[] = [
    {
      id: 'overview',
      label: 'Overview',
      content: (
        <div className={ui.page}>
          <PersonOverview person={person} visits={visits} illnesses={illnesses} onOpenTab={openTab} />
          {moves.length > 0 && (
            <Card title="Moved between families">
              <ChangeHistory events={moves} noun="Person" />
            </Card>
          )}
        </div>
      ),
    },
    {
      id: 'visits',
      label: 'Visits',
      empty: visits.length === 0,
      content: <VisitsTab person={person} visits={visits} />,
    },
    {
      id: 'illnesses',
      label: 'Illness',
      empty: illnesses.length === 0,
      content: <IllnessTab person={person} illnesses={illnesses} />,
    },
    {
      id: 'metrics',
      label: 'Growth',
      empty: growthPoints(person, visits).length === 0,
      content: (
        <GrowthPanels
          person={person}
          visits={allVisits}
          siblings={
            age.years < 20
              ? people.filter((p) => p.id !== id && calculateAge(p.date_of_birth).years < 20)
              : []
          }
        />
      ),
    },
    {
      id: 'vaccines',
      label: 'Vaccines',
      empty: !visits.some((v) => v.vaccines_administered?.length) && !hasOwnFiles,
      content: (
        <div className={ui.page}>
          <VaccineTable visits={visits} />
          <PersonDocuments person={person} visits={visits} vaccineRecordsOnly />
        </div>
      ),
    },
    {
      id: 'documents',
      label: 'Documents',
      empty: !visits.some((v) => v.has_attachments) && !hasOwnFiles,
      content: <PersonDocuments person={person} visits={visits} />,
    },
  ];

  return (
    <div className={ui.page}>
      <PageHeader
        title={`${person.name}, ${age.years >= 2 ? age.years : formatAge(age.years, age.months)}`}
        note={
          sick && (
            <span className={`${ui.badge} ${ui.badgeSick}`}>
              Day {illnessDays(sick)} of {lowerFirst(illnessTitle(sick.illness_types))}
              {sick.temperature ? `, ${formatTemperature(sick.temperature)}` : ''}
            </span>
          )
        }
        subtitle={
          <>
            {birthLine(person, visits)}
            {person.notes && <div>{person.notes}</div>}
          </>
        }
        media={
          canEditDetails(person) ? (
            <AvatarPicker
              label={person.avatar ? 'Change photo' : 'Add a photo'}
              onCropped={async (file) => {
                await peopleApi.uploadAvatar(person.id, file);
                notify('Photo updated');
                await reload();
              }}
            >
              {photo}
            </AvatarPicker>
          ) : (
            photo
          )
        }
        actions={
          canEditRecords(person) && (
            <>
              {canEditDetails(person) && (
                <LinkButton to={`/people/${person.id}/edit`} variant="secondary">
                  <LuPencil aria-hidden="true" />
                  Edit
                </LinkButton>
              )}
              <LinkButton to={`/people/${person.id}/visits/new`}>
                <LuPlus aria-hidden="true" />
                Log a visit
              </LinkButton>
            </>
          )
        }
      />
      <Tabs
        tabs={tabs}
        activeTab={tabs.some((t) => t.id === tab) ? tab : 'overview'}
        onTabChange={onTab}
        getTabButtonProps={(tabId) => ({ 'data-onboarding-tab': tabId })}
      />
      {notice}
    </div>
  );
}

function VisitsTab({ person, visits }: { person: Person; visits: Visit[] }) {
  const [type, setType] = useState<VisitType | null>(null);
  const [view, setView] = useState('list');
  const shown = type ? visits.filter((v) => v.visit_type === type) : visits;
  return (
    <div className={ui.page}>
      {visits.length > 0 && (
        <div className={styles.filter}>
          <SegmentedControl.Root value={view} onValueChange={setView} aria-label="View">
            <SegmentedControl.Item value="list">List</SegmentedControl.Item>
            <SegmentedControl.Item value="notes">Notes</SegmentedControl.Item>
          </SegmentedControl.Root>
          <VisitTypeFilter value={type} onChange={setType} visits={visits} />
        </div>
      )}
      <Card>
        {view === 'notes' && visits.length > 0 ? (
          <VisitNotes visits={shown} people={[person]} showPerson={false} />
        ) : (
          <VisitList
            visits={shown}
            people={[person]}
            showPerson={false}
            empty={type ? 'No visits of this type.' : 'No visits yet.'}
          />
        )}
      </Card>
    </div>
  );
}

function IllnessTab({ person, illnesses }: { person: Person; illnesses: Illness[] }) {
  const canEdit = useFamilyPermissions().canEditRecords(person);
  const [year, setYear] = useState(() => new Date().getFullYear());
  const oldest = illnesses[illnesses.length - 1]?.start_date;
  return (
    <div className={ui.page}>
      {illnesses.length > 0 && (
        <>
          <div className={styles.filter}>
            <YearPicker year={year} first={Number(oldest.slice(0, 4))} onChange={setYear} />
          </div>
          <IllnessYear year={year} illnesses={illnesses} people={[person]} bySeverity />
        </>
      )}
      <Card
        title="Every illness"
        action={
          canEdit && (
            <LinkButton
              to="/illnesses/new"
              state={{ personId: person.id }}
              variant="secondary"
            >
              <LuPlus aria-hidden="true" />
              Log an illness
            </LinkButton>
          )
        }
      >
        <IllnessList illnesses={illnesses} people={[person]} showPerson={false} empty="No illnesses yet." />
      </Card>
    </div>
  );
}

export default PersonDetailPage;
