# Backend

The Trajectory API: Express and TypeScript, with plain SQL through `pg`. In production it also serves the built frontend.

- [CONTRIBUTING.md](../CONTRIBUTING.md): set up a development copy
- [src/STRUCTURE.md](src/STRUCTURE.md): where code goes
- [migrations/README.md](migrations/README.md): changing the database
- [TESTING.md](TESTING.md): running and writing tests

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Run and restart on changes |
| `npm run build` | Compile to `dist/` |
| `npm start` | Run the compiled server |
| `npm test` | Run the tests once |
| `npm run lint` | ESLint |
| `npm run migrate` | Apply migrations without starting the server |
| `npm run db:start`, `db:stop`, `db:logs` | The development database container |
| `npm run db:seed` | Fill an empty database with a made-up family |

## Settings

In development the scripts read `.env` in the root of the repository. Copy it from `.env.example`.

| Variable | Default | What it does |
|---|---|---|
| `DATABASE_URL` | none | PostgreSQL connection URL |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | none | Required when `NODE_ENV=production` |
| `APP_PORT` | `5017` | Port to listen on. Development uses `5018`, where Vite expects the API. |
| `HOST` | `0.0.0.0` | Address to listen on |
| `UPLOAD_DIR`, `AVATAR_DIR` | `/app/uploads`, `/app/avatars` | Where files are stored |
| `BACKUP_DIR` | `database-backups` in `UPLOAD_DIR` | Where the database is copied before migrations change it. Needs `pg_dump`; without it only development goes on. |
| `UPGRADE_BACKUP` | on | `off` runs migrations without that copy |
| `FRONTEND_DIR` | not set | Folder with the built frontend to serve |
| `TRUST_PROXY` | not set | Number of reverse proxies in front |
| `TZ` | `UTC` | Time zone for the server and its database sessions |
| `OAUTH_*` | not set | [Single sign-on](https://trajectoryapp.github.io/trajectory-docs/sso) |
