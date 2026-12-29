import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useHealthData } from '@/contexts/HealthDataContext';
import Card from '@shared/components/Card';
import ErrorMessage from '@shared/components/ErrorMessage';
import PageHeader from '@shared/components/PageHeader';
import PageSkeleton from '@shared/components/PageSkeleton';
import PersonTabs from '@shared/components/PersonTabs';
import { calculateAge } from '@lib/date-utils';
import { formatHeight, formatWeight, growthPoints, latest } from '@lib/health';
import type { Person } from '@shared/types/api';
import GrowthPanels from '../components/GrowthPanels';
import ui from '@shared/styles/ui.module.css';

const isGrowing = (person: Person) => calculateAge(person.date_of_birth).years < 20;

function TrendsPage() {
  const { people, visits, loading, error, reload } = useHealthData();
  const [params, setParams] = useSearchParams();

  const newest = useMemo(
    () => new Map(people.map((p) => [p.id, growthPoints(p, visits)])),
    [people, visits]
  );

  if (loading) return <PageSkeleton cards={4} />;
  if (error) return <ErrorMessage message={error} onRetry={reload} />;

  const wanted = Number(params.get('person'));
  const person =
    people.find((p) => p.id === wanted) ??
    people.find((p) => (newest.get(p.id)?.length ?? 0) > 1) ??
    people[0];

  if (!person) {
    return (
      <div className={ui.page}>
        <PageHeader title="Trends" />
        <Card>
          <p className={ui.empty}>Add someone to your family to start tracking growth.</p>
        </Card>
      </div>
    );
  }

  const points = newest.get(person.id) ?? [];
  const height = latest(points, 'height')?.height;
  const weight = latest(points, 'weight')?.weight;
  const size = [height && formatHeight(height), weight && formatWeight(weight)].filter(Boolean);
  const siblings = isGrowing(person)
    ? people.filter((p) => p.id !== person.id && isGrowing(p))
    : [];

  return (
    <div className={ui.page}>
      <PageHeader
        title={size.length ? `${person.name} is ${size.join(' and ')}` : `${person.name}’s growth`}
        subtitle={
          points.length > 1
            ? siblings.length
              ? 'Gray lines are siblings at the same age. The shaded band is the middle half of kids.'
              : 'The shaded band is the middle half of kids.'
            : undefined
        }
      />
      <PersonTabs
        people={people}
        value={person.id}
        showEveryone={false}
        onChange={(id) => setParams(id ? { person: String(id) } : {}, { replace: true })}
        detail={(id) => {
          const h = id ? latest(newest.get(id) ?? [], 'height')?.height : null;
          return h ? formatHeight(h) : '';
        }}
      />
      <GrowthPanels key={person.id} person={person} visits={visits} siblings={siblings} />
    </div>
  );
}

export default TrendsPage;
