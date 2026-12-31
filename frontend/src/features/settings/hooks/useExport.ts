import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import type { Notify } from '@shared/hooks';
import { useKeepPage } from '@shared/hooks/useKeepPage';
import { downloadExport, errorMessage } from '@lib/api';
import { saveFile } from '@lib/save-file';

/** Downloads the records someone may take along: their own, and those of families they can edit. */
export function useExport(notify: Notify) {
  const { user } = useAuth();
  const { canEdit } = useFamilyPermissions();
  const [exporting, setExporting] = useState(false);
  useKeepPage(exporting);

  const exportRecords = async () => {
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
  return { canExport: canEdit || !!user?.hasSelfRecord, exporting, exportRecords };
}
