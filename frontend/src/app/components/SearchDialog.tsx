import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Dialog, VisuallyHidden } from '@radix-ui/themes';
import { LuSearch, LuThermometer } from 'react-icons/lu';
import { useHealthData } from '@/contexts/HealthDataContext';
import { PersonAvatar } from '@features/people/components';
import VisitTypeChip from '@shared/components/VisitTypeChip';
import { formatAgeLong, formatDay, illnessSpan, illnessTitle, visitTitle, visitTypeLabel } from '@lib/health';
import ui from '@shared/styles/ui.module.css';
import { VIEWS } from './views';
import styles from './SearchDialog.module.css';

interface Result {
  key: string;
  to: string;
  title: string;
  detail: string;
  picture: ReactNode;
  /** Everything it can be found by. */
  text: string;
}

const LIMIT = 12;

interface SearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Finds people, visits and illnesses by any words in them. */
function SearchDialog({ open, onOpenChange }: SearchDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Content style={{ maxWidth: 560 }} align="start" className={styles.dialog} aria-describedby={undefined}>
        <VisuallyHidden>
          <Dialog.Title>Search</Dialog.Title>
        </VisuallyHidden>
        <SearchPanel onDone={() => onOpenChange(false)} />
      </Dialog.Content>
    </Dialog.Root>
  );
}

function SearchPanel({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate();
  const { people, visits, illnesses } = useHealthData();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const everything = useMemo<Result[]>(() => {
    const names = new Map(people.map((p) => [p.id, p.name]));
    return [
      ...people.map((p) => ({
        key: `person-${p.id}`,
        to: `/people/${p.id}`,
        title: p.name,
        detail: formatAgeLong(p.date_of_birth),
        picture: (
          <PersonAvatar avatar={p.avatar} gender={p.gender} alt="" className={ui.avatarMd} />
        ),
        text: p.name,
      })),
      ...VIEWS.map(({ to, label, Icon }) => ({
        key: to,
        to,
        title: label,
        detail: 'Page',
        picture: (
          <span className={styles.icon}>
            <Icon aria-hidden="true" />
          </span>
        ),
        text: label,
      })),
      ...visits.map((v) => {
        const title = `${names.get(v.person_id) ?? ''} ${visitTitle(v)}`.trim();
        return {
          key: `visit-${v.id}`,
          to: `/visits/${v.id}`,
          title,
          detail: `${visitTypeLabel(v.visit_type)} visit, ${formatDay(v.visit_date)}`,
          picture: <VisitTypeChip type={v.visit_type} size={32} />,
          text: [
            title,
            v.visit_type,
            v.visit_date,
            formatDay(v.visit_date),
            v.location,
            v.doctor_name,
            v.symptoms,
            v.notes,
            v.dental_notes,
            ...(v.tags ?? []),
            ...(v.vaccines_administered ?? []),
            ...(v.prescriptions ?? []).map((rx) => rx.medication),
          ].join(' '),
        };
      }),
      ...illnesses.map((i) => {
        const title = `${names.get(i.person_id) ?? ''} ${illnessTitle(i.illness_types)}`.trim();
        return {
          key: `illness-${i.id}`,
          to: `/illnesses/${i.id}`,
          title,
          detail: `Illness, ${illnessSpan(i)}`,
          picture: (
            <span className={styles.icon}>
              <LuThermometer aria-hidden="true" />
            </span>
          ),
          text: [title, 'illness', i.start_date, i.symptoms, i.notes].join(' '),
        };
      }),
    ].map((r) => ({ ...r, text: r.text.toLowerCase() }));
  }, [people, visits, illnesses]);

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const results = (
    words.length
      ? everything.filter((r) => words.every((w) => r.text.includes(w)))
      : everything.filter((r) => r.key.startsWith('person-') || r.key.startsWith('/'))
  ).slice(0, LIMIT);
  const current = Math.min(active, results.length - 1);

  const open = (result: Result | undefined) => {
    if (!result) return;
    onDone();
    navigate(result.to);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!results.length) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      const next = (current + step + results.length) % results.length;
      setActive(next);
      document.getElementById(`search-${next}`)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      open(results[current]);
    }
  };

  return (
    <>
      <div className={styles.field}>
        <LuSearch aria-hidden="true" />
        <input
          autoFocus
          type="text"
          role="combobox"
          aria-label="Search people, visits and illnesses"
          aria-expanded={results.length > 0}
          aria-controls="search-results"
          aria-activedescendant={results.length ? `search-${current}` : undefined}
          placeholder="Search people, visits and illnesses"
          autoComplete="off"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <div id="search-results" role="listbox" aria-label="Results" className={styles.results}>
        {results.map((r, i) => (
          <div
            key={r.key}
            id={`search-${i}`}
            role="option"
            aria-selected={i === current}
            className={styles.result}
            onPointerMove={() => setActive(i)}
            onClick={() => open(r)}
          >
            {r.picture}
            <span className={ui.rowText}>
              <span className={ui.rowTitle}>{r.title}</span>
              <span className={ui.rowSub}>{r.detail}</span>
            </span>
          </div>
        ))}
      </div>
      {results.length === 0 && (
        <p className={styles.none} role="status">
          Nothing matches “{query}”.
        </p>
      )}
    </>
  );
}

export default SearchDialog;
