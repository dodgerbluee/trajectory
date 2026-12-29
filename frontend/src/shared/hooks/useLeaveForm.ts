import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/** Goes back to wherever the form was opened from, or to `fallback` if it was opened directly. */
export function useLeaveForm(fallback: string): () => void {
  const navigate = useNavigate();
  const { key } = useLocation();
  return useCallback(() => {
    // React Router gives the first page of a visit this key
    if (key === 'default') navigate(fallback, { replace: true });
    else navigate(-1);
  }, [key, navigate, fallback]);
}
