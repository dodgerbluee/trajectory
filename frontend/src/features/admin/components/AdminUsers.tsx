import { useCallback, useEffect, useState } from 'react';
import { LuChevronRight } from 'react-icons/lu';
import ErrorMessage from '@shared/components/ErrorMessage';
import InitialAvatar from '@shared/components/InitialAvatar';
import LoadingSpinner from '@shared/components/LoadingSpinner';
import { useNotify } from '@shared/hooks';
import { adminUsersApi } from '@lib/api-client';
import { formatDateTime } from '@lib/date-utils';
import type { AdminUser } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';
import AdminUserDialog from './AdminUserDialog';
import styles from './AdminUsers.module.css';

function AdminUsers() {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const [notify, notice] = useNotify();

  const load = useCallback(() => {
    adminUsersApi
      .getAll()
      .then((res) => {
        setUsers(res.data);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);

  useEffect(load, [load]);

  if (failed && !users) return <ErrorMessage message="Could not load users" onRetry={load} />;
  if (!users) return <LoadingSpinner message="Loading users…" />;

  return (
    <>
      <ul className={ui.rows}>
        {users.map((u) => (
          <li key={u.id}>
            <button type="button" className={`${ui.row} ${styles.user}`} onClick={() => setOpenId(u.id)}>
              <InitialAvatar name={u.username || u.email} />
              <span className={ui.rowText}>
                <span className={ui.rowTitle}>{u.username || u.email}</span>
                <span className={ui.rowSub}>
                  {u.last_login_at ? `Last signed in ${formatDateTime(u.last_login_at)}` : 'Never signed in'}
                </span>
              </span>
              {u.is_instance_admin && <span className={ui.badge}>Administrator</span>}
              <LuChevronRight className={ui.muted} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {openId !== null && (
        <AdminUserDialog userId={openId} notify={notify} onChanged={load} onClose={() => setOpenId(null)} />
      )}
      {notice}
    </>
  );
}

export default AdminUsers;
