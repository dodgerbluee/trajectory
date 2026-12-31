import type { ReactNode } from 'react';
import Button from './Button';
import Dialog from './Dialog';
import ErrorMessage from './ErrorMessage';
import LoadingSpinner from './LoadingSpinner';

interface EditorNoticeProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/** In place of a form that can't be shown. */
function EditorNotice({ title, onClose, children }: EditorNoticeProps) {
  return (
    <Dialog
      title={title}
      onClose={onClose}
      actions={(close) => (
        <Button type="button" variant="secondary" onClick={close}>
          Close
        </Button>
      )}
    >
      {children}
    </Dialog>
  );
}

/** While the record to edit loads, or when it can't be loaded, found or changed. */
export function EditorState({
  title,
  onClose,
  loading,
  error,
  onRetry,
  missing,
}: Omit<EditorNoticeProps, 'children'> & {
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  /** What to say when it doesn't exist. Without it, the record is there but may only be read. */
  missing?: string;
}) {
  return (
    <EditorNotice title={title} onClose={onClose}>
      {loading ? (
        <LoadingSpinner message="Loading…" />
      ) : error ? (
        <ErrorMessage message={error} onRetry={onRetry} />
      ) : (
        <p>{missing ?? VIEW_ONLY}</p>
      )}
    </EditorNotice>
  );
}

const VIEW_ONLY =
  'You can only view these records. To add or change them, ask the family’s owner or a parent to give you the Parent role.';

export default EditorNotice;
