import { Outlet } from 'react-router-dom';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useLeaveForm } from '../hooks/useLeaveForm';
import { EditorState } from './EditorNotice';

/** Around the forms that add or change records. The server refuses read-only members too; this says so before they fill one in. */
function EditorRoute() {
  const { canEdit } = useFamilyPermissions();
  const leave = useLeaveForm('/');
  if (canEdit) return <Outlet />;
  return <EditorState title="You can only view records" onClose={leave} loading={false} error={null} onRetry={leave} />;
}

export default EditorRoute;
