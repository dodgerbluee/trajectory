# Backend tests

The tests run on [Vitest](https://vitest.dev).

```bash
npm test                      # once
npm run test:watch            # again on each change
npm test -- field-diff        # only files with this in the name
```

Tests sit in a `__tests__` folder next to the code they cover. The ones that need a database end in `.int.test.ts`.

## Tests that use a database

Integration tests send requests to the real app with `supertest` and use a real PostgreSQL. They need `TEST_DATABASE_URL`, which names a server where the tests may create and drop databases. Each worker makes its own database, so your development data isn't touched. With the development database running:

```bash
TEST_DATABASE_URL=postgresql://trajectory_user:development_password@127.0.0.1:5432/postgres npm test
```

Without the variable these tests are skipped on your machine. In CI the run fails instead.

The helpers are in `src/test/`.

## What to test

- A new route needs an integration test. Include one where someone outside the family is refused, and one for a read-only member if the route changes something.
- Logic with no database, such as `field-diff.ts`, needs a unit test.
- A bug fix needs a test that fails without it.
