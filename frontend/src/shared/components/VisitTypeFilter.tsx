import { DropdownMenu } from '@radix-ui/themes';
import { LuChevronDown, LuListFilter } from 'react-icons/lu';
import Button from './Button';
import { VisitTypeIcon } from './VisitTypeChip';
import { VISIT_TYPE_LABELS } from '@lib/visit-labels';
import type { VisitType } from '@shared/types/api';

export const VISIT_TYPES = Object.keys(VISIT_TYPE_LABELS) as VisitType[];

interface VisitTypeFilterProps {
  value: VisitType | null;
  onChange: (type: VisitType | null) => void;
}

function VisitTypeFilter({ value, onChange }: VisitTypeFilterProps) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <Button variant="secondary">
          {value ? <VisitTypeIcon type={value} /> : <LuListFilter aria-hidden="true" />}
          {value ? VISIT_TYPE_LABELS[value] : 'All types'}
          <LuChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end">
        <DropdownMenu.RadioGroup
          value={value ?? 'all'}
          onValueChange={(v) => onChange(v === 'all' ? null : (v as VisitType))}
        >
          <DropdownMenu.RadioItem value="all">All types</DropdownMenu.RadioItem>
          {VISIT_TYPES.map((type) => (
            <DropdownMenu.RadioItem key={type} value={type}>
              {VISIT_TYPE_LABELS[type]}
            </DropdownMenu.RadioItem>
          ))}
        </DropdownMenu.RadioGroup>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}

export default VisitTypeFilter;
