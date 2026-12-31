import { useEffect, useState } from 'react';
import { LuDownload } from 'react-icons/lu';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import Button from '@shared/components/Button';
import SettingRow from '@shared/components/SettingRow';
import { useNotify } from '@shared/hooks';
import ContributorRow from '../../components/ContributorRow';
import DeleteAccountDialog from '../../components/DeleteAccountDialog';
import { useExport } from '../../hooks/useExport';

/** How signing in again ended, as the server puts it in the address. */
const CONFIRM_PROBLEMS: Record<string, string> = {
  used: 'That is not the login this account belongs to, so nothing was deleted.',
  cancelled: 'Signing in was cancelled, so nothing was deleted.',
  untimed:
    'Your sign-in service doesn’t say when you signed in, so nothing was deleted. Ask your administrator to set a password for you, then use that.',
  failed: 'Could not confirm that it is you, so nothing was deleted. Please try again.',
};

function DataTab() {
  const { user } = useAuth();
  const [notify, notice] = useNotify();
  const { canExport, exporting, exportRecords } = useExport(notify);
  const [params, setParams] = useSearchParams();
  const [deleting, setDeleting] = useState(false);

  // Back from signing in again, which is how someone without a password shows that the account is theirs
  const result = params.get('sso');
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    if (!result) return;
    setConfirmed(result === 'confirmed');
    if (result === 'confirmed') setDeleting(true);
    else notify(CONFIRM_PROBLEMS[result] ?? CONFIRM_PROBLEMS.failed, 'error');
    setParams({}, { replace: true });
  }, [result, notify, setParams]);

  return (
    <>
      <SettingRow
        title="Export"
        detail={
          canExport
            ? 'A ZIP with your records, a readable report and attachments. Still in beta, so check that it has everything before you rely on it.'
            : 'Only parents and owners can export a family’s records'
        }
      >
        {canExport && (
          <Button variant="secondary" onClick={() => void exportRecords()} disabled={exporting}>
            <LuDownload aria-hidden="true" />
            {exporting ? 'Preparing…' : 'Export records'}
          </Button>
        )}
      </SettingRow>
      <SettingRow title="Delete account" detail="Deletes your account, and every family nobody else is in">
        <Button variant="secondary" onClick={() => setDeleting(true)}>
          Delete account
        </Button>
      </SettingRow>
      <SettingRow title="Support Trajectory" detail="If you find it useful, you can buy me a coffee.">
        <a href="https://www.buymeacoffee.com/dodgerbluel" target="_blank" rel="noopener noreferrer">
          <img src="/buy-me-a-coffee.png" alt="Buy me a coffee" height={40} style={{ display: 'block' }} />
        </a>
      </SettingRow>
      <ContributorRow notify={notify} />
      {deleting && user && (
        <DeleteAccountDialog user={user} confirmed={confirmed} notify={notify} onClose={() => setDeleting(false)} />
      )}
      {notice}
    </>
  );
}

export default DataTab;
