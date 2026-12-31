/** Where a new user is in the guided setup. Kept on the device, so a refresh resumes it. */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { accountApi } from '@lib/api';
import { useAuth } from './AuthContext';

export const ONBOARDING_STEPS = [
  'welcome_home',
  'go_settings_family',
  'create_family',
  'add_child',
  'return_home_click_child',
  'feature_visits',
  'feature_illness',
  'feature_metrics',
] as const;

export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** Where going back to a step takes you. The profile steps stay on the profile. */
const STEP_PATHS: Partial<Record<OnboardingStep, string>> = {
  welcome_home: '/',
  go_settings_family: '/',
  create_family: '/settings/family',
  add_child: '/settings/family',
  return_home_click_child: '/',
};

const stepKey = (userId: number) => `trajectory_onboarding_step_${userId}`;
const completedKey = (userId: number) => `trajectory_onboarding_completed_${userId}`;

function savedStep(userId: number | undefined): OnboardingStep {
  const saved = userId === undefined ? null : localStorage.getItem(stepKey(userId));
  return ONBOARDING_STEPS.find((step) => step === saved) ?? 'welcome_home';
}

export interface OnboardingContextType {
  step: OnboardingStep;
  /** Where the user is, including a form open over the page. */
  pathname: string;
  isActive: boolean;
  /** Moves to `toStep`, or to the next one. */
  advance: (toStep?: OnboardingStep) => void;
  goBack: () => void;
  /** Ends the setup for good, whether done or skipped. */
  finish: () => Promise<void>;
}

const OnboardingContext = createContext<OnboardingContextType | null>(null);

export function OnboardingProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, checkAuth } = useAuth();
  const userId = user?.id;
  const [step, setStep] = useState(() => savedStep(userId));
  const [finishedBy, setFinishedBy] = useState<number>();

  const isActive =
    userId !== undefined &&
    !user?.onboardingCompleted &&
    finishedBy !== userId &&
    localStorage.getItem(completedKey(userId)) !== 'true';

  useEffect(() => {
    setStep(savedStep(userId));
  }, [userId]);

  const advance = useCallback(
    (toStep?: OnboardingStep) => {
      const next = toStep ?? ONBOARDING_STEPS[ONBOARDING_STEPS.indexOf(step) + 1] ?? step;
      if (userId !== undefined) localStorage.setItem(stepKey(userId), next);
      setStep(next);
    },
    [step, userId]
  );

  // Getting where a step points to finishes it. Only on arrival: going back changes
  // the step a moment before the page, and must not be undone.
  const lastPath = useRef<string>(undefined);
  useEffect(() => {
    if (!isActive || lastPath.current === pathname) return;
    lastPath.current = pathname;
    if (step === 'go_settings_family' && pathname === '/settings/family') advance();
    if (step === 'return_home_click_child' && /^\/people\/\d+$/.test(pathname)) advance();
  }, [isActive, step, pathname, advance]);

  const goBack = useCallback(() => {
    const previous = ONBOARDING_STEPS[ONBOARDING_STEPS.indexOf(step) - 1];
    if (!previous) return;
    advance(previous);
    const path = STEP_PATHS[previous];
    if (path && path !== pathname) navigate(path, { replace: true });
  }, [step, advance, pathname, navigate]);

  const finish = useCallback(async () => {
    if (userId === undefined) return;
    localStorage.setItem(completedKey(userId), 'true');
    localStorage.removeItem(stepKey(userId));
    setFinishedBy(userId);
    try {
      await accountApi.completeOnboarding();
      await checkAuth();
    } catch {
      // This device remembers. On another one it can be skipped again.
    }
  }, [userId, checkAuth]);

  const value = useMemo(
    () => ({ step, pathname, isActive, advance, goBack, finish }),
    [step, pathname, isActive, advance, goBack, finish]
  );

  return <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>;
}

export function useOnboarding(): OnboardingContextType | null {
  return useContext(OnboardingContext);
}
