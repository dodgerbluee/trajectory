import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SegmentedControl } from '@radix-ui/themes';
import { LuPlus } from 'react-icons/lu';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import { LinkButton } from '@shared/components/Button';
import Card from '@shared/components/Card';
import ErrorMessage from '@shared/components/ErrorMessage';
import PageHeader from '@shared/components/PageHeader';
import PageSkeleton from '@shared/components/PageSkeleton';
import PersonTabs from '@shared/components/PersonTabs';
import YearPicker from '@shared/components/YearPicker';
import { ILLNESS_LABELS, plural, sickDays } from '@lib/health';
import type { IllnessType } from '@shared/types/api';
import IllnessFilter from '../components/IllnessFilter';
import IllnessList from '../components/IllnessList';
import { matchesFilter, type IllnessFilterValue } from '../filter';
import IllnessYear from '../components/IllnessYear';
import ui from '@shared/styles/ui.module.css';
import styles from './IllnessesPage.module.css';

function IllnessesPage() {
  const { people, illnesses, loading, error, reload } = useHealthData();
  const { canEdit, canEditRecords } = useFamilyPermissions();
  const [params, setParams] = useSearchParams();

  const thisYear = new Date().getFullYear();
  const personId = Number(params.get('person')) || null;
  const year = Number(params.get('year')) || thisYear;

  const allYears = params.get('show') === 'all';
  const [status, type] = [params.get('status'), params.get('type')];
  const filter: IllnessFilterValue = {
    status: status === 'now' || status === 'over' ? status : null,
    type: type && type in ILLNESS_LABELS ? (type as IllnessType) : null,
  };

  const setFilter = (name: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true });
  };

  const [from, to] = [`${year}-01-01`, `${year}-12-31`];
  const { shown, dayCount, perPerson, firstYear } = useMemo(() => {
    const inYear = illnesses.filter(
      (i) => i.start_date.split('T')[0] <= to && (i.end_date ?? '9999').split('T')[0] >= from
    );
    const shown = inYear.filter((i) => !personId || i.person_id === personId);
    const perPerson = people
      .map((person) => ({
        person,
        days: sickDays(inYear.filter((i) => i.person_id === person.id), from, to).size,
      }))
      .filter((p) => p.days > 0)
      .sort((a, b) => b.days - a.days);
    const oldest = illnesses[illnesses.length - 1]?.start_date;
    return {
      shown,
      dayCount: sickDays(shown, from, to).size,
      perPerson,
      firstYear: oldest ? Number(oldest.slice(0, 4)) : thisYear,
    };
  }, [illnesses, people, personId, from, to, thisYear]);

  if (loading) return <PageSkeleton cards={2} />;
  if (error) return <ErrorMessage message={error} onRetry={reload} />;

  const person = people.find((p) => p.id === personId);
  const title = dayCount
    ? `${person?.name ?? 'Someone'} was sick on ${plural(dayCount, 'day')} in ${year}`
    : `${person ? `${person.name} wasn’t` : 'No one was'} sick in ${year}`;
  const listed = allYears
    ? illnesses.filter((i) => !personId || i.person_id === personId)
    : shown;
  const matching = listed.filter((i) => matchesFilter(i, filter));
  const most = Math.max(1, ...perPerson.map((p) => p.days));

  return (
    <div className={ui.page}>
      <PageHeader
        tabTitle="Illness"
        title={title}
        actions={
          <>
            <YearPicker
              year={year}
              first={firstYear}
              onChange={(y) => setFilter('year', y === thisYear ? null : String(y))}
            />
            {(person ? canEditRecords(person) : canEdit && people.length > 0) && (
              <LinkButton to="/illnesses/new" state={personId ? { personId } : undefined}>
                <LuPlus aria-hidden="true" />
                Log an illness
              </LinkButton>
            )}
          </>
        }
      />
      <PersonTabs
        people={people}
        value={personId}
        onChange={(id) => setFilter('person', id ? String(id) : null)}
      />
      <div className={personId || perPerson.length === 0 ? undefined : styles.top}>
        <IllnessYear year={year} illnesses={shown} people={people} bySeverity={personId != null || people.length === 1} />
        {!personId && perPerson.length > 0 && (
          <Card title="Days sick, by person">
            <ul className={styles.bars}>
              {perPerson.map(({ person: p, days }) => (
                <li key={p.id}>
                  <span className={styles.barName}>{p.name}</span>
                  <span className={styles.barTrack} aria-hidden="true">
                    <span style={{ width: `${(days / most) * 100}%` }} />
                  </span>
                  <span className={styles.barValue}>{days}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
      <Card
        title="Illnesses"
        action={
          <div className={styles.filters}>
            {firstYear < thisYear && (
              <SegmentedControl.Root
                value={allYears ? 'all' : 'year'}
                onValueChange={(v) => setFilter('show', v === 'all' ? v : null)}
                aria-label="Years"
              >
                <SegmentedControl.Item value="year">{year}</SegmentedControl.Item>
                <SegmentedControl.Item value="all">All years</SegmentedControl.Item>
              </SegmentedControl.Root>
            )}
            <IllnessFilter value={filter} onChange={setFilter} illnesses={listed} />
          </div>
        }
      >
        <IllnessList
          illnesses={matching}
          people={people}
          showPerson={!personId}
          empty={listed.length ? 'No illnesses match these filters.' : 'Nothing logged.'}
        />
      </Card>
    </div>
  );
}

export default IllnessesPage;
