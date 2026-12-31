import { useCallback, useEffect, useState } from 'react';
import { LuChevronRight, LuPlus } from 'react-icons/lu';
import Button from '@shared/components/Button';
import ErrorMessage from '@shared/components/ErrorMessage';
import LoadingSpinner from '@shared/components/LoadingSpinner';
import UserAvatar from '@shared/components/UserAvatar';
import { useNotify } from '@shared/hooks';
import { adminUsersApi } from '@lib/api';
import { formatDateTime } from '@lib/date-utils';
import type { AdminUser } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';
import AdminUserDialog from './AdminUserDialog';
import styles from './AdminUsers.module.css';

function AdminUsers() {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<AdminUser | 'new' | null>(null);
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
      <div className={styles.head}>
        <h2>Users</h2>
        <Button onClick={() => setOpen('new')}>
          <LuPlus aria-hidden="true" />
          Add user
        </Button>
      </div>
      <ul className={ui.rows}>
        {users.map((u) => (
          <li key={u.id}>
            <button type="button" className={`${ui.row} ${styles.user}`} onClick={() => setOpen(u)}>
              <UserAvatar name={u.display_name || u.username} avatar={u.avatar} />
              <span className={ui.rowText}>
                <span className={styles.name}>
                  <span className={ui.rowTitle}>{u.display_name || u.username}</span>
                  {u.is_instance_admin && <span className={ui.badge}>Instance admin</span>}
                  {u.disabled && <span className={`${ui.badge} ${ui.badgeSick}`}>Disabled</span>}
                </span>
                {u.display_name && <span className={ui.rowSub}>{u.username}</span>}
                <span className={ui.rowSub}>
                  {u.last_login_at ? `Last signed in ${formatDateTime(u.last_login_at)}` : 'Never signed in'}
                </span>
              </span>
              <LuChevronRight className={ui.muted} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <AdminUserDialog
          user={open === 'new' ? null : open}
          notify={notify}
          onChanged={load}
          onClose={() => setOpen(null)}
        />
      )}
      {notice}
    </>
  );
}

export default AdminUsers;
