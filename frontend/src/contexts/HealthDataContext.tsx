/**
 * People, visits and illnesses, loaded once and shared by the sidebar and the
 * main pages so moving between them is instant. Refetched quietly on every
 * navigation, because adding or editing anything ends in one.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { ApiClientError, illnessesApi, peopleApi, visitsApi } from '@lib/api-client';
import { byDateDesc, isSickNow } from '@lib/health';
import type { Illness, Person, Visit } from '@shared/types/api';

const EVERYTHING = 5000;

interface HealthData {
  /** Children oldest first, then adults. */
  people: Person[];
  /** Newest first. */
  visits: Visit[];
  /** Newest first. */
  illnesses: Illness[];
  sickIds: Set<number>;
  /** True only until the first load finishes. */
  loading: boolean;
  /** Set only when there is nothing to show. */
  error: string | null;
  reload: () => Promise<void>;
}

const HealthDataContext = createContext<HealthData | null>(null);

const ADULT_MS = 18 * 365.25 * 86_400_000;

function orderPeople(people: Person[]): Person[] {
  const born = (p: Person) => new Date(p.date_of_birth).getTime();
  const isAdult = (p: Person) => Date.now() - born(p) >= ADULT_MS;
  return [...people].sort((a, b) => Number(isAdult(a)) - Number(isAdult(b)) || born(a) - born(b));
}

export function HealthDataProvider({ children }: { children: ReactNode }) {
  const { key } = useLocation();
  const [data, setData] = useState<Pick<HealthData, 'people' | 'visits' | 'illnesses'> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latestRequest = useRef(0);

  const reload = useCallback(async () => {
    const request = ++latestRequest.current;
    try {
      const [people, visits, illnesses] = await Promise.all([
        peopleApi.getAll(),
        visitsApi.getAll({ limit: EVERYTHING }),
        illnessesApi.getAll({ limit: EVERYTHING }),
      ]);
      if (request !== latestRequest.current) return;
      setData({
        people: orderPeople(people.data),
        visits: [...visits.data].sort(byDateDesc),
        illnesses: [...illnesses.data].sort((a, b) => b.start_date.localeCompare(a.start_date)),
      });
      setError(null);
    } catch (err) {
      if (request !== latestRequest.current) return;
      setError(err instanceof ApiClientError ? err.message : 'Could not load your records');
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, key]);

  const value = useMemo<HealthData>(
    () => ({
      people: data?.people ?? [],
      visits: data?.visits ?? [],
      illnesses: data?.illnesses ?? [],
      sickIds: new Set(data?.illnesses.filter(isSickNow).map((i) => i.person_id)),
      loading: !data && !error,
      error: data ? null : error,
      reload,
    }),
    [data, error, reload]
  );

  return <HealthDataContext.Provider value={value}>{children}</HealthDataContext.Provider>;
}

export function useHealthData(): HealthData {
  const value = useContext(HealthDataContext);
  if (!value) throw new Error('useHealthData must be used within HealthDataProvider');
  return value;
}
