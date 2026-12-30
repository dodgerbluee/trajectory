import { useState, type ComponentProps } from 'react';
import { toShown, toStored, unitOf, type Measure } from '@lib/units';
import UnitField from './UnitField';

interface MeasureFieldProps extends Omit<ComponentProps<typeof UnitField>, 'unit' | 'min' | 'max'> {
  measure: Measure;
  /** Limits, like `value`, are in the units it is stored in. */
  min?: number;
  max?: number;
}

/** A measurement typed in the person's own units. `value` and `onChange` use the stored ones. */
function MeasureField({ measure, value, onChange, min = 0, max, ...props }: MeasureFieldProps) {
  // What was typed, so converting there and back doesn't change it under their fingers
  const [typed, setTyped] = useState<{ shown: number | null; stored: number | null } | null>(null);
  const stored = value ?? null;
  const shown = typed?.stored === stored ? typed.shown : stored === null ? null : toShown(measure, stored);

  return (
    <UnitField
      {...props}
      unit={unitOf(measure)}
      min={min && toShown(measure, min)}
      max={max && toShown(measure, max)}
      value={shown}
      onChange={(next) => {
        const converted = next === null ? null : toStored(measure, next);
        setTyped({ shown: next, stored: converted });
        onChange(converted);
      }}
    />
  );
}

export default MeasureField;
