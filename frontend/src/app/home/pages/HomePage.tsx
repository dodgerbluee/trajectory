import { useMemo, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { LuPlus } from 'react-icons/lu';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import { useOnboarding } from '@/contexts/OnboardingContext';
import { SelfRecordPromptModal } from '@features/people/components';
import { useSelfRecordPrompt } from '@features/people/hooks';
import { LinkButton } from '@shared/components/Button';
import Card from '@shared/components/Card';
import ErrorMessage from '@shared/components/ErrorMessage';
import Notification from '@shared/components/Notification';
import PageHeader from '@shared/components/PageHeader';
import PageSkeleton from '@shared/components/PageSkeleton';
import FamilyGrowthChart from '@shared/components/charts/FamilyGrowthChart';
import { useIsMobile } from '@shared/hooks';
import { calculateAge } from '@lib/date-utils';
import { familyHeadline, growthPoints, isSickNow, isUpcoming, needsResults } from '@lib/health';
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

/** Where links that used to open a tab on this page go now. */
const MOVED_TABS: Record<string, string> = {
  visits: '/visits',
  illnesses: '/illnesses',
  trends: '/trends',
};

interface HomeState {
  tab?: string;
  message?: string;
}

function HomePage() {
  const state = useLocation().state as HomeState | null;
  const isMobile = useIsMobile();
  const { canEdit } = useFamilyPermissions();
  const { people, visits, illnesses, sickIds, loading, error, reload } = useHealthData();
  const onboarding = useOnboarding();
  const selfRecordPrompt = useSelfRecordPrompt({ onChildrenInvalidated: reload });
  const [message, setMessage] = useState(state?.message ?? null);

  const growthLines = useMemo(
    () =>
      people
        .filter((p) => calculateAge(p.date_of_birth).years < 20)
        .map((person) => ({ person, points: growthPoints(person, visits) }))
        .filter((l) => l.points.filter((p) => p.height != null).length > 1),
    [people, visits]
  );

  const moved = state?.tab ? MOVED_TABS[state.tab] : undefined;
  if (moved) return <Navigate to={moved} replace />;
  if (loading) return <PageSkeleton cards={5} />;
  if (error) return <ErrorMessage message={error} onRetry={reload} />;

  const sickNow = illnesses.filter((i) => isSickNow(i) && people.some((p) => p.id === i.person_id));
  const only = sickNow.length === 1 ? sickNow[0] : null;
  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const temperature = only?.temperature ? ` ${only.temperature}°F at last check.` : '';

  return (
    <div className={ui.page}>
      {message && (
        <Notification message={message} type="success" onClose={() => setMessage(null)} />
      )}

      <PageHeader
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
              {canEdit ? (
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
          {isMobile && canEdit && <Shortcuts people={people} />}
          {sickNow.length > 1 && <SickNowCard people={people} illnesses={sickNow} />}
          <div className={styles.grid}>
            <ComingUpCard
              people={people}
              visits={visits.filter(isUpcoming).reverse()}
              due={visits.filter(needsResults)}
              canEdit={canEdit}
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

      {selfRecordPrompt.shouldShow && !onboarding?.isActive && (
        <SelfRecordPromptModal onResolved={selfRecordPrompt.onResolved} />
      )}
      {selfRecordPrompt.notification && (
        <Notification
          message={selfRecordPrompt.notification.message}
          type={selfRecordPrompt.notification.type}
          onClose={selfRecordPrompt.clearNotification}
        />
      )}
    </div>
  );
}

export default HomePage;
