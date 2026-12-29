/**
 * The server shows an invite's token once, when it is created. Keep it for this
 * browser session so the link can be copied again.
 */
import type { Notify } from '@shared/hooks';

const KEY = 'trajectory_invite_tokens';

function read(): Record<string, string> {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
}

export const inviteToken = (inviteId: number): string | undefined => read()[inviteId];

export function rememberInviteToken(inviteId: number, token: string) {
  sessionStorage.setItem(KEY, JSON.stringify({ ...read(), [inviteId]: token }));
}

export function forgetInviteToken(inviteId: number) {
  const tokens = read();
  delete tokens[inviteId];
  sessionStorage.setItem(KEY, JSON.stringify(tokens));
}

export const inviteLink = (token: string) =>
  `${window.location.origin}/invite?token=${encodeURIComponent(token)}`;

export async function copyInviteLink(token: string, notify: Notify) {
  try {
    await navigator.clipboard.writeText(inviteLink(token));
    notify('Invite link copied');
  } catch {
    // The clipboard only works over HTTPS
    notify('Could not copy. Select the link and copy it yourself.', 'error');
  }
}
