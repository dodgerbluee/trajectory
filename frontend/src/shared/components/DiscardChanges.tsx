import ConfirmDialog from './ConfirmDialog';

function DiscardChanges({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  return (
    <ConfirmDialog
      title="Discard changes?"
      confirmLabel="Discard changes"
      cancelLabel="Keep editing"
      danger
      onConfirm={onDiscard}
      onCancel={onKeep}
    >
      What you changed here will be lost.
    </ConfirmDialog>
  );
}

export default DiscardChanges;
