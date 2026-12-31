import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { errorMessage, hasStatus, peopleApi, visitsApi } from '@lib/api';
import type { AuditHistoryEvent, Person, Visit, VisitAttachment } from '@shared/types/api';

/** One visit with its person, files and change history. No visit and no error means it doesn't exist. */
export function useVisitDetail(visitId: number) {
  const [visit, setVisit] = useState<Visit | null>(null);
  const [person, setPerson] = useState<Person | null>(null);
  const [attachments, setAttachments] = useState<VisitAttachment[]>([]);
  const [history, setHistory] = useState<AuditHistoryEvent[]>([]);
  const { key } = useLocation();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /** Files and history load on their own; the page still works without them. */
  const reloadFiles = useCallback(async () => {
    const [files, events] = await Promise.allSettled([
      visitsApi.getAttachments(visitId),
      visitsApi.getHistory(visitId),
    ]);
    if (files.status === 'fulfilled') setAttachments(files.value.data);
    if (events.status === 'fulfilled') setHistory(events.value.data ?? []);
  }, [visitId]);

  const reload = useCallback(async () => {
    setError(null);
    try {
      const { data } = await visitsApi.getById(visitId);
      const owner = await peopleApi.getById(data.person_id);
      setVisit(data);
      setPerson(owner.data);
      await reloadFiles();
    } catch (err) {
      if (hasStatus(err, 404)) setVisit(null);
      else setError(errorMessage(err, 'Could not load this visit'));
    } finally {
      setLoading(false);
    }
  }, [visitId, reloadFiles]);

  useEffect(() => {
    setVisit(null);
    setLoading(true);
  }, [visitId]);

  // Again after each navigation, quietly, because editing the visit ends in one
  useEffect(() => {
    void reload();
  }, [reload, key]);

  return { visit, person, attachments, history, loading, error: visit ? null : error, reload, reloadFiles };
}
