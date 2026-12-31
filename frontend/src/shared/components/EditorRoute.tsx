import { Outlet } from 'react-router-dom';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import ui from '../styles/ui.module.css';
import { LinkButton } from './Button';
import PageHeader from './PageHeader';

/** Around pages that add or change records. The server refuses read-only members too; this says so before they fill in a form. */
function EditorRoute() {
  const { canEdit } = useFamilyPermissions();
  return canEdit ? <Outlet /> : <ViewOnly />;
}

/** For pages that change one record, when it is in a family they can only view. */
export function ViewOnly() {
  return (
    <div className={ui.page}>
      <PageHeader
        title="You can only view records"
        subtitle="To add or change them, ask the family’s owner or a parent to give you the Parent role."
      />
      <div>
        <LinkButton to="/">Go home</LinkButton>
      </div>
    </div>
  );
}

export default EditorRoute;
