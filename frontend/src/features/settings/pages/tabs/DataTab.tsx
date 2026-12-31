import { useState } from 'react';
import { LuDownload } from 'react-icons/lu';
import { useAuth } from '@/contexts/AuthContext';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import Button from '@shared/components/Button';
import SettingRow from '@shared/components/SettingRow';
import { useNotify } from '@shared/hooks';
import { downloadExport, errorMessage } from '@lib/api';
import { saveFile } from '@lib/save-file';
import DeleteAccountDialog from '../../components/DeleteAccountDialog';

function DataTab() {
  const { user } = useAuth();
  const { canEdit } = useFamilyPermissions();
  const [notify, notice] = useNotify();
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const exportData = async () => {
    setExporting(true);
    try {
      const { blob, filename } = await downloadExport();
      saveFile(blob, filename);
      notify('Export downloaded');
    } catch (err) {
      notify(errorMessage(err, 'Export failed'), 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <SettingRow
        title="Export"
        detail={
          canEdit
            ? 'A ZIP with your records, a readable report and attachments. Still in beta, so check that it has everything before you rely on it.'
            : 'Only parents and owners can export records'
        }
      >
        {canEdit && (
          <Button variant="secondary" onClick={exportData} disabled={exporting}>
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
      {deleting && user && <DeleteAccountDialog user={user} onClose={() => setDeleting(false)} />}
      {notice}
    </>
  );
}

export default DataTab;
