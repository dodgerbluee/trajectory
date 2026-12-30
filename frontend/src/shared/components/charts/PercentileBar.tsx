import { formatPercentile } from '@lib/health';
import styles from './charts.module.css';

interface PercentileBarProps {
  label: string;
  value: string;
  percentile: number | null;
}

/** A measurement and where it falls among kids the same age. */
function PercentileBar({ label, value, percentile }: PercentileBarProps) {
  return (
    <div className={styles.percentile}>
      <div className={styles.percentileLabel}>{label}</div>
      <div className={styles.percentileValue}>{value}</div>
      {percentile != null && (
        <>
          <div className={styles.track} aria-hidden="true">
            <span style={{ left: `${Math.min(98, Math.max(2, percentile))}%` }} />
          </div>
          <div className={styles.percentileLabel}>{formatPercentile(percentile)} percentile</div>
        </>
      )}
    </div>
  );
}

export default PercentileBar;
