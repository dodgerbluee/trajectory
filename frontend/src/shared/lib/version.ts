/** Set when the image is built: a release ("1.2.1") or a dev tag ("dev-20261229-5c0eec3"). */
export function formatVersion(raw: string | undefined): string {
  if (!raw) return 'local build';
  return /^\d/.test(raw) ? `v${raw}` : raw;
}

export const APP_VERSION = formatVersion(import.meta.env.VITE_APP_VERSION);

export const REPO_URL = 'https://github.com/trajectoryapp/trajectory';

/** A release has its own page. Dev and local builds get the list of releases. */
export function releaseUrl(version: string): string {
  return version.startsWith('v') ? `${REPO_URL}/releases/tag/${version}` : `${REPO_URL}/releases`;
}
