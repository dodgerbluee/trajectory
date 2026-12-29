import { LuChevronLeft, LuChevronRight } from 'react-icons/lu';
import Button from './Button';
import ui from '../styles/ui.module.css';
import styles from './YearPicker.module.css';

interface YearPickerProps {
  year: number;
  /** The oldest year with anything in it. */
  first: number;
  onChange: (year: number) => void;
}

/** Steps through the years up to this one. Hidden when there is only this one. */
function YearPicker({ year, first, onChange }: YearPickerProps) {
  const thisYear = new Date().getFullYear();
  if (first >= thisYear) return null;
  return (
    <div className={styles.root} role="group" aria-label="Year">
      <Button
        variant="secondary"
        aria-label={`Show ${year - 1}`}
        disabled={year <= first}
        onClick={() => onChange(year - 1)}
      >
        <LuChevronLeft aria-hidden="true" />
      </Button>
      <span className={ui.strong}>{year}</span>
      <Button
        variant="secondary"
        aria-label={`Show ${year + 1}`}
        disabled={year >= thisYear}
        onClick={() => onChange(year + 1)}
      >
        <LuChevronRight aria-hidden="true" />
      </Button>
    </div>
  );
}

export default YearPicker;
