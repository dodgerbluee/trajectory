import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LuChevronLeft, LuChevronRight, LuPlus } from 'react-icons/lu';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import Button, { LinkButton } from '@shared/components/Button';
import Card from '@shared/components/Card';
import ErrorMessage from '@shared/components/ErrorMessage';
import PageHeader from '@shared/components/PageHeader';
import PageSkeleton from '@shared/components/PageSkeleton';
import PersonTabs from '@shared/components/PersonTabs';
import { plural, sickDays } from '@lib/health';
import IllnessList from '../components/IllnessList';
import IllnessYear from '../components/IllnessYear';
import ui from '@shared/styles/ui.module.css';
import styles from './IllnessesPage.module.css';

function IllnessesPage() {
  const { people, illnesses, loading, error, reload } = useHealthData();
  const { canEdit } = useFamilyPermissions();
  const [params, setParams] = useSearchParams();

  const thisYear = new Date().getFullYear();
  const personId = Number(params.get('person')) || null;
  const year = Number(params.get('year')) || thisYear;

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
  const most = Math.max(1, ...perPerson.map((p) => p.days));

  return (
    <div className={ui.page}>
      <PageHeader
        title={title}
        actions={
          <>
            {firstYear < thisYear && (
              <div className={styles.years} role="group" aria-label="Year">
                <Button
                  variant="secondary"
                  aria-label={`Show ${year - 1}`}
                  disabled={year <= firstYear}
                  onClick={() => setFilter('year', String(year - 1))}
                >
                  <LuChevronLeft aria-hidden="true" />
                </Button>
                <span className={ui.strong}>{year}</span>
                <Button
                  variant="secondary"
                  aria-label={`Show ${year + 1}`}
                  disabled={year >= thisYear}
                  onClick={() => setFilter('year', year + 1 === thisYear ? null : String(year + 1))}
                >
                  <LuChevronRight aria-hidden="true" />
                </Button>
              </div>
            )}
            {canEdit && people.length > 0 && (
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
        <IllnessYear year={year} illnesses={shown} people={people} showLegend={!personId} />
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
      <Card title={year === thisYear ? 'Every illness this year' : `Every illness in ${year}`}>
        <IllnessList illnesses={shown} people={people} showPerson={!personId} empty="Nothing logged." />
      </Card>
    </div>
  );
}

export default IllnessesPage;
