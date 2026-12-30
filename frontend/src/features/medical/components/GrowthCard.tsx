import { useState, type ReactNode } from 'react';
import { IconButton } from '@radix-ui/themes';
import { LuMaximize2 } from 'react-icons/lu';
import Button from '@shared/components/Button';
import Card from '@shared/components/Card';
import Dialog from '@shared/components/Dialog';
import { CHART_HEIGHT } from '@shared/components/charts/scale';
import styles from './GrowthPanels.module.css';

interface GrowthCardProps {
  title: string;
  /** The newest value, beside the title. */
  note?: ReactNode;
  /** Drawn once in the card, and again, bigger, in a window. */
  chart: (size: { height: number; onExpand?: () => void }) => ReactNode;
}

/** A growth chart. Pressing it opens a bigger one. */
function GrowthCard({ title, note, chart }: GrowthCardProps) {
  const [open, setOpen] = useState(false);

  return (
    <Card
      title={title}
      action={
        <span className={styles.action}>
          {note}
          <IconButton
            variant="ghost"
            color="gray"
            // The chart does the same, and says what it shows
            aria-hidden="true"
            tabIndex={-1}
            onClick={() => setOpen(true)}
          >
            <LuMaximize2 aria-hidden="true" />
          </IconButton>
        </span>
      }
    >
      {chart({ height: CHART_HEIGHT, onExpand: () => setOpen(true) })}
      {open && (
        <Dialog
          title={title}
          width="1120px"
          onClose={() => setOpen(false)}
          actions={
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Close
            </Button>
          }
        >
          <div>{chart({ height: Math.round(Math.min(560, Math.max(280, window.innerHeight * 0.58))) })}</div>
        </Dialog>
      )}
    </Card>
  );
}

export default GrowthCard;
