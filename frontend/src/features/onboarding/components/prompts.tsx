import type { ReactNode } from 'react';
import { LuActivity, LuPill, LuTrendingUp } from 'react-icons/lu';
import type { OnboardingStep } from '@/contexts/OnboardingContext';

export interface Prompt {
  title: string;
  icon?: ReactNode;
  body: ReactNode;
  /** What to do next, set apart from the description. */
  action?: ReactNode;
  /** Selectors for what to press. The first one on the page is lit up and the rest of the page is blocked. */
  targets?: string[];
  /** Sits right under the target, not at the bottom of the window. */
  underTarget?: boolean;
  /** Ends the setup from here, in place of Skip. */
  finishLabel?: string;
}

const FAMILY_PATH = '/settings/family';

const openProfile = (body: ReactNode): Prompt => ({ title: 'Tour your child’s profile', body });

/** What to say at this step on this page. Null when the page speaks for itself. */
export function promptFor(step: OnboardingStep, pathname: string, isMobile: boolean): Prompt | null {
  const onHome = pathname === '/';
  const onFamily = pathname === FAMILY_PATH;
  const onProfile = /^\/people\/\d+$/.test(pathname);

  switch (step) {
    case 'go_settings_family':
      if (!onHome) return null;
      return {
        title: 'Open Settings',
        body: (
          <>
            Click <strong>your name</strong>
            {isMobile ? ' at the top right' : ' in the bottom left'}, then choose <strong>Settings</strong>.
          </>
        ),
        targets: ['[data-onboarding="settings-menu-item"]', '[data-onboarding="settings-menu"]'],
      };

    case 'create_family':
      if (!onFamily) {
        return {
          title: 'Create a family',
          body: (
            <>
              Open <strong>Settings</strong> from the menu under your name to add a family.
            </>
          ),
        };
      }
      return {
        title: 'Create a family',
        body: (
          <>
            Click <strong>Create a family</strong>, enter a family name, then click <strong>Create family</strong>.
          </>
        ),
        targets: ['[data-onboarding="create-family-modal"]', '[data-onboarding="add-family"]'],
      };

    case 'add_child':
      // The form explains itself, and a card here would cover it on phones
      if (pathname === '/people/new') return null;
      if (!onFamily) {
        return {
          title: 'Add a child',
          body: (
            <>
              Open <strong>Settings</strong> and click <strong>Add</strong> under your family.
            </>
          ),
        };
      }
      return {
        title: 'Add a child',
        body: (
          <>
            Click <strong>Add</strong>, then enter your child’s name and birthday.
          </>
        ),
        targets: ['[data-onboarding="add-child"]'],
        underTarget: true,
      };

    case 'return_home_click_child':
      if (!onHome) {
        return {
          title: 'Almost there',
          body: (
            <>
              Go back to <strong>Home</strong> and click on your child to continue the tour.
            </>
          ),
        };
      }
      return {
        title: 'Click on your child',
        body: 'Open the child you just added to see their profile and the main features.',
        targets: ['[data-onboarding="child-card"]'],
      };

    case 'feature_visits':
      if (!onProfile) {
        return openProfile(
          <>
            Open a child from <strong>Home</strong> to see Visits, Illness and Growth.
          </>
        );
      }
      return {
        title: 'Visits',
        icon: <LuActivity aria-hidden="true" />,
        body: 'Log wellness visits, sick visits, injuries, vision, and dental. Add visit dates and outcomes here.',
        action: (
          <>
            Click the <strong>Illness</strong> tab above to continue.
          </>
        ),
        targets: ['[data-onboarding-tab="illnesses"]'],
        underTarget: true,
      };

    case 'feature_illness':
      if (!onProfile) {
        return openProfile(
          <>
            Open a child from <strong>Home</strong> to continue the tour.
          </>
        );
      }
      return {
        title: 'Illness',
        icon: <LuPill aria-hidden="true" />,
        body: 'Track illnesses with start and end dates, symptoms, and severity. Great for colds, flu, and ongoing conditions.',
        action: (
          <>
            Click the <strong>Growth</strong> tab above to continue.
          </>
        ),
        targets: ['[data-onboarding-tab="metrics"]'],
        underTarget: true,
      };

    case 'feature_metrics':
      if (!onProfile) {
        return openProfile(
          <>
            Open a child from <strong>Home</strong> to continue the tour.
          </>
        );
      }
      return {
        title: 'Growth',
        icon: <LuTrendingUp aria-hidden="true" />,
        body: 'See height, weight and percentiles over time as you log checkups.',
        action: (
          <>
            You’ve seen the basics. Click <strong>Done</strong> below to finish the tour.
          </>
        ),
        targets: ['[data-onboarding-tab="metrics"]'],
        underTarget: true,
        finishLabel: 'Done',
      };

    case 'welcome_home':
      // Fills the window instead
      return null;
  }
}
