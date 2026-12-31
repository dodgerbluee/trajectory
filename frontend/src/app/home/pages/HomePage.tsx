import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LuPlus } from 'react-icons/lu';
import { useAuth } from '@/contexts/AuthContext';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import { useOnboarding } from '@/contexts/OnboardingContext';
import { SelfRecordPromptModal } from '@features/people/components';
import { LinkButton } from '@shared/components/Button';
import Card from '@shared/components/Card';
import ErrorMessage from '@shared/components/ErrorMessage';
import PageHeader from '@shared/components/PageHeader';
import PageSkeleton from '@shared/components/PageSkeleton';
import FamilyGrowthChart from '@shared/components/charts/FamilyGrowthChart';
import { useIsMobile, useNotify } from '@shared/hooks';
import { calculateAge } from '@lib/date-utils';
import { familyHeadline, growthPoints, isSickNow, isUpcoming, needsResults } from '@lib/health';
import { formatTemperature } from '@lib/units';
import {
  ComingUpCard,
  FamilyCard,
  PeopleRow,
  RecentCard,
  SickDaysCard,
  SickNowCard,
} from '../components/HomeCards';
import Shortcuts from '../components/Shortcuts';
import ui from '@shared/styles/ui.module.css';
import styles from './HomePage.module.css';

function HomePage() {
  const isMobile = useIsMobile();
  const { canEdit, canEditRecords, refreshPermissions } = useFamilyPermissions();
  const { people, visits, illnesses, sickIds, loading, error, reload } = useHealthData();
  const onboarding = useOnboarding();
  const { user, checkAuth } = useAuth();
  const [answered, setAnswered] = useState(false);
  const [notify, notice] = useNotify();

  const message = (useLocation().state as { message?: string } | null)?.message;
  useEffect(() => {
    if (message) notify(message);
  }, [message, notify]);

  const growthLines = useMemo(
    () =>
      people
        .filter((p) => calculateAge(p.date_of_birth).years < 20)
        .map((person) => ({ person, points: growthPoints(person, visits) }))
        .filter((l) => l.points.filter((p) => p.height != null).length > 1),
    [people, visits]
  );

  const askToAddSelf =
    user?.hasSelfRecord === false &&
    user.selfRecordPromptDismissed === false &&
    !answered &&
    !onboarding?.isActive;

  if (loading) return <PageSkeleton cards={5} />;
  if (error) return <ErrorMessage message={error} onRetry={reload} />;

  const sickNow = illnesses.filter((i) => isSickNow(i) && people.some((p) => p.id === i.person_id));
  const canEditOne = (personId: number) => people.some((p) => p.id === personId && canEditRecords(p));
  const only = sickNow.length === 1 ? sickNow[0] : null;
  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const temperature = only?.temperature ? ` ${formatTemperature(only.temperature)} at last check.` : '';

  return (
    <div className={ui.page}>
      <PageHeader
        tabTitle="Home"
        title={familyHeadline(people, illnesses)}
        subtitle={`${today}.${temperature}`}
        actions={
          people.length === 0 ? (
            canEdit && (
              <LinkButton to="/people/new">
                <LuPlus aria-hidden="true" />
                Add someone
              </LinkButton>
            )
          ) : only ? (
            <>
              {only.visit_id && (
                <LinkButton variant="secondary" to={`/visits/${only.visit_id}`}>
                  See visit
                </LinkButton>
              )}
              {canEditOne(only.person_id) ? (
                <LinkButton to={`/illnesses/${only.id}/edit`}>Update illness</LinkButton>
              ) : (
                <LinkButton variant="secondary" to={`/illnesses/${only.id}`}>
                  See illness
                </LinkButton>
              )}
            </>
          ) : null
        }
      />

      {people.length === 0 ? (
        <Card>
          <p className={ui.empty}>
            Add the people you keep track of, and their visits, illnesses and growth will show up
            here.
          </p>
        </Card>
      ) : (
        <>
          {isMobile && <PeopleRow people={people} sickIds={sickIds} />}
          {isMobile && canEdit && <Shortcuts people={people.filter(canEditRecords)} />}
          {sickNow.length > 1 && <SickNowCard people={people} illnesses={sickNow} />}
          <div className={styles.grid}>
            <ComingUpCard
              people={people}
              visits={visits.filter(isUpcoming).reverse()}
              due={visits.filter(needsResults)}
              canEdit={canEditOne}
            />
            <RecentCard people={people} visits={visits} />
            <Card
              className={styles.growth}
              title="Growth"
              action={
                <Link to="/trends" className={ui.link}>
                  Trends
                </Link>
              }
            >
              {growthLines.length ? (
                <FamilyGrowthChart lines={growthLines} />
              ) : (
                <p className={ui.empty}>Heights from two or more visits will chart here.</p>
              )}
            </Card>
            {!isMobile && <FamilyCard className={styles.family} people={people} visits={visits} />}
            <SickDaysCard people={people} illnesses={illnesses} />
          </div>
        </>
      )}

      {askToAddSelf && (
        <SelfRecordPromptModal
          onResolved={({ added, photoProblem }) => {
            setAnswered(true);
            if (photoProblem) notify(`You were added, but the photo failed: ${photoProblem}`, 'error');
            void checkAuth();
            if (added) void Promise.all([reload(), refreshPermissions()]);
          }}
        />
      )}
      {notice}
    </div>
  );
}

export default HomePage;
