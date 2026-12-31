import { SegmentedControl } from '@radix-ui/themes';
import { LuCheck } from 'react-icons/lu';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useTheme } from '@/contexts/ThemeContext';
import SettingRow from '@shared/components/SettingRow';
import { ACCENTS } from '@lib/accents';
import type { Units } from '@lib/units';
import { formatDateWithFormat, type DateFormat } from '@lib/date-utils';
import styles from './AppearanceTab.module.css';

const DATE_FORMATS: DateFormat[] = ['MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'];

/** Everything here applies as soon as it is picked. */
function AppearanceTab() {
  const { theme, setTheme } = useTheme();
  const { accent, setAccent, dateFormat, setDateFormat, units, setUnits } = usePreferences();
  const accentName = ACCENTS.find((a) => a.id === accent)?.label.toLowerCase();

  return (
    <>
      <SettingRow title="Theme" detail="Only on this device. System follows your phone or computer.">
        <SegmentedControl.Root
          value={theme}
          onValueChange={(v) => setTheme(v as typeof theme)}
          aria-label="Theme"
        >
          <SegmentedControl.Item value="light">Light</SegmentedControl.Item>
          <SegmentedControl.Item value="dark">Dark</SegmentedControl.Item>
          <SegmentedControl.Item value="system">System</SegmentedControl.Item>
        </SegmentedControl.Root>
      </SettingRow>
      <SettingRow title="Date format" detail="Used everywhere dates appear">
        <SegmentedControl.Root
          value={dateFormat}
          onValueChange={(v) => setDateFormat(v as DateFormat)}
          aria-label="Date format"
          className={styles.dates}
        >
          {DATE_FORMATS.map((format) => (
            <SegmentedControl.Item key={format} value={format}>
              {formatDateWithFormat(new Date(), format)}
            </SegmentedControl.Item>
          ))}
        </SegmentedControl.Root>
      </SettingRow>
      <SettingRow title="Units" detail="For weight, height and temperature. Only changes what you see.">
        <SegmentedControl.Root value={units} onValueChange={(v) => setUnits(v as Units)} aria-label="Units">
          <SegmentedControl.Item value="us">lb, in, °F</SegmentedControl.Item>
          <SegmentedControl.Item value="metric">kg, cm, °C</SegmentedControl.Item>
        </SegmentedControl.Root>
      </SettingRow>
      <SettingRow
        title="Accent color"
        detail={`Links, selection and charts. Now ${accentName}.`}
      >
        <div className={styles.swatches} role="group" aria-label="Accent color">
          {ACCENTS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              className={styles.swatch}
              data-accent-color={id}
              aria-label={label}
              aria-pressed={accent === id}
              title={label}
              onClick={() => setAccent(id)}
            >
              {accent === id && <LuCheck aria-hidden="true" />}
            </button>
          ))}
        </div>
      </SettingRow>
    </>
  );
}

export default AppearanceTab;
