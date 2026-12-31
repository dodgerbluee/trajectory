/** Which release this is. The image build sets APP_VERSION; anything that is not a release number is "dev". */

export function releaseNumber(raw: string | undefined): string {
  return /^v?(\d+\.\d+\.\d+)$/.exec(raw?.trim() ?? '')?.[1] ?? 'dev';
}

export const VERSION = releaseNumber(process.env.APP_VERSION);
