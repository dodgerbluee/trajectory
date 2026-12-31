import { Link } from 'react-router-dom';
import { DropdownMenu } from '@radix-ui/themes';
import { LuPaperclip, LuRuler, LuThermometer } from 'react-icons/lu';
import Button, { LinkButton } from '@shared/components/Button';
import type { Person } from '@shared/types/api';
import styles from './HomeCards.module.css';

/** Phones only: what the + button doesn't cover. */
function Shortcuts({ people }: { people: Person[] }) {
  const fileLabel = (
    <>
      <LuPaperclip aria-hidden="true" />
      Vaccine file
    </>
  );
  const filesOf = (person: Person) => `/people/${person.id}?tab=vaccines`;

  return (
    <div className={styles.shortcuts} role="group" aria-label="Shortcuts">
      <LinkButton variant="secondary" to="/illnesses/new">
        <LuThermometer aria-hidden="true" />
        Illness
      </LinkButton>
      <LinkButton variant="secondary" to="/visits/new?type=wellness">
        <LuRuler aria-hidden="true" />
        Measure
      </LinkButton>
      {people.length === 1 ? (
        <LinkButton variant="secondary" to={filesOf(people[0])}>
          {fileLabel}
        </LinkButton>
      ) : people.length > 1 ? (
        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            <Button variant="secondary">{fileLabel}</Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="end">
            {people.map((p) => (
              <DropdownMenu.Item key={p.id} asChild>
                <Link to={filesOf(p)}>{p.name}</Link>
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      ) : null}
    </div>
  );
}

export default Shortcuts;
