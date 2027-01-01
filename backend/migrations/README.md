# Migrations

The server runs these when it starts, or run `npm run migrate`. The `migrations` table records what has been applied. There are no down migrations, so a database that is in use is copied first (`src/db/backup.ts`).

- `schema.sql` is the whole current schema. It runs first on a new database, and is the only place the full schema is written down.
- `YYYYMMDD-HHMMSS-name.sql` files run after it, in order, once each, on new and existing databases.

To change the schema, edit `schema.sql` **and** add a dated file that makes the same change to an existing database.

A new install runs both, so your dated file has to do nothing when the change is already there. Use `IF NOT EXISTS` and `IF EXISTS`.

The files from 20260428 to 20260501 can't do that, because they rename tables. `src/db/migrations.ts` marks them as applied when `schema.sql` has already created `people`.

Never edit a dated file that has been released.
