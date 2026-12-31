/**
 * Commands for whoever runs the server:
 *   node dist/cli.js migrate                     apply database migrations
 *   node dist/cli.js reset-password <username>   give an account a new password
 */

import 'dotenv/config';
import { closePool, testConnection } from './db/connection.js';
import { runMigrations } from './db/migrations.js';
import { isPasswordSignInOn } from './features/auth/service/oauth/index.js';
import { resetPassword } from './features/auth/service/reset-password.js';

const USAGE = 'Usage: node dist/cli.js migrate | reset-password <username>';

async function run([command, username]: string[]): Promise<void> {
  if (command === 'migrate') {
    await testConnection();
    await runMigrations();
  } else if (command === 'reset-password' && username) {
    const { password, disabled, admin } = await resetPassword(username);
    console.log(`New password for ${username}: ${password}`);
    console.log('They are signed out everywhere. Change it after signing in, in Settings > Account.');
    if (disabled) console.log('This account is disabled, so an administrator has to enable it first.');
    if (!admin && !isPasswordSignInOn()) {
      console.log('OAUTH_ALLOW_LOCAL_LOGIN is false, so only administrators can sign in with a password.');
    }
  } else {
    throw new Error(USAGE);
  }
}

try {
  await run(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await closePool();
}
