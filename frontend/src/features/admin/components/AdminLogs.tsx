import { Fragment, useCallback, useEffect, useState } from 'react';
import { SegmentedControl } from '@radix-ui/themes';
import { LuPause, LuPlay } from 'react-icons/lu';
import Button from '@shared/components/Button';
import Card from '@shared/components/Card';
import Dialog from '@shared/components/Dialog';
import ErrorMessage from '@shared/components/ErrorMessage';
import LoadingSpinner from '@shared/components/LoadingSpinner';
import SettingRow from '@shared/components/SettingRow';
import { useNotify } from '@shared/hooks';
import { adminApi } from '@lib/api';
import { formatDay, plural, toDayKey, todayKey } from '@lib/health';
import type { AdminLogEntry, AdminLogLevel, AdminLogsResponse } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';
import styles from './AdminLogs.module.css';

const LIMIT = 500;
const REFRESH_MS = 2000;

/** Warnings are shown with the errors, which are worse. */
const FILTERS = {
  everything: { label: 'Everything', levels: [], empty: 'Nothing has been logged since the app started' },
  warnings: { label: 'Warnings', levels: ['warn', 'error'], empty: 'No warnings or errors since the app started' },
  errors: { label: 'Errors', levels: ['error'], empty: 'No errors since the app started' },
} satisfies Record<string, { label: string; levels: string[]; empty: string }>;

type Filter = keyof typeof FILTERS;

const LEVELS: Record<string, { label: string; className?: string }> = {
  ERROR: { label: 'Error', className: styles.error },
  WARN: { label: 'Warning', className: styles.warn },
  INFO: { label: 'Info' },
  DEBUG: { label: 'Debug' },
};

function formatTime(timestamp: string): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return timestamp;
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
  const day = toDayKey(date);
  return day === todayKey() ? time : `${formatDay(day)}, ${time}`;
}

/** Recent server messages, newest first, refreshed while the page is open unless paused. */
function AdminLogs() {
  const [filter, setFilter] = useState<Filter>('everything');
  const [logs, setLogs] = useState<AdminLogsResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [paused, setPaused] = useState(false);
  const [opened, setOpened] = useState<AdminLogEntry | null>(null);
  const [detail, setDetail] = useState<AdminLogLevel | null>(null);
  const [notify, notice] = useNotify();

  const load = useCallback(async () => {
    try {
      const { data } = await adminApi.getLogs({
        level: FILTERS[filter].levels,
        limit: LIMIT,
      });
      setLogs(data);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load, paused]);

  const togglePaused = () => {
    if (paused) void load();
    setPaused(!paused);
  };

  useEffect(() => {
    adminApi
      .getConfig()
      .then((res) => setDetail(res.data.log_level))
      .catch(() => setDetail(null));
  }, []);

  const changeDetail = async (level: AdminLogLevel) => {
    const before = detail;
    setDetail(level);
    try {
      await adminApi.updateConfig({ log_level: level });
      notify(level === 'debug' ? 'Debug messages are on' : 'Debug messages are off');
    } catch {
      setDetail(before);
      notify('Could not change it', 'error');
    }
  };

  return (
    <div className={ui.page}>
      <div className={styles.bar}>
        <SegmentedControl.Root value={filter} onValueChange={(v) => setFilter(v as Filter)} aria-label="Show">
          {Object.entries(FILTERS).map(([value, { label }]) => (
            <SegmentedControl.Item key={value} value={value}>
              {label}
            </SegmentedControl.Item>
          ))}
        </SegmentedControl.Root>
        <div className={styles.controls}>
          <span className={`${ui.muted} ${ui.small}`}>
            {failed
              ? 'Not updating, can’t reach the server'
              : logs && `${plural(logs.total, 'entry', 'entries')}, ${paused ? 'paused' : 'updating live'}`}
          </span>
          <Button variant="secondary" onClick={togglePaused}>
            {paused ? <LuPlay aria-hidden="true" /> : <LuPause aria-hidden="true" />}
            {paused ? 'Resume' : 'Pause'}
          </Button>
        </div>
      </div>

      {!logs ? (
        failed ? (
          <ErrorMessage message="Could not load the logs" onRetry={() => void load()} />
        ) : (
          <LoadingSpinner message="Loading logs…" />
        )
      ) : (
        <Card>
          {logs.entries.length === 0 ? (
            <p className={ui.empty}>
              {FILTERS[filter].empty}
            </p>
          ) : (
            <ol className={`${ui.rows} ${styles.list}`} aria-label="Log entries" tabIndex={0}>
              {logs.entries.map((entry, i) => (
                <LogRow key={`${entry.timestamp}-${i}`} entry={entry} onOpen={() => setOpened(entry)} />
              ))}
            </ol>
          )}
        </Card>
      )}

      {detail && (
        <SettingRow title="Detail" detail="Turn on debug while you chase a problem">
          <SegmentedControl.Root
            value={detail === 'debug' ? 'debug' : 'info'}
            onValueChange={(v) => void changeDetail(v as AdminLogLevel)}
            aria-label="Detail"
          >
            <SegmentedControl.Item value="info">Normal</SegmentedControl.Item>
            <SegmentedControl.Item value="debug">Debug</SegmentedControl.Item>
          </SegmentedControl.Root>
        </SettingRow>
      )}
      {opened && <LogDialog entry={opened} onClose={() => setOpened(null)} />}
      {notice}
    </div>
  );
}

function LogRow({ entry, onOpen }: { entry: AdminLogEntry; onOpen: () => void }) {
  const level = LEVELS[entry.level] ?? { label: entry.level };
  return (
    <li>
      <button type="button" className={styles.entry} onClick={onOpen}>
        <time dateTime={entry.timestamp}>{formatTime(entry.timestamp)}</time>
        <span className={level.className ?? styles.level}>{level.label}</span>
        <span className={styles.message}>{entry.message}</span>
      </button>
    </li>
  );
}

function LogDialog({ entry, onClose }: { entry: AdminLogEntry; onClose: () => void }) {
  const { request, error } = entry;
  const facts = [
    ['Message', entry.message],
    ['User', entry.user],
    ['Request', request && `${request.method} ${request.path}`],
    ['From', request?.ip],
    ['Error', error && `${error.name}: ${error.message}`],
  ].filter((fact): fact is [string, string] => !!fact[1]);
  return (
    <Dialog
      title={LEVELS[entry.level]?.label ?? entry.level}
      description={formatTime(entry.timestamp)}
      size="regular"
      onClose={onClose}
    >
      <dl className={ui.facts}>
        {facts.map(([name, value]) => (
          <Fragment key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
      </dl>
      {error?.stack && <pre className={styles.details}>{error.stack}</pre>}
    </Dialog>
  );
}

export default AdminLogs;
