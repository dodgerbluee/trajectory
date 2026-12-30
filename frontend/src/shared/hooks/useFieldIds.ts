import { useId } from 'react';

/** Ties an input to its label and to the error or hint below it. */
export function useFieldIds(ownId: string | undefined, { error, hint }: { error?: string; hint?: string }) {
  const generatedId = useId();
  const id = ownId ?? generatedId;
  const messageId = `${id}-message`;
  return {
    group: { labelFor: id, messageId },
    input: {
      id,
      'aria-invalid': error ? true : undefined,
      'aria-describedby': error || hint ? messageId : undefined,
    },
  };
}
