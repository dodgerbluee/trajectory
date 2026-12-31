import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DropdownMenu, IconButton } from '@radix-ui/themes';
import { LuEllipsis, LuPlus } from 'react-icons/lu';
import { useAuth } from '@/contexts/AuthContext';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { PersonAvatar } from '@features/people/components';
import Button from '@shared/components/Button';
import ConfirmDialog from '@shared/components/ConfirmDialog';
import Dialog from '@shared/components/Dialog';
import FormField from '@shared/components/FormField';
import InitialAvatar from '@shared/components/InitialAvatar';
import type { Notify } from '@shared/hooks';
import { errorMessage, familiesApi, peopleApi } from '@lib/api';
import { formatAgeLong, formatDay, toDayKey } from '@lib/health';
import type { FamilyMember, FamilyRole, Person } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';
import { canManage, type FamilyDetails } from '../hooks/useFamilies';
import { copyInviteLink, forgetInviteToken, inviteToken } from '../inviteLinks';
import { ROLES } from '../roles';
import InviteDialog from './InviteDialog';
import styles from './FamilySection.module.css';

type Open =
  | { kind: 'invite' | 'rename' | 'delete' | 'leave' }
  | { kind: 'deletePerson'; person: Person }
  | { kind: 'move'; person: Person; to: FamilyDetails }
  | { kind: 'removeMember'; member: FamilyMember }
  | null;

interface FamilySectionProps {
  family: FamilyDetails;
  people: Person[];
  /** Other families this user can move people into. */
  moveTargets: FamilyDetails[];
  isFirst: boolean;
  notify: Notify;
  onChanged: () => Promise<unknown>;
}

function FamilySection({ family, people, moveTargets, isFirst, notify, onChanged }: FamilySectionProps) {
  const { user } = useAuth();
  const { canEditDetails, refreshPermissions } = useFamilyPermissions();
  const [open, setOpen] = useState<Open>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(family.name);
  const isOwner = family.role === 'owner';
  const manages = canManage(family);
  const close = () => setOpen(null);

  const run = async (action: () => Promise<unknown>, done: string, failed: string) => {
    setBusy(true);
    try {
      await action();
      notify(done);
      close();
      await onChanged();
    } catch (err) {
      notify(errorMessage(err, failed), 'error');
    } finally {
      setBusy(false);
    }
  };

  const changeRole = (member: FamilyMember, role: 'parent' | 'read_only') =>
    run(
      async () => {
        await familiesApi.updateMemberRole(family.id, member.user_id, role);
        if (member.user_id === user?.id) await refreshPermissions();
      },
      `${member.username} is now ${ROLES[role].label.toLowerCase()}`,
      'Could not change the role'
    );

  const rename = () =>
    run(() => familiesApi.rename(family.id, name.trim()), 'Family renamed', 'Could not rename the family');

  return (
    <section className={styles.root} aria-labelledby={`family-${family.id}`}>
      <div className={styles.head}>
        <h2 id={`family-${family.id}`}>{family.name}</h2>
        {manages && (
          <Button variant="secondary" onClick={() => setOpen({ kind: 'invite' })}>
            <LuPlus aria-hidden="true" />
            Invite someone
          </Button>
        )}
        <Menu label={`More for ${family.name}`}>
          {isOwner ? (
            <>
              <DropdownMenu.Item
                onSelect={() => {
                  setName(family.name);
                  setOpen({ kind: 'rename' });
                }}
              >
                Rename
              </DropdownMenu.Item>
              <DropdownMenu.Item color="red" onSelect={() => setOpen({ kind: 'delete' })}>
                Delete family
              </DropdownMenu.Item>
            </>
          ) : (
            <DropdownMenu.Item color="red" onSelect={() => setOpen({ kind: 'leave' })}>
              Leave family
            </DropdownMenu.Item>
          )}
        </Menu>
      </div>

      <ul className={styles.people}>
        {people.map((person) => {
          const face = (
            <>
              <PersonAvatar avatar={person.avatar} gender={person.gender} alt="" className={ui.avatarLg} />
              {person.name}
              <span className={`${ui.muted} ${ui.small}`}>{formatAgeLong(person.date_of_birth)}</span>
            </>
          );
          return (
            <li key={person.id}>
              {manages ? (
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger>
                    <button type="button" className={styles.person}>
                      {face}
                    </button>
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Content variant="soft" align="center">
                    <DropdownMenu.Item asChild>
                      <Link to={`/people/${person.id}`}>Open</Link>
                    </DropdownMenu.Item>
                    {canEditDetails(person) && (
                      <DropdownMenu.Item asChild>
                        <Link to={`/people/${person.id}/edit`}>Edit</Link>
                      </DropdownMenu.Item>
                    )}
                    {/* The owner can move people out, except adults with an account: they move their own record. */}
                    {(person.user_id == null ? isOwner : person.user_id === user?.id) &&
                      moveTargets.map((to) => (
                        <DropdownMenu.Item key={to.id} onSelect={() => setOpen({ kind: 'move', person, to })}>
                          Move to {to.name}
                        </DropdownMenu.Item>
                      ))}
                    {(person.user_id == null ? isOwner : person.user_id === user?.id) && (
                      <>
                        <DropdownMenu.Separator />
                        <DropdownMenu.Item color="red" onSelect={() => setOpen({ kind: 'deletePerson', person })}>
                          Delete
                        </DropdownMenu.Item>
                      </>
                    )}
                  </DropdownMenu.Content>
                </DropdownMenu.Root>
              ) : (
                <Link to={`/people/${person.id}`} className={styles.person}>
                  {face}
                </Link>
              )}
            </li>
          );
        })}
        {manages && (
          <li>
            <Link
              to="/people/new"
              state={{ familyId: family.id }}
              className={styles.person}
              aria-label={`Add a person to ${family.name}`}
              data-onboarding={isFirst ? 'add-child' : undefined}
            >
              <span className={styles.add}>
                <LuPlus aria-hidden="true" />
              </span>
              Add
            </Link>
          </li>
        )}
        {!manages && people.length === 0 && <li className={ui.muted}>No one here yet.</li>}
      </ul>

      <ul className={ui.rows}>
        {family.members.map((member) => {
          const isYou = member.user_id === user?.id;
          const editable = manages && member.role !== 'owner';
          const role = ROLES[member.role as FamilyRole];
          return (
            <li key={member.user_id} className={ui.row}>
              <InitialAvatar name={member.username} />
              <span className={ui.rowText}>
                <span className={ui.rowTitle}>
                  {member.username}
                  {isYou && <span className={ui.muted}> (you)</span>}
                </span>
                {member.email && <span className={ui.rowSub}>{member.email}</span>}
                <span className={ui.rowSub}>{role?.detail}</span>
              </span>
              <span className={ui.badge}>{role?.label ?? member.role}</span>
              {editable && (
                <Menu label={`Change ${member.username}`} disabled={busy}>
                  {(['parent', 'read_only'] as const)
                    .filter((r) => r !== member.role)
                    .map((r) => (
                      <DropdownMenu.Item key={r} onSelect={() => void changeRole(member, r)}>
                        Make {ROLES[r].label.toLowerCase()}
                      </DropdownMenu.Item>
                    ))}
                  {!isYou && (
                    <DropdownMenu.Item color="red" onSelect={() => setOpen({ kind: 'removeMember', member })}>
                      Remove from family
                    </DropdownMenu.Item>
                  )}
                </Menu>
              )}
            </li>
          );
        })}
        {family.invites.map((invite) => {
          const token = inviteToken(invite.id);
          return (
            <li key={invite.id} className={ui.row}>
              <span className={styles.pending} aria-hidden="true" />
              <span className={ui.rowText}>
                <span className={ui.rowTitle}>Invite not used yet</span>
                <span className={ui.rowSub}>
                  {ROLES[invite.role as FamilyRole]?.label}, expires{' '}
                  {formatDay(toDayKey(new Date(invite.expires_at)))}
                </span>
              </span>
              {token && (
                <Button variant="secondary" onClick={() => void copyInviteLink(token, notify)}>
                  Copy link
                </Button>
              )}
              <Button
                variant="danger"
                disabled={busy}
                onClick={() =>
                  void run(
                    async () => {
                      await familiesApi.revokeInvite(family.id, invite.id);
                      forgetInviteToken(invite.id);
                    },
                    'Invite cancelled',
                    'Could not cancel the invite'
                  )
                }
              >
                Cancel invite
              </Button>
            </li>
          );
        })}
      </ul>

      {open?.kind === 'invite' && (
        <InviteDialog family={family} notify={notify} onCreated={() => void onChanged()} onClose={close} />
      )}
      {open?.kind === 'rename' && (
        <Dialog
          title="Rename family"
          onClose={close}
          busy={busy}
          actions={
            <>
              <Button variant="secondary" onClick={close} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" form="rename-family" disabled={busy || !name.trim() || name.trim() === family.name}>
                {busy ? 'Saving…' : 'Rename'}
              </Button>
            </>
          }
        >
          <form
            id="rename-family"
            onSubmit={(e) => {
              e.preventDefault();
              void rename();
            }}
          >
            <FormField label="Family name" type="text" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </form>
        </Dialog>
      )}
      {open?.kind === 'delete' && (
        <ConfirmDialog
          title={`Delete ${family.name}?`}
          confirmLabel="Delete family"
          busyLabel="Deleting…"
          danger
          busy={busy}
          phrase={`delete ${family.name}`}
          onCancel={close}
          onConfirm={() =>
            void run(() => familiesApi.delete(family.id), 'Family deleted', 'Could not delete the family')
          }
        >
          Everyone in it loses access to the family and its records. This can’t be undone.
        </ConfirmDialog>
      )}
      {open?.kind === 'leave' && (
        <ConfirmDialog
          title={`Leave ${family.name}?`}
          confirmLabel="Leave family"
          busyLabel="Leaving…"
          danger
          busy={busy}
          onCancel={close}
          onConfirm={() =>
            user &&
            void run(() => familiesApi.removeMember(family.id, user.id), `You left ${family.name}`, 'Could not leave the family')
          }
        >
          You lose access to its people and records. To come back, someone has to invite you again.
        </ConfirmDialog>
      )}
      {open?.kind === 'removeMember' && (
        <ConfirmDialog
          title={`Remove ${open.member.username}?`}
          confirmLabel="Remove"
          danger
          busy={busy}
          onCancel={close}
          onConfirm={() =>
            void run(
              () => familiesApi.removeMember(family.id, open.member.user_id),
              `${open.member.username} was removed`,
              'Could not remove them'
            )
          }
        >
          They can no longer see anything in {family.name}.
        </ConfirmDialog>
      )}
      {open?.kind === 'deletePerson' && (
        <ConfirmDialog
          title={`Delete ${open.person.name}?`}
          confirmLabel="Delete"
          busyLabel="Deleting…"
          danger
          busy={busy}
          phrase={`delete ${open.person.name}`}
          onCancel={close}
          onConfirm={() =>
            void run(
              () => peopleApi.delete(open.person.id),
              `${open.person.name} was deleted`,
              'Could not delete them'
            )
          }
        >
          All of {open.person.name}’s visits, illnesses and documents are deleted too. This can’t be undone.
        </ConfirmDialog>
      )}
      {open?.kind === 'move' && (
        <ConfirmDialog
          title={`Move ${open.person.name} to ${open.to.name}?`}
          confirmLabel="Move"
          busyLabel="Moving…"
          busy={busy}
          onCancel={close}
          onConfirm={() =>
            void run(
              () => peopleApi.update(open.person.id, { family_id: open.to.id }),
              `${open.person.name} moved to ${open.to.name}`,
              'Could not move them'
            )
          }
        >
          People in {family.name} lose access to {open.person.name}’s records, and people in {open.to.name}{' '}
          can see them. You can move them back at any time.
        </ConfirmDialog>
      )}
    </section>
  );
}

function Menu({ label, disabled, children }: { label: string; disabled?: boolean; children: React.ReactNode }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <IconButton variant="ghost" color="gray" highContrast size="3" aria-label={label} disabled={disabled}>
          <LuEllipsis aria-hidden="true" />
        </IconButton>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content variant="soft" align="end">
        {children}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}

export default FamilySection;
