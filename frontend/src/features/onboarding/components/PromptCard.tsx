import { useId, useRef, type CSSProperties } from 'react';
import Button from '@shared/components/Button';
import Card from '@shared/components/Card';
import type { Prompt } from './prompts';
import { useContainFocus } from './useContainFocus';
import type { Spotlight } from './useSpotlight';
import styles from './OnboardingOverlay.module.css';

const PADDING = 10;
const GAP = 12;

interface PromptCardProps {
  prompt: Prompt;
  spotlight: Spotlight | null;
  onBack: () => void;
  onFinish: () => void;
}

/** One instruction. With a spotlight, only the lit part of the page and this card can be used. */
function PromptCard({ prompt, spotlight, onBack, onFinish }: PromptCardProps) {
  const card = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useContainFocus(card, spotlight !== null, spotlight?.element);

  const position: CSSProperties =
    prompt.underTarget && spotlight ? { top: spotlight.rect.bottom + GAP } : { bottom: 'var(--spacing-xl)' };

  return (
    <>
      {spotlight && <Mask rect={spotlight.rect} />}
      <div className={styles.prompt} style={position}>
        <div ref={card} role="dialog" aria-labelledby={titleId} tabIndex={-1} className={styles.focusHolder}>
          <Card className={styles.promptCard}>
            <h2 id={titleId} className={styles.promptTitle}>
              {prompt.icon}
              {prompt.title}
            </h2>
            <p className={styles.promptBody}>{prompt.body}</p>
            {prompt.action && <p className={`${styles.promptBody} ${styles.promptAction}`}>{prompt.action}</p>}
            <div className={styles.actions}>
              <Button variant="secondary" size="sm" onClick={onBack}>
                Back
              </Button>
              <Button variant={prompt.finishLabel ? 'primary' : 'secondary'} size="sm" onClick={onFinish}>
                {prompt.finishLabel ?? 'Skip'}
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

/** Dims the page around `rect` and stops presses there. */
function Mask({ rect }: { rect: DOMRect }) {
  const left = rect.left - PADDING;
  const top = rect.top - PADDING;
  const width = rect.width + PADDING * 2;
  const height = rect.height + PADDING * 2;
  return (
    <div aria-hidden="true">
      <div className={styles.cutout} style={{ left, top, width, height }} />
      <div className={styles.blocker} style={{ left: 0, right: 0, top: 0, height: Math.max(0, top) }} />
      <div className={styles.blocker} style={{ left: 0, right: 0, top: top + height, bottom: 0 }} />
      <div className={styles.blocker} style={{ left: 0, width: Math.max(0, left), top, height }} />
      <div className={styles.blocker} style={{ left: left + width, right: 0, top, height }} />
    </div>
  );
}

export default PromptCard;
