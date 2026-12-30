import { isSickNow } from '@lib/health';
import type { Illness, IllnessType } from '@shared/types/api';

export type IllnessStatus = 'now' | 'over';

export interface IllnessFilterValue {
  status: IllnessStatus | null;
  type: IllnessType | null;
}

export function matchesFilter(illness: Illness, { status, type }: IllnessFilterValue): boolean {
  if (status && (status === 'now') !== isSickNow(illness)) return false;
  return !type || illness.illness_types.includes(type);
}
