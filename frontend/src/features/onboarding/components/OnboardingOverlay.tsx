/** The guided setup for new users, laid over the real pages. */

import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { ONBOARDING_STEPS, useOnboarding, type OnboardingContextType } from '@/contexts/OnboardingContext';
import { useIsMobile } from '@shared/hooks';
import PromptCard from './PromptCard';
import { promptFor } from './prompts';
import { useSpotlight } from './useSpotlight';
import WelcomeCard from './WelcomeCard';
import styles from './OnboardingOverlay.module.css';

function OnboardingOverlay() {
  const onboarding = useOnboarding();
  if (!onboarding?.isActive) return null;
  return createPortal(
    <div className={styles.layer} role="region" aria-label="Guided setup">
      <CurrentStep {...onboarding} />
    </div>,
    document.body
  );
}

function CurrentStep({ step, advance, goBack, finish }: OnboardingContextType) {
  const { pathname } = useLocation();
  const isMobile = useIsMobile();
  const prompt = useMemo(() => promptFor(step, pathname, isMobile), [step, pathname, isMobile]);
  const spotlight = useSpotlight(prompt?.targets);

  if (step === 'welcome_home') {
    return pathname === '/' ? <WelcomeCard onStart={() => advance()} onSkip={() => void finish()} /> : null;
  }
  if (!prompt) return null;
  const stepNumber = ONBOARDING_STEPS.indexOf(step) + 1;
  return (
    <>
      <PromptCard
        key={`${step} ${pathname}`}
        prompt={prompt}
        spotlight={spotlight}
        onBack={goBack}
        onFinish={() => void finish()}
      />
      <div
        className={styles.progress}
        role="progressbar"
        aria-label="Setup progress"
        aria-valuemin={1}
        aria-valuemax={ONBOARDING_STEPS.length}
        aria-valuenow={stepNumber}
      >
        <div style={{ width: `${(stepNumber / ONBOARDING_STEPS.length) * 100}%` }} />
      </div>
    </>
  );
}

export default OnboardingOverlay;
