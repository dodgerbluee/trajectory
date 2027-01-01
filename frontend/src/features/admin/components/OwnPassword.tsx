import { useEffect, useRef } from 'react';
import PasswordField from '@shared/components/PasswordField';
import { useCanConfirm } from '../hooks/useCanConfirm';
import styles from './AdminUsers.module.css';

interface OwnPasswordProps {
  /** What it is for, such as "set someone’s password". */
  purpose: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  /** Among setting rows, which have no space between them. */
  inRows?: boolean;
  /** Part of the form when it opens, so the form should still open at its top. */
  fromStart?: boolean;
}

/** Asks for your own password in a form, or says what to do if you have none. Scrolls into view when it appears. */
function OwnPassword({ purpose, value, onChange, error, inRows = false, fromStart = false }: OwnPasswordProps) {
  const canConfirm = useCanConfirm();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (fromStart && !error) return;
    root.current?.scrollIntoView?.({ block: 'nearest' });
  }, [canConfirm, error, fromStart]);

  return (
    <div ref={root} className={inRows ? styles.proof : undefined}>
      {canConfirm ? (
        <PasswordField
          label="Your current password"
          hint={`Needed to ${purpose}`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          error={error}
          autoComplete="current-password"
        />
      ) : (
        <p role="alert">
          You need your own password to {purpose}, and you have none. Another administrator can set one for you, or run the
          reset-password command on the server.
        </p>
      )}
    </div>
  );
}

export default OwnPassword;
