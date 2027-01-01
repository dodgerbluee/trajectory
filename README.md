# Trajectory

Trajectory keeps your family's medical records on your own server. You log doctor visits, illnesses, measurements, vaccines and files for each person, and it shows you growth charts, sick days and what is coming up. It runs as one app container and a PostgreSQL database, with no telemetry and no outside account.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/home-dark.png"><img alt="Home page with upcoming visits, recent visits and a growth chart" src="docs/images/home.png"></picture>

## Features

- Wellness, sick, injury, vision and dental visits, each with its own fields, plus notes, tags, prescriptions, vaccines and attachments
- Growth charts for height, weight, BMI and head size, with siblings compared at the same age
- Percentiles calculated from the WHO and CDC growth charts
- US or metric units, picked by each person
- Illness history with severity, and a calendar of sick days for each year
- Vaccines given, with dates, and scans of vaccine records
- Upcoming appointments, which you can add to your calendar as an `.ics` file
- Records for children and adults
- Several users per family as owner, parent or read-only, added with an invite link
- Single sign-on with Authentik, Pocket ID or any other OpenID Connect provider
- Search, change history on visits, and a ZIP export of records and files
- Works on phones, installs to the home screen, and shows recently loaded records offline
- Admin pages for users, sign-in and logs
- Export your records, or delete your account, at any time

## Screenshots

**Growth charts**

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/trends-dark.png"><img alt="Growth charts" src="docs/images/trends.png"></picture>

**Sick days**

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/illness-dark.png"><img alt="Calendar of sick days" src="docs/images/illness.png"></picture>

**On a phone**

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/mobile-dark.png"><img alt="Home page on a phone" src="docs/images/mobile.png" width="320"></picture>

## Quick start

You need Docker with the Compose plugin, on amd64 or arm64.

**1. Save this as `docker-compose.yml`** in a new folder. You don't need to change it.

```yaml
# Trajectory and its database. Setup: https://github.com/trajectoryapp/trajectory#quick-start
# Everything it stores is in ./data next to this file.

name: trajectory

services:
  trajectory:
    image: ghcr.io/trajectoryapp/trajectory:${TRAJECTORY_VERSION:-latest}
    container_name: trajectory
    restart: unless-stopped
    ports:
      - "${APP_PORT:-3007}:5017"
    volumes:
      - ./data/uploads:/app/uploads
      - ./data/avatars:/app/avatars
    environment:
      DATABASE_URL: postgresql://${POSTGRES_USER:-trajectory_user}:${DB_PASSWORD:?Set DB_PASSWORD in .env}@trajectory-db:5432/${POSTGRES_DB:-trajectory}
      JWT_SECRET: ${JWT_SECRET:?Set JWT_SECRET in .env}
      JWT_REFRESH_SECRET: ${JWT_REFRESH_SECRET:?Set JWT_REFRESH_SECRET in .env}
      TZ: ${TZ:-UTC}
      TRUST_PROXY: ${TRUST_PROXY:-}
      UPGRADE_BACKUP: ${UPGRADE_BACKUP:-}
      OAUTH_PROVIDER: ${OAUTH_PROVIDER:-}
      OAUTH_CLIENT_ID: ${OAUTH_CLIENT_ID:-}
      OAUTH_CLIENT_SECRET: ${OAUTH_CLIENT_SECRET:-}
      OAUTH_ISSUER_URL: ${OAUTH_ISSUER_URL:-}
      OAUTH_SCOPES: ${OAUTH_SCOPES:-}
      OAUTH_AUTO_REGISTER: ${OAUTH_AUTO_REGISTER:-}
      OAUTH_ALLOW_LOCAL_LOGIN: ${OAUTH_ALLOW_LOCAL_LOGIN:-}
    depends_on:
      trajectory-db:
        condition: service_healthy

  trajectory-db:
    image: postgres:16-alpine
    container_name: trajectory-db
    restart: unless-stopped
    volumes:
      - ./data/db:/var/lib/postgresql/data
    environment:
      POSTGRES_DB: ${POSTGRES_DB:-trajectory}
      POSTGRES_USER: ${POSTGRES_USER:-trajectory_user}
      POSTGRES_PASSWORD: ${DB_PASSWORD}
      TZ: ${TZ:-UTC}
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U $$POSTGRES_USER -d $$POSTGRES_DB"]
      interval: 5s
      retries: 20
```

**2. Save this as `.env`** next to it, and fill in the three secrets. Run `openssl rand -hex 32` once for each, so they are all different.

```bash
DB_PASSWORD=
JWT_SECRET=
JWT_REFRESH_SECRET=
TZ=America/Chicago
```

[`.env.example`](deploy/.env.example) lists the optional settings.

**3. Start it**, and find the setup code for the first account in the log:

```bash
docker compose up -d
docker compose logs trajectory
```

Using Portainer or Dockge? Paste in the same file. Portainer needs full paths instead of `./data`, and the [install page](https://trajectoryapp.github.io/trajectory-docs/quick-start) shows how.

Open `http://<server>:3007` and enter the code. The first account is the administrator. Nobody else can register unless you invite them or open registration.

To open it from outside your home, read about [HTTPS](https://trajectoryapp.github.io/trajectory-docs/reverse-proxy) first. If you already run Trajectory from `docker-compose.prod.yml`, read the [upgrade notes](https://trajectoryapp.github.io/trajectory-docs/operations#if-you-installed-with-docker-composeprodyml) first, because the data paths changed.

## Backup and upgrade

Your records are in the database, and photos and attachments are files. Back up both, and keep a copy of `.env`:

```bash
docker compose exec -T trajectory-db sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > trajectory.sql
sudo tar czf trajectory-files.tar.gz data/uploads data/avatars
```

The [operations page](https://trajectoryapp.github.io/trajectory-docs/operations) shows how to restore them.

To upgrade, back up first, then:

```bash
docker compose pull
docker compose up -d
```

The database is updated when the new version starts, after a copy of it is made in `data/uploads/database-backups`. If no good copy can be made, for example because the disk is full, the new version stops and says why in the log, and nothing has changed. The newest three copies are kept. They are no replacement for your own backup: they are on the same disk, and photos and attachments aren't in them.

The database can't be updated backwards. To return to an older version, put the copy back with the new version, and only then set the older one in `.env`:

```bash
docker compose stop trajectory
docker compose exec trajectory-db sh -c 'dropdb -U "$POSTGRES_USER" --force "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'
docker compose run --rm trajectory sh -c 'pg_restore --no-owner -d "$DATABASE_URL" /app/uploads/database-backups/<file>'
```

With PostgreSQL 16 or older it reports one error about `transaction_timeout`, which does no harm. The account menu shows the version you run.

Single sign-on secrets are encrypted with a key made from `JWT_SECRET`. If you change it, enter them again in Admin > Sign-in.

## Turning password sign-in off

With single sign-on set up, `OAUTH_ALLOW_LOCAL_LOGIN=false` in `.env` turns password sign-in off for everyone but administrators. Administrators can always use a password, with **Administrator password** on the sign-in page, so that a provider that stops working can't lock everyone out. If your administrator has no password yet, make one with the command below.

A provider that was reinstalled may give everyone a new id, and then nobody can sign in with it. They sign in with their password, disconnect it in Settings, under Account, and connect it again. Turn password sign-in back on for that.

## Forgotten password

An administrator can set a new one in Admin > Users. If the only administrator is locked out, also when single sign-on fails, run this on the server. It prints a new password and signs that account out everywhere:

```bash
docker compose exec trajectory node dist/cli.js reset-password <username>
```

## Limitations

- Percentiles don't adjust for premature birth. You can type in the doctor's number instead.
- No reminders, no vaccine schedule, and no email of any kind. An administrator resets forgotten passwords.
- Data isn't encrypted at rest. Use an encrypted disk if you need that.
- Ten common illnesses to pick from. Anything else is "Other", with its name in the notes.
- No import, and no connection to hospital systems.
- No built-in two-factor sign-in. Your single sign-on provider can add it.

Trajectory keeps records. It doesn't give medical advice.

## Documentation

- [Install](https://trajectoryapp.github.io/trajectory-docs/quick-start), [user guide](https://trajectoryapp.github.io/trajectory-docs/user-guide) and [troubleshooting](https://trajectoryapp.github.io/trajectory-docs/troubleshooting)
- [Contributing](CONTRIBUTING.md)
- [Security policy](.github/SECURITY.md)

## Support

If Trajectory is useful to you, you can buy me a coffee.

<a href="https://www.buymeacoffee.com/dodgerbluel"><img alt="Buy me a coffee" src="frontend/public/buy-me-a-coffee.png" height="45"></a>

## Licence

Source-available, and free for noncommercial use, under the [PolyForm Noncommercial License 1.0.0](LICENSE). You can run it, change it and share it, but not sell it or offer it as a paid service.

## Star history

<a href="https://star-history.com/#trajectoryapp/trajectory&Date"><picture><source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=trajectoryapp/trajectory&type=Date&theme=dark"><img alt="Star history chart" src="https://api.star-history.com/svg?repos=trajectoryapp/trajectory&type=Date"></picture></a>
