import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SegmentedControl } from '@radix-ui/themes';
import { LuCalendarDays, LuPlus } from 'react-icons/lu';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import Button, { LinkButton } from '@shared/components/Button';
import Card from '@shared/components/Card';
import ErrorMessage from '@shared/components/ErrorMessage';
import PageHeader from '@shared/components/PageHeader';
import PageSkeleton from '@shared/components/PageSkeleton';
import PersonTabs from '@shared/components/PersonTabs';
import VisitTypeFilter, { VISIT_TYPES } from '@shared/components/VisitTypeFilter';
import { useIsMobile } from '@shared/hooks';
import { downloadIcs } from '@lib/calendar-export';
import { isUpcoming, plural, visitTitle } from '@lib/health';
import type { VisitType } from '@shared/types/api';
import VisitList from '../components/VisitList';
import VisitNotes from '../components/VisitNotes';
import ui from '@shared/styles/ui.module.css';

function VisitsPage() {
  const { people, visits, loading, error, reload } = useHealthData();
  const { canEdit, canEditRecords } = useFamilyPermissions();
  const isMobile = useIsMobile();
  const [params, setParams] = useSearchParams();

  const personId = Number(params.get('person')) || null;
  const type = VISIT_TYPES.find((t) => t === params.get('type')) ?? null;
  const selected = people.find((p) => p.id === personId);
  const canLog = selected ? canEditRecords(selected) : canEdit;
  const view = params.get('view') === 'notes' ? 'notes' : 'list';

  const setFilter = (name: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true });
  };

  const ofType = useMemo(
    () => visits.filter((v) => !type || v.visit_type === type),
    [visits, type]
  );
  const shown = useMemo(
    () => ofType.filter((v) => !personId || v.person_id === personId),
    [ofType, personId]
  );
  const upcoming = shown.filter(isUpcoming);

  if (loading) return <PageSkeleton cards={1} />;
  if (error) return <ErrorMessage message={error} onRetry={reload} />;

  const exportUpcoming = () => {
    const names = new Map(people.map((p) => [p.id, p.name]));
    const events = upcoming.map((v) => ({
      uid: `visit-${v.id}@trajectory`,
      title: `${names.get(v.person_id) ?? 'Visit'}, ${visitTitle(v)}`,
      date: v.visit_date,
      time: v.visit_time,
      location: v.location,
    }));
    downloadIcs(events, 'upcoming-visits.ics');
  };

  return (
    <div className={ui.page}>
      <PageHeader
        title="Visits"
        note={<span className={ui.muted}>{plural(shown.length, 'visit')}</span>}
        actions={
          <>
            {upcoming.length > 0 && (
              <Button variant="secondary" onClick={exportUpcoming}>
                <LuCalendarDays aria-hidden="true" />
                Export to calendar
              </Button>
            )}
            {/* Phones have the + in the tab bar */}
            {canLog && !isMobile && (
              <LinkButton to={personId ? `/people/${personId}/visits/new` : '/visits/new'}>
                <LuPlus aria-hidden="true" />
                Log a visit
              </LinkButton>
            )}
          </>
        }
      />
      <PersonTabs
        people={people}
        value={personId}
        onChange={(id) => setFilter('person', id ? String(id) : null)}
        detail={(id) => ofType.filter((v) => !id || v.person_id === id).length}
      >
        <SegmentedControl.Root
          value={view}
          onValueChange={(v) => setFilter('view', v === 'notes' ? v : null)}
          aria-label="View"
        >
          <SegmentedControl.Item value="list">List</SegmentedControl.Item>
          <SegmentedControl.Item value="notes">Notes</SegmentedControl.Item>
        </SegmentedControl.Root>
        <VisitTypeFilter
          value={type}
          onChange={(t: VisitType | null) => setFilter('type', t)}
          visits={personId ? visits.filter((v) => v.person_id === personId) : visits}
        />
      </PersonTabs>
      <Card>
        {view === 'notes' ? (
          <VisitNotes visits={shown} people={people} />
        ) : (
          <VisitList
            key={`${personId}-${type}`}
            visits={shown}
            people={people}
            empty={visits.length ? 'No visits match these filters.' : 'No visits yet. Log the first one to start the history.'}
          />
        )}
      </Card>
    </div>
  );
}

export default VisitsPage;
