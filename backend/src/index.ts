/**
 * Backend entry point. Starts in this order and exits on the first failure:
 * settings, database, migrations, SSO providers, HTTP server.
 */

import 'dotenv/config';
import { createApp } from './app.js';
import { testConnection, closePool } from './db/connection.js';
import { runMigrations } from './db/migrations.js';
import { ensureInstanceSettingsTable, getInstanceSetting } from './features/shared/service/instance-settings.js';
import { setRuntimeLogLevel } from './features/admin/service/admin-config.js';
import { initializeOAuthProviders, isLocalLoginAllowed } from './features/auth/service/oauth/index.js';
import { announceSetupCode, hasAnyUsers } from './features/auth/service/registration.js';
import { loadSecrets } from './features/auth/service/secrets.js';
import { log } from './middleware/error-logger.js';
import { checkSettings } from './settings.js';
import { VERSION } from './version.js';

const HOST = process.env.HOST || '0.0.0.0'; // All interfaces, so Docker can reach it

async function main() {
  console.log(`Trajectory ${VERSION}\n`);

  try {
    loadSecrets(process.env);
    const PORT = checkSettings(process.env).port;

    console.log('Connecting to database...');
    await testConnection();
    await runMigrations();

    // Load global instance settings (e.g. log_level) from DB into runtime
    await ensureInstanceSettingsTable();
    const savedLogLevel = await getInstanceSetting('log_level');
    if (savedLogLevel === 'info' || savedLogLevel === 'debug') {
      setRuntimeLogLevel(savedLogLevel);
    }

    // Initialize OAuth providers (DB-configured, with env-var fallback)
    await initializeOAuthProviders();

    const app = createApp();
    const needsFirstAccount = isLocalLoginAllowed() && !(await hasAnyUsers());
    const server = app.listen(PORT, HOST, () => {
      console.log(`✓ Listening on http://${HOST}:${PORT}`);
      if (needsFirstAccount) announceSetupCode();
    });

    // Handle server errors gracefully
    server.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') {
        console.error(`✗ Port ${PORT} is already in use`);
      } else {
        console.error('✗ Server error:', error.message || error);
      }
      process.exit(1);
    });

    // Graceful shutdown handlers
    const shutdown = async (signal: string) => {
      console.log(`\n${signal} received, shutting down gracefully...`);
      
      server.close(async () => {
        console.log('HTTP server closed');
        await closePool();
        process.exit(0);
      });

      // Force shutdown after 10 seconds
      setTimeout(() => {
        console.error('Forced shutdown after timeout');
        process.exit(1);
      }, 10000);
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));

    // Handle unhandled promise rejections (shouldn't happen with our error handling)
    process.on('unhandledRejection', (reason: unknown) => {
      const msg =
        reason instanceof Error ? reason.message :
        typeof reason === 'string' ? reason :
        JSON.stringify(reason);
      log.error(`Unhandled promise rejection: ${msg}`);
      // Don't exit - let the application continue if possible
    });

    // Handle uncaught exceptions (shouldn't happen with our error handling)
    process.on('uncaughtException', (error: Error) => {
      console.error('Uncaught exception:', error.message);
      shutdown('uncaughtException');
    });

  } catch (error: unknown) {
    // All errors during startup are caught here
    // Log concise error message instead of full stack trace
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(`\n✗ Failed to start server: ${errorMessage}`);
    
    // Only show stack trace in development mode
    if (process.env.NODE_ENV !== 'production' && error instanceof Error && error.stack) {
      console.error('\nStack trace:', error.stack);
    }
    
    process.exit(1);
  }
}

main();
