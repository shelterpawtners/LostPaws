# Support desk proof

Better Helpdesk 1.7.0 on test data, with our Supabase sign-in. Nothing here is
part of the live site. Issue #895.

| Part                                  | Keep for the real build                  |
| ------------------------------------- | ---------------------------------------- |
| `server/` (sign-in, email, AI, setup) | Yes                                      |
| `web/session-bridge.ts`               | Yes                                      |
| `db/`                                 | As the basis for a repository migration  |
| `test/`                               | Yes                                      |
| `edge/`                               | If the server runs on Supabase functions |
| `web/app.tsx` and the HTML pages      | No, test screens only                    |

## Run it (local Supabase only)

```sh
npx supabase start                      # from the repository root
cd support-desk && npm install
export ADMIN_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres
export HELPDESK_APP_PASSWORD=<any local value>
db/setup.sh
```

Then set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `VITE_SUPABASE_URL`,
`VITE_SUPABASE_ANON_KEY` (from `npx supabase status -o env`),
`HELPDESK_DATABASE_URL` (user `helpdesk_app`), `HELPDESK_INBOUND_SECRET`,
`HELPDESK_JOBS_SECRET`, and for the tests `SUPABASE_SERVICE_ROLE_KEY`,
`HELPDESK_TEST_DKIM_PRIVATE` and `HELPDESK_TEST_DKIM_PUBLIC` (a throwaway RSA
key pair).

```sh
npm run build && npm run serve   # http://127.0.0.1:4180
npm test                         # in a second terminal
```

Agents are accounts with `app_metadata.support_agent = true`, which only the
service role can set.

## Before this could go live

- Turn on "Confirm email" in Supabase Auth: identity relies on it.
- Forward `/api/helpdesk` on the site to where the server runs, and set
  `clientIp` so rate limits see the real caller.
- Allow inline styles in the content security policy (`style-src`).
- The email relay must pass messages through unaltered, or replies will not
  join their case.
- Schedule `POST /api/helpdesk/jobs` every minute.
- Try the server on a hosted function, with its time and memory limits.
- Try real email and a real AI provider; both are stand-ins here.
- Add the schema and role as a repository migration.
