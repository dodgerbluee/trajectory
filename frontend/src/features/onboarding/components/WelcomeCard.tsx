import { useId, useRef } from 'react';
import { LuSparkles } from 'react-icons/lu';
import Button from '@shared/components/Button';
import Card from '@shared/components/Card';
import LogoMark from '@shared/components/LogoMark';
import { useContainFocus } from './useContainFocus';
import styles from './OnboardingOverlay.module.css';

interface WelcomeCardProps {
  onStart: () => void;
  onSkip: () => void;
}

/** The first step, over the whole page. */
function WelcomeCard({ onStart, onSkip }: WelcomeCardProps) {
  const card = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useContainFocus(card, true);

  return (
    <div className={styles.fullscreen}>
      <Streamers />
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`${styles.focusHolder} ${styles.welcome}`}
      >
        <Card className={styles.welcomeCard}>
          <div className={styles.logo}>
            <LogoMark size={64} />
          </div>
          <h1 id={titleId}>Welcome to Trajectory</h1>
          <p>This is a guided setup so you can get your family and first child added in just a few steps.</p>
          <p className={styles.hint}>You can skip anytime.</p>
          <Button size="lg" onClick={onStart}>
            <LuSparkles aria-hidden="true" />
            Get started
          </Button>
          <div className={styles.actions}>
            <Button variant="secondary" size="sm" onClick={onSkip}>
              Skip
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

const STREAMERS = 24;
const COLORS = 5;

function Streamers() {
  return (
    <div className={styles.streamers} aria-hidden="true">
      {Array.from({ length: STREAMERS }, (_, i) => (
        <div
          key={i}
          className={styles.streamer}
          style={{
            // Uneven steps, so they don't fall in a neat row
            left: `${(i * 100) / STREAMERS + ((i * 7) % 5)}%`,
            backgroundColor: `var(--series-${(i % COLORS) + 1})`,
            animationDelay: `${(i * 0.08) % 2}s`,
            animationDuration: `${2.2 + (i % 3) * 0.3}s`,
          }}
        />
      ))}
    </div>
  );
}

export default WelcomeCard;
