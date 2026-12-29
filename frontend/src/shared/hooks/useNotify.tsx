import { useCallback, useState } from 'react';
import Notification from '../components/Notification';

interface Notice {
  message: string;
  type: 'success' | 'error' | 'info';
}

export type Notify = (message: string, type?: Notice['type']) => void;

/** A short message in the corner. Render the second value anywhere in the page. */
export function useNotify(): [Notify, JSX.Element | null] {
  const [notice, setNotice] = useState<(Notice & { id: number }) | null>(null);
  const close = useCallback(() => setNotice(null), []);
  const notify = useCallback<Notify>((message, type = 'success') => {
    setNotice((prev) => ({ message, type, id: (prev?.id ?? 0) + 1 }));
  }, []);

  return [
    notify,
    notice && (
      <Notification
        key={notice.id}
        message={notice.message}
        type={notice.type}
        onClose={close}
        duration={notice.type === 'error' ? 6000 : 3000}
      />
    ),
  ];
}
