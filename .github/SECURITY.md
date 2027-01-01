# Security policy

## Report a vulnerability

Use [GitHub's private report form](https://github.com/trajectoryapp/trajectory/security/advisories/new). Please don't open a public issue or pull request.

Say which version you tested, how to reproduce the problem, and what someone could do with it. You should get a reply within 7 days and a first assessment within 14. The aim is to fix critical problems within 90 days. Please keep the problem private until a fix is out, or until 90 days have passed without one. The advisory credits you, unless you would rather not be named.

Fixes come in a new release. Older versions don't get them.

## What counts

Worth reporting:

- Reading or changing a family's records without being a member, or changing them as a read-only member
- Getting past sign-in, single sign-on, invites, closed registration or the attempt limits
- Getting at uploaded files without access to them
- Running code on the server, SQL injection, or script injection in the app
- Secrets or medical data in the logs

Known, and not a vulnerability:

- **Whoever runs the server can read everything.** The database, attachments and photos aren't encrypted at rest.
- **Administrators can reset any password**, so an administrator can get into any account.
- **There is no TLS in the app.** Plain HTTP is fine on a home network. Before you open it to the internet, put it behind a reverse proxy that provides HTTPS.
- **Tokens are in the browser's local storage.** A script injected into the page could read them, so any way to inject one does count.
- **There is no built-in two-factor sign-in.**
- **Recently loaded records stay in the browser** for offline reading until the person signs out.

## How it is protected

| Area | What the app does |
|---|---|
| Passwords | argon2id, 19 MiB and 2 passes, at least 10 characters. Older bcrypt hashes are replaced at the next sign-in. |
| Sessions | 15-minute access token and a single-use refresh token, stored hashed. A session ends after 12 hours without use, and 7 days after signing in. Sent in the `Authorization` header, never in a URL. |
| Single sign-on | PKCE, state and nonce. An account is matched by the provider's address and its id for the person, never by email or username. Connecting one to an account that was here first takes that account's password, within 10 minutes, in the browser that signed in. |
| CSRF | The app doesn't authenticate with cookies, so another site can't act as a signed-in user. If that ever changes, it needs CSRF protection. The short-lived cookies that finish single sign-on are `HttpOnly` and `SameSite=Strict`. |
| Browser | Security headers with a content security policy. CORS is not enabled. |
| Sign-in attempts | 5 failures per address and account, and 50 per address, in 15 minutes. An account locks for 15 minutes after 10 failures in a row. |
| Registration | The first account needs a code from the server log. After that it is closed, except for invites, unless an administrator opens it. |
| Secrets | In production the app won't start with JWT secrets that are missing, short, identical or copied from the example |
| Records and files | Family membership and role are checked on the server for each request |
| Logs | Who signed in, and the username, method, path, result and IP address of each change and each refused request. Never what was sent. Administrators can read the last 2,000 entries. |

The [security guide](https://trajectoryapp.github.io/trajectory-docs/security) covers what to do when you run it.
