import { Navigate, useParams } from 'react-router-dom';
import NavTabs from '@shared/components/NavTabs';
import PageHeader from '@shared/components/PageHeader';
import ui from '@shared/styles/ui.module.css';
import AccountTab from './tabs/AccountTab';
import AppearanceTab from './tabs/AppearanceTab';
import DataTab from './tabs/DataTab';
import FamilyTab from './tabs/FamilyTab';

const TABS = [
  { id: 'family', label: 'Family', Tab: FamilyTab },
  { id: 'appearance', label: 'Appearance', Tab: AppearanceTab },
  { id: 'account', label: 'Account', Tab: AccountTab },
  { id: 'data', label: 'Your data', Tab: DataTab },
];

function SettingsPage() {
  const { tab } = useParams();
  const current = TABS.find((t) => t.id === tab);
  if (!current) return <Navigate to={`/settings/${TABS[0].id}`} replace />;

  return (
    <div className={ui.page}>
      <PageHeader title="Settings" />
      <NavTabs
        label="Settings"
        tabs={TABS.map((t) => ({ to: `/settings/${t.id}`, label: t.label }))}
      />
      <div className={ui.narrow}>
        <current.Tab />
      </div>
    </div>
  );
}

export default SettingsPage;
