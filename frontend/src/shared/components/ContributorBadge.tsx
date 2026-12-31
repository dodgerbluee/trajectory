import { LuCoffee } from 'react-icons/lu';
import { usePreferences } from '@/contexts/PreferencesContext';
import ui from '@shared/styles/ui.module.css';
import styles from './ContributorBadge.module.css';

/** For people who entered the thank-you code. Shows nothing for anyone else. */
function ContributorBadge() {
  const { contributor, accent } = usePreferences();
  if (!contributor) return null;
  return (
    // Menus turn everything in them gray, so it asks for the accent itself
    <span className={`${ui.badge} ${styles.badge}`} data-accent-color={accent}>
      <LuCoffee aria-hidden="true" />
      Contributor
    </span>
  );
}

export default ContributorBadge;
