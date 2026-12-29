import { useCallback, useEffect, useState } from 'react';
import { SegmentedControl } from '@radix-ui/themes';
import { LuPause, LuPlay, LuRefreshCw } from 'react-icons/lu';
import Button from '@shared/components/Button';
import Card from '@shared/components/Card';
import ChipSelect from '@shared/components/ChipSelect';
import ErrorMessage from '@shared/components/ErrorMessage';
import LoadingSpinner from '@shared/components/LoadingSpinner';
import SettingRow from '@shared/components/SettingRow';
import { useNotify } from '@shared/hooks';
import { adminApi } from '@lib/api-client';
import { formatDay, plural, toDayKey, todayKey } from '@lib/health';
import type { AdminLogEntry, AdminLogLevel, AdminLogsResponse } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';
import styles from './AdminLogs.module.css';

const LIMIT = 500;
const REFRESH_MS = 4000;

type Level = 'error' | 'warn' | 'info' | 'debug';

const FILTERS: { value: Level; label: string }[] = [
  { value: 'error', label: 'Errors' },
  { value: 'warn', label: 'Warnings' },
  { value: 'info', label: 'Info' },
  { value: 'debug', label: 'Debug' },
];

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
  const [filter, setFilter] = useState<Level[]>([]);
  const [logs, setLogs] = useState<AdminLogsResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [paused, setPaused] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [detail, setDetail] = useState<AdminLogLevel | null>(null);
  const [notify, notice] = useNotify();

  const load = useCallback(async () => {
    try {
      const { data } = await adminApi.getLogs({
        level: filter.length ? filter : undefined,
        limit: LIMIT,
        offset: 0,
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

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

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
        <ChipSelect label="Show only" options={FILTERS} value={filter} onChange={setFilter} />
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
          <Button variant="secondary" onClick={() => void refresh()} disabled={refreshing}>
            <LuRefreshCw aria-hidden="true" />
            Refresh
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
            <p className={ui.empty}>Nothing here.</p>
          ) : (
            <ol className={`${ui.rows} ${styles.list}`}>
              {logs.entries.map((entry, i) => (
                <LogRow key={`${entry.timestamp}-${i}`} entry={entry} />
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
      {notice}
    </div>
  );
}

function LogRow({ entry }: { entry: AdminLogEntry }) {
  const level = LEVELS[entry.level] ?? { label: entry.level };
  const { request, error } = entry;
  const requestLine = request && [request.method, request.path, request.ip].filter(Boolean).join(' ');

  return (
    <li className={styles.entry}>
      <time dateTime={entry.timestamp}>{formatTime(entry.timestamp)}</time>
      <span className={level.className ?? styles.level}>{level.label}</span>
      <span className={styles.message}>{entry.message}</span>
      {(requestLine || error) && (
        <pre className={styles.details}>
          {[requestLine, error?.message].filter(Boolean).join('\n')}
        </pre>
      )}
    </li>
  );
}

export default AdminLogs;
