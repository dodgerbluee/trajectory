# Contributing

Bug reports and pull requests are welcome. For anything bigger than a fix, open an issue first, so you don't spend time on something that won't be merged. Report security problems [privately](.github/SECURITY.md).

## Set up

You need Docker, Git and Node.js. CI uses Node.js 26.

```bash
git clone https://github.com/trajectoryapp/trajectory.git
cd trajectory
cp .env.example .env
npm run install:all
npm run db:start --prefix backend
npm run dev
```

Open `http://localhost:5017`. The API is on port 5018 and PostgreSQL on `127.0.0.1:5432`. The setup code for the first account is printed in the terminal. To try it with a made-up family instead, run `npm run db:seed --prefix backend` before you create an account. It prints a username and password.

[backend/src/STRUCTURE.md](backend/src/STRUCTURE.md) and [frontend/README.md](frontend/README.md) say where things go. Read [backend/migrations/README.md](backend/migrations/README.md) before you change the database.

## Checks

```bash
npm test
npm run lint
npm run build
```

Add a test for what you change. A bug fix needs one that fails without the fix. Anything that reads or writes records needs one showing that people outside the family are refused. [backend/TESTING.md](backend/TESTING.md) explains the tests that use a database.

If you change what users see or how the app is run, change the [documentation](https://github.com/trajectoryapp/trajectory-docs) too.

## Commits and pull requests

Commit messages and pull request titles follow [Conventional Commits](https://www.conventionalcommits.org), and CI checks them. Start the subject with a lowercase letter:

```text
fix: keep the time when a visit is edited
feat(visits): add a filter for doctor
```

Keep each pull request to one change. Include a screenshot if it changes the interface.

## Releases

Merging to `main` builds `dev` and `dev-YYYYMMDD-SHA`, which are for testing. Numbered releases are cut by hand, with the Release workflow, which picks the version from the commit messages. Until 1.0, `feat` and breaking changes (`feat!` or `BREAKING CHANGE:`) make a minor release, and every other type except `chore` a patch. Notes are on the [releases page](https://github.com/trajectoryapp/trajectory/releases).

Image tags have no `v`: release 0.2.2 is `0.2.2` and `0.2`. `latest` moves by hand too, with the Promote to Latest workflow.

## Licence

Trajectory is under the [PolyForm Noncommercial License 1.0.0](LICENSE). By contributing, you agree that your work is under the same licence, and you confirm that you have the right to contribute it.

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).
