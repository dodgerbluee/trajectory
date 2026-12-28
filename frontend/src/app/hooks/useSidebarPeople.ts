import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { illnessesApi, peopleApi } from '@lib/api-client';
import type { Person } from '@shared/types/api';

/** People for the sidebar, oldest first, and which of them are sick right now. */
export function useSidebarPeople() {
  const { pathname } = useLocation();
  const [people, setPeople] = useState<Person[]>([]);
  const [sickIds, setSickIds] = useState<Set<number>>(new Set());

  // Refetched on navigation: adding, editing or moving a person all end in one.
  useEffect(() => {
    let cancelled = false;
    Promise.all([peopleApi.getAll(), illnessesApi.getAll({ limit: 100 })])
      .then(([peopleRes, illnessesRes]) => {
        if (cancelled) return;
        setPeople(
          [...peopleRes.data].sort(
            (a, b) => new Date(a.date_of_birth).getTime() - new Date(b.date_of_birth).getTime()
          )
        );
        setSickIds(new Set(illnessesRes.data.filter((i) => !i.end_date).map((i) => i.person_id)));
      })
      .catch(() => {
        // The page itself reports load errors; the sidebar keeps what it had.
      });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  return { people, sickIds };
}
