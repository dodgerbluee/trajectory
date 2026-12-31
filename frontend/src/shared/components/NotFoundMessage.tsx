import type { ReactNode } from 'react';
import ui from '../styles/ui.module.css';
import { LinkButton } from './Button';
import PageHeader from './PageHeader';

/** For something that doesn't exist, where trying again wouldn't help. */
function NotFoundMessage({ children }: { children: ReactNode }) {
  return (
    <div className={ui.page}>
      <PageHeader title="Not found" subtitle={children} />
      <div>
        <LinkButton to="/">Go home</LinkButton>
      </div>
    </div>
  );
}

export default NotFoundMessage;
