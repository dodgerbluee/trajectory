# Backend structure

```text
src/
├── index.ts      Startup: connect, migrate, load settings, listen
├── app.ts        Builds the Express app and mounts the routers
├── settings.ts  Checks the environment variables
├── cli.ts        `migrate` and `reset-password`, without starting the server
├── version.ts    The release number, from the image build
├── routers/      HTTP: one file per resource
├── features/     Logic that more than one route needs, in <area>/service/
├── middleware/   Sign-in, validation, errors, logging, rate limits
├── db/           Connection pool, migrations, single sign-on queries
├── scripts/      Demo data
├── test/         Helpers for tests that use a database
└── types/        Row, request and response types
```

## Routers

A router reads the request, checks access, runs its queries and sends the response. Mount new ones in `app.ts`. Give every file its own name, and don't add files called `routes.ts`.

Wrap async handlers in `asyncHandler`, or pass errors to `next`. Throw the error classes from `middleware/error-handler.ts`, such as `NotFoundError`, and the error handler picks the status code. Send data with `createResponse`.

## Access checks

Every record belongs to a person, and every person to a family. Never read or write one without a check from `features/families/service/family-access.ts`:

| Function | Allows |
|---|---|
| `requirePersonAccess` | Any member of the family. Answers 404 to everyone else. |
| `requirePersonEdit` | Owners and parents. Answers 403 to read-only members. |
| `canEditPersonIdentity` | The same, except that only the user can change their own record |
| `canDeletePerson` | The family's owner. Only the user can delete their own record. |
| `getAccessiblePersonIds` | For lists: everyone the user can see |

`routers/__tests__/access.int.test.ts` lists who may use each route, and fails for a route it doesn't know.

Admin routes use `requireInstanceAdmin`. Being an administrator doesn't give access to other families' records.

## Other rules

- Put `.js` at the end of relative imports, even though the files are `.ts`.
- Pass values to SQL as parameters (`$1`), never inside the string. Use `transaction` when several writes belong together.
- Read, store and delete uploads through `features/files/service/files.ts`.
- Only the owner of a family may move someone out of it.
- Changes to a visit or an illness, and moves between families, go into `audit_events` through `features/shared/service/audit.ts` and `field-diff.ts`.
- An update to a visit or an illness can send the `updated_at` it loaded. If someone else has saved since, the answer is 409, so two people can't overwrite each other.
- Anything that takes access away, such as a new password or disabling an account, ends that person's sessions in the same transaction.
- Ask for proof before anything that could take an account over: `requireCurrentPassword`, or `requireOwner` for accounts that may have no password.
- Start a session with `createSession`, and give it what the sign-in was checked against.
- Who signs in with single sign-on is in `sso_connections`: one row for each person and provider. Read and change it through `features/auth/service/sso-connections.ts`. People are matched on the provider, its address and its user id, never on email.
- Log with `log` or `logAction` from `middleware/error-logger.ts`, so that it also shows in Admin > Logs. Changes and refused requests are logged by themselves. Don't log request bodies, query strings or medical data.
