import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import type { Notify } from './useNotify';

/** Shows what went wrong on the way here, passed as `state: { problem }` when navigating. */
export function useArrivalProblem(notify: Notify): void {
  const problem = (useLocation().state as { problem?: string } | null)?.problem;
  useEffect(() => {
    if (problem) notify(problem, 'error');
  }, [problem, notify]);
}
