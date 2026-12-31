import { plural } from '@lib/health';
import type { Deletion } from '@shared/types/api';
import styles from './DeletionPlan.module.css';

/** What deleting an account takes along, and what stays. */
function DeletionPlan({ plan, own }: { plan: Deletion; own: boolean }) {
  const [whose, they] = own ? ['Your', 'you'] : ['Their', 'they'];
  const gone = plan.families.map((f) => `${f.name} (${f.people === 1 ? '1 person' : `${f.people} people`})`);
  return (
    <ul className={styles.list}>
      {plan.stuck.length > 0 && (
        <li>
          {plan.stuck.map((f) => f.name).join(', ')} would have no owner. Make one of its members a parent, or remove
          them, first.
        </li>
      )}
      {gone.length > 0 && (
        <li>
          <b>{plural(gone.length, 'family', 'families')} deleted for good:</b> {gone.join(', ')}, with every visit, illness and
          file in {gone.length === 1 ? 'it' : 'them'}. Nobody else is in {gone.length === 1 ? 'it' : 'them'}.
        </li>
      )}
      {plan.handedOver.map((f) => (
        <li key={f.id}>
          {f.name} stays, and {f.owner} becomes its owner.
        </li>
      ))}
      {plan.ownRecord && <li>{whose} own health record is deleted from the family that stays.</li>}
      <li>
        {whose} account is deleted, and {they} can no longer sign in.
      </li>
    </ul>
  );
}

export default DeletionPlan;
