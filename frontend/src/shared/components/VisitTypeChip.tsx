import type { IconType } from 'react-icons';
import { LuBandage, LuEye, LuHeart, LuPill } from 'react-icons/lu';
import { HugeiconsIcon } from '@hugeicons/react';
import { DentalToothIcon } from '@hugeicons/core-free-icons';
import type { VisitType } from '@shared/types/api';
import styles from './VisitTypeChip.module.css';

const ICONS: Record<Exclude<VisitType, 'dental'>, IconType> = {
  wellness: LuHeart,
  sick: LuPill,
  injury: LuBandage,
  vision: LuEye,
};

interface VisitTypeIconProps {
  type: VisitType;
  size?: number;
}

/** The bare icon, in the type's color. */
export function VisitTypeIcon({ type, size = 16 }: VisitTypeIconProps) {
  const className = `${styles.icon} ${styles[type] ?? ''}`;
  if (type === 'dental') {
    return (
      <HugeiconsIcon icon={DentalToothIcon} size={size} className={className} aria-hidden="true" />
    );
  }
  const Icon = ICONS[type] ?? LuHeart;
  return <Icon size={size} className={className} aria-hidden="true" />;
}

/** Icon on a tinted square. Decorative: always sits beside text that says the type. */
function VisitTypeChip({ type, size = 40 }: VisitTypeIconProps) {
  return (
    <span
      className={`${styles.chip} ${styles[`${type}Fill`] ?? ''}`}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.3) }}
    >
      <VisitTypeIcon type={type} size={Math.round(size * 0.5)} />
    </span>
  );
}

export default VisitTypeChip;
