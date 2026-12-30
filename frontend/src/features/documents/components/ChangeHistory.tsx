import { useState } from 'react';
import Button from '@shared/components/Button';
import Dialog from '@shared/components/Dialog';
import { formatDateTime } from '@lib/date-utils';
import { plural } from '@lib/health';
import type { AuditHistoryEvent } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';
import { fieldLabel, formatChangeValue, realChanges } from '../field-changes';
import AuditDiffView from './AuditDiffView';
import styles from './ChangeHistory.module.css';

const SHOWN = 5;
const SHORT = 40;

function describe(event: AuditHistoryEvent, noun: string): string {
  if (event.action === 'created') return `${noun} added`;
  if (event.action === 'deleted') return `${noun} deleted`;
  const changes = realChanges(event.changes ?? {});
  if (changes.length === 0) return event.summary ?? `${noun} saved`;
  const [name, { before, after }] = changes[0];
  const label = fieldLabel(name);
  if (changes.length > 1) return `${label} and ${plural(changes.length - 1, 'other thing')} changed`;
  const [from, to] = [formatChangeValue(before, name), formatChangeValue(after, name)];
  if (from.length > SHORT || to.length > SHORT) return `${label} changed`;
  if (!from) return `${label} set to ${to}`;
  if (!to) return `${label} removed`;
  return `${label} changed from ${from} to ${to}`;
}

interface ChangeHistoryProps {
  events: AuditHistoryEvent[];
  /** What changed, e.g. "Visit". */
  noun: string;
}

/** Who changed what, newest first. Press an entry to see before and after. */
function ChangeHistory({ events, noun }: ChangeHistoryProps) {
  const [opened, setOpened] = useState<AuditHistoryEvent | null>(null);
  const [all, setAll] = useState(false);
  const shown = all ? events : events.slice(0, SHOWN);

  return (
    <>
      <ol className={styles.list}>
        {shown.map((event) => {
          const text = describe(event, noun);
          const hasDetails = realChanges(event.changes ?? {}).length > 0;
          return (
            <li key={event.id}>
              {hasDetails ? (
                <button type="button" className={styles.what} onClick={() => setOpened(event)}>
                  {text}
                </button>
              ) : (
                <span>{text}</span>
              )}
              <span className={ui.rowSub}>
                {event.user_name || 'Someone'}, {formatDateTime(event.changed_at)}
              </span>
            </li>
          );
        })}
      </ol>
      {events.length > shown.length && (
        <button type="button" className={ui.link} onClick={() => setAll(true)}>
          Show all {events.length}
        </button>
      )}
      {opened && (
        <Dialog
          title="What changed"
          onClose={() => setOpened(null)}
          width="560px"
          actions={
            <Button variant="secondary" onClick={() => setOpened(null)}>
              Close
            </Button>
          }
        >
          <p className={ui.muted}>
            {opened.user_name || 'Someone'}, {formatDateTime(opened.changed_at)}
          </p>
          <AuditDiffView changes={opened.changes} />
        </Dialog>
      )}
    </>
  );
}

export default ChangeHistory;
