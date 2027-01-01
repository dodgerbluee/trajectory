import { useRef, useState } from 'react';
import { problemText } from '@lib/problems';
import { useFieldIds } from '@shared/hooks/useFieldIds';
import styles from './FamilySection.module.css';

interface FamilyNameProps {
  name: string;
  /** Resolves once `name` is the new one. */
  onSave: (name: string) => Promise<unknown>;
}

/** Its heading, to type over. Saves on Enter or on leaving it. Escape puts the name back. */
function FamilyName({ name, onSave }: FamilyNameProps) {
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const saving = useRef(false);
  const ids = useFieldIds(undefined, { error });

  const putBack = () => {
    setTyped(null);
    setError(undefined);
  };

  const save = async () => {
    if (typed === null || saving.current) return;
    const next = typed.trim();
    if (next === name) return putBack();
    if (!next) return setError('Enter a name for the family');
    saving.current = true;
    try {
      await onSave(next);
      setError(undefined);
      // Unless they typed on meanwhile
      setTyped((now) => (now === typed ? null : now));
    } catch (err) {
      setError(problemText(err, 'Could not rename the family'));
    } finally {
      saving.current = false;
    }
  };

  return (
    <div className={styles.name}>
      <h2 aria-label={name}>
        <input
          {...ids.input}
          type="text"
          className={`form-input ${styles.input}${error ? ' error' : ''}`}
          aria-label="Family name"
          value={typed ?? name}
          onChange={(e) => setTyped(e.target.value)}
          onBlur={() => void save()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void save();
            if (e.key === 'Escape') putBack();
          }}
        />
      </h2>
      {error && (
        <p id={ids.group.messageId} role="alert" className={styles.nameError}>
          {error}
        </p>
      )}
    </div>
  );
}

export default FamilyName;
