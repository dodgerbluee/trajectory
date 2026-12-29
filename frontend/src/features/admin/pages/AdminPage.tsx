import { Navigate, Route, Routes } from 'react-router-dom';
import NavTabs from '@shared/components/NavTabs';
import PageHeader from '@shared/components/PageHeader';
import ui from '@shared/styles/ui.module.css';
import AdminLogs from '../components/AdminLogs';
import AdminSignIn from '../components/AdminSignIn';
import AdminUsers from '../components/AdminUsers';
import styles from './AdminPage.module.css';

function AdminPage() {
  return (
    <div className={ui.page}>
      <PageHeader title="Admin" />
      <NavTabs
        label="Admin"
        tabs={[
          { to: '/admin/users', label: 'Users' },
          { to: '/admin/sign-in', label: 'Sign-in' },
          { to: '/admin/logs', label: 'Logs' },
        ]}
      />
      <div className={styles.content}>
        <Routes>
          <Route path="users" element={<AdminUsers />} />
          <Route path="sign-in" element={<AdminSignIn />} />
          <Route path="logs" element={<AdminLogs />} />
          <Route path="*" element={<Navigate to="/admin/users" replace />} />
        </Routes>
      </div>
    </div>
  );
}

export default AdminPage;
