import { useCallback, useEffect, useState } from 'react';
import ConfirmDialog from '@shared/components/ConfirmDialog';
import { EditorState } from '@shared/components/EditorNotice';
import { errorMessage, oauthProvidersApi } from '@lib/api';
import type { OAuthProviderConfig, OAuthProviderRemoval } from '@shared/types/api';

interface RemoveProviderDialogProps {
  provider: OAuthProviderConfig;
  onClose: () => void;
  onRemoved: () => void;
}

function consequences({ connected, stranded }: OAuthProviderRemoval): string {
  if (connected === 0) return 'Nobody is connected to it. To pause it, turn it off in Edit.';
  const people =
    connected === 1
      ? '1 person is connected. Their connection is deleted, and they sign in'
      : `${connected} people are connected. Their connections are deleted, and they sign in`;
  const text = `${people} with their password or another provider. Their accounts stay. To pause it, turn it off in Edit.`;
  if (stranded === 0) return text;
  return `${text} ${stranded} of them ${stranded === 1 ? 'has' : 'have'} no other way to sign in. Set a password for them in Users first.`;
}

/** Asks before removing a provider, and says what that means for the people connected to it. */
function RemoveProviderDialog({ provider, onClose, onRemoved }: RemoveProviderDialogProps) {
  const [removal, setRemoval] = useState<OAuthProviderRemoval | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const title = `Remove ${provider.displayName}?`;

  const load = useCallback(() => {
    setFailed(null);
    oauthProvidersApi.getRemoval(provider.id).then(
      ({ data }) => setRemoval(data),
      (err) => setFailed(errorMessage(err, 'Could not check who is connected'))
    );
  }, [provider.id]);
  useEffect(load, [load]);

  if (!removal) return <EditorState title={title} onClose={onClose} loading={!failed} error={failed} onRetry={load} />;
  return (
    <ConfirmDialog
      title={title}
      confirmLabel="Remove provider"
      busyLabel="Removing…"
      danger
      failed="Could not remove it"
      onCancel={onClose}
      onConfirm={async () => {
        await oauthProvidersApi.remove(provider.id);
        onRemoved();
      }}
    >
      {consequences(removal)}
    </ConfirmDialog>
  );
}

export default RemoveProviderDialog;
