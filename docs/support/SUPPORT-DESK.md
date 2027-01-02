# Support desk (#895)

Better Helpdesk 1.7.0 inside the site: a help button for signed-in members, an
inbox at `/admin/support-desk`, and a server in `supabase/functions/helpdesk`
that the site reaches at `/api/helpdesk`. Its data is in the `helpdesk` schema.

It is **off**. The screens ship only when the site is built with
`VITE_SUPPORT_DESK=true`, and the function is not deployed.

## Turning it on (each step is a production change the owner approves)

1. Apply migration `20270104500000_895_support_desk_schema.sql`.
2. Give the `helpdesk_app` role a login and a strong password, by hand.
3. Set the function's secrets: `HELPDESK_DATABASE_URL` (that role),
   `HELPDESK_INBOUND_SECRET`, `HELPDESK_JOBS_SECRET`, `SITE_URL`,
   `SUPPORT_REPLY_DOMAIN`. Then deploy `helpdesk`.
4. Check that "Confirm email" is on in Supabase Auth.
5. Give each person who answers `app_metadata.support_agent = true`.
6. Call `POST /api/helpdesk/jobs` every minute with the jobs secret.
7. Email: set `SUPPORT_EMAIL_ENABLED=true`, `SUPPORT_EMAIL_FROM` and
   `RESEND_API_KEY`. Incoming mail needs a relay that passes the message through
   unaltered to `/api/helpdesk/inbound/`, which is not built yet.
8. AI drafts: set `SUPPORT_AI_PROVIDER` (`anthropic` or `openai-compatible`),
   `SUPPORT_AI_KEY`, `SUPPORT_AI_MODEL`, with a spending cap at the provider.
9. In `vercel.json`, add the two changes under "Site settings" below.
   Build the site with `VITE_SUPPORT_DESK=true`, and raise the route chunk
   budget in `scripts/check-bundle-size.mjs`: the inbox is about 80 KB
   compressed.
10. Update the privacy notice before AI reads member messages.

Email and AI stay off unless their settings are present.

## Site settings

Not in `vercel.json` yet, so the live site is unchanged while the desk is off.

- A rewrite, above `/privacy`: source `/api/helpdesk/:path*`, destination
  `https://<project ref>.supabase.co/functions/v1/helpdesk/:path*`.
- In the content security policy, after `style-src 'self'`:
  `'sha256-fq4UnIQ+iAJ7h82jxvpatR8gxDDEHLZJZN8dC6Xm9VA=' 'sha256-xBKaBIWE17kkaYE8nZ5h3Y5/WY7CmI5UCfOswbSjPGk='`

In the same change, `e2e/helpers/site-content-policy.ts` must drop those hashes
before it adds `'unsafe-inline'` for the dev server. A browser ignores
`'unsafe-inline'` when a hash is listed, so the dev server's styles are blocked.

## Upgrading the package

The version is pinned. Before raising it: add a migration made from the new
package's database changes, and re-check the two style hashes (the browser
console names them when they change).

## Checking it

`scripts/support-desk-check.ts` runs the access, email, AI and privacy checks
against the function on a local Supabase. Its header says how.
