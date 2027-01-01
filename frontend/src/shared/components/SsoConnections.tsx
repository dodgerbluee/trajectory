import type { ReactNode } from 'react';
import { formatDateTime } from '@lib/date-utils';
import type { SsoConnection } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';
import Button from './Button';
import styles from './SsoConnections.module.css';

interface SsoConnectionsProps {
  /** Under the heading. */
  detail: string;
  connections: SsoConnection[];
  /** False when they could not get in afterwards. Say why in `detail`. */
  canDisconnect: boolean;
  onDisconnect: (connection: SsoConnection) => void;
  /** Under the table. */
  children?: ReactNode;
}

/**
 * The single sign-on providers someone has connected, in Settings and in Admin. On phones each row
 * stacks. The roles keep it a table for screen readers there, which `display: block` would undo.
 */
function SsoConnections({ detail, connections, canDisconnect, onDisconnect, children }: SsoConnectionsProps) {
  return (
    <section className={styles.root}>
      <h2 className={styles.heading}>Single sign-on</h2>
      <p className={styles.detail}>{detail}</p>
      {connections.length === 0 ? (
        <p className={ui.empty}>You have not connected any yet.</p>
      ) : (
        <table role="table" aria-label="Single sign-on" className={styles.table}>
          <thead role="rowgroup">
            <tr role="row">
              <th role="columnheader">Provider</th>
              <th role="columnheader">Connected</th>
              <th role="columnheader">Last used</th>
              <th role="columnheader">
                <span className={ui.srOnly}>Disconnect</span>
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {connections.map((connection) => (
              <tr role="row" key={connection.id}>
                <td role="cell" data-label="Provider" className={styles.provider}>
                  <span>
                    {connection.displayName}
                    {!connection.enabled && <span className={ui.badge}>Off</span>}
                  </span>
                </td>
                <td role="cell" data-label="Connected">
                  {connection.connectedAt ? formatDateTime(connection.connectedAt) : 'Before this was recorded'}
                </td>
                <td role="cell" data-label="Last used">
                  {connection.lastUsedAt ? formatDateTime(connection.lastUsedAt) : 'Not yet'}
                </td>
                <td role="cell" className={styles.action}>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={!canDisconnect}
                    onClick={() => onDisconnect(connection)}
                    aria-label={`Disconnect ${connection.displayName}`}
                  >
                    Disconnect
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {children}
    </section>
  );
}

export default SsoConnections;
