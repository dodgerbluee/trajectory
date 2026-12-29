import { DropdownMenu } from '@radix-ui/themes';
import { LuChevronDown, LuListFilter } from 'react-icons/lu';
import Button from '@shared/components/Button';
import { ILLNESS_LABELS, isSickNow } from '@lib/health';
import type { Illness, IllnessType } from '@shared/types/api';

export type IllnessStatus = 'now' | 'over';

export interface IllnessFilterValue {
  status: IllnessStatus | null;
  type: IllnessType | null;
}

const STATUS_LABELS: Record<IllnessStatus, string> = { now: 'Sick now', over: 'Over' };

export function matchesFilter(illness: Illness, { status, type }: IllnessFilterValue): boolean {
  if (status && (status === 'now') !== isSickNow(illness)) return false;
  return !type || illness.illness_types.includes(type);
}

interface IllnessFilterProps {
  value: IllnessFilterValue;
  onChange: (name: keyof IllnessFilterValue, value: string | null) => void;
  /** What can be picked, and what each choice is counted from. */
  illnesses: Illness[];
}

function IllnessFilter({ value, onChange, illnesses }: IllnessFilterProps) {
  const seen = new Set(illnesses.flatMap((i) => i.illness_types));
  const types = (Object.keys(ILLNESS_LABELS) as IllnessType[]).filter((t) => seen.has(t) || t === value.type);
  const count = (status: IllnessStatus | null, type: IllnessType | null) =>
    illnesses.filter((i) => matchesFilter(i, { status, type })).length;
  const active = [value.type && ILLNESS_LABELS[value.type], value.status && STATUS_LABELS[value.status]].filter(Boolean);

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <Button variant="secondary">
          <LuListFilter aria-hidden="true" />
          {active.join(', ') || 'Filter'}
          <LuChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end">
        <DropdownMenu.RadioGroup
          value={value.status ?? 'all'}
          onValueChange={(v) => onChange('status', v === 'all' ? null : v)}
        >
          <DropdownMenu.RadioItem value="all">Sick now or over ({count(null, value.type)})</DropdownMenu.RadioItem>
          <DropdownMenu.RadioItem value="now">{STATUS_LABELS.now} ({count('now', value.type)})</DropdownMenu.RadioItem>
          <DropdownMenu.RadioItem value="over">{STATUS_LABELS.over} ({count('over', value.type)})</DropdownMenu.RadioItem>
        </DropdownMenu.RadioGroup>
        <DropdownMenu.Separator />
        <DropdownMenu.RadioGroup
          value={value.type ?? 'all'}
          onValueChange={(v) => onChange('type', v === 'all' ? null : v)}
        >
          <DropdownMenu.RadioItem value="all">Every illness ({count(value.status, null)})</DropdownMenu.RadioItem>
          {types.map((type) => (
            <DropdownMenu.RadioItem key={type} value={type}>
              {ILLNESS_LABELS[type]} ({count(value.status, type)})
            </DropdownMenu.RadioItem>
          ))}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}

export default IllnessFilter;
