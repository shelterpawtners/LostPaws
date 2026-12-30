# CL-08: claim a listing without an account, by emailed link or code

**Status: BUILT on a branch for `integration` ([#549](https://github.com/shelterpawtners/LostPaws/issues/549)), decision [D-051](../DECISIONS.md). Merging, releasing and any hosted Auth setting change each need the owner's yes.** Extends [CL-04](ORGANIZATION-DIRECTORY-CL-04.md) and [CL-04B](CLAIM-VERIFICATION-CL-04B.md).

## Why

Signed out, the claim box on a listing said "Sign in to claim" and offered "Create a free Guardian account". Shelters should never need a Guardian account to claim their own page. The owner asked (2026-12-11) for a claim that works signed out, with an emailed unique link when the email matches the shelter's published contact.

## Flow

```text
Visitor (signed out)            App                                   Database / Auth
--------------------            ---                                   ---------------
name, role, work email ───────▶ claim_email_eligibility (anon) ─────▶ eligible | no_match | unavailable
                                if eligible: auth.signInWithOtp ────▶ Supabase Auth emails a link and a code
Opens link (any device) ──────▶ listing page ?finish=email&role=…
  or enters the code ─────────▶ auth.verifyOtp(email, code) ────────▶ signs in, then the same return path
                                signed in ─▶ claim_listing_with_verified_email
                                                                      · confirmed account email matches the listing
                                                                      · session from an email link opened ≤ 30 min ago
                                                                      · submit_organization_claim (same checks)
                                                                      · verification row: verified, code_mode email_link
                                                                      · never approves
Administrator ────────────────▶ review_organization_claim (unchanged)
```

## Matching rule

The CL-04B rule, unchanged: the exact `public_email` on the listing, or `mailbox@website_domain` where the listing's website domain is its own (not social, directory, site-builder or free-mail hosts). Comparison is case-insensitive. Subdomains, look-alike domains (`cl08-haven.test`, `haven.test.evil.test`) and free-mail names that resemble the organization are refused.

The owner suggested accepting addresses "very close" to the shelter's domain or name. That is left out: fuzzy matches on domains and free-mail names are the usual way a page is taken over, and the claimant can always send proof for review instead. The owner can change this.

## Account

A new account made by the link gets `onboarding_type` `shelter` (or `petbiz` for a business listing), so it holds the shelter (or partner) role and no Guardian role. An existing account with that email is signed in as it is. The listing becomes the organization only after an administrator approves the claim.

## Link or code (owner decision, 2026-12-29)

One email carries both. The link is quickest on the device that reads mail. The code covers a link that won't open, opens in an in-app or unsupported browser, or lands on another device: the claim screen stays on "Enter your claim code" (it survives a reload in that tab), the person types the 6 digits, and `verifyOtp({ email, token, type: "email" })` signs them in. The screen then moves to the same `?finish=email&role=…` address the link uses, so both paths finish through `claim_listing_with_verified_email` and the same 30-minute `amr` check (an `otp` sign-in counts). "Send a new email" asks for a fresh link and code; Supabase Auth's per-address limit (about one a minute) applies, and only the newest code works.

The code is Supabase Auth's own email OTP (`{{ .Token }}` in the template), not the CL-04B PIN. CL-04B stays for signed-in claims until a separate step retires it.

## The 30 minutes

`claim_listing_with_verified_email` reads the session's `amr` claim and accepts it only when an `otp`, `magiclink` or `email/signup` sign-in happened in the last 30 minutes. A password session, or an older account that once confirmed the address, cannot skip the mailbox. How long the emailed link itself stays valid is Supabase Auth's email OTP lifetime (local `supabase/config.toml` sets 1800 seconds; the hosted value is an owner-gated setting).

## Hosted settings to check before release (owner-gated)

1. **Redirect URLs.** The link returns to `/directory?browse=listings&listing=…&claim=…&finish=email&role=…`. The hosted Auth redirect allow-list must cover that path on the production origin, or Supabase sends people to the Site URL.
2. **Email OTP lifetime:** 1800 seconds to match the 30-minute promise.
3. **Magic link and confirm-signup templates.** Supabase's default emails carry only the link, so the code screen has nothing to enter until both templates include `{{ .Token }}`. Paste `supabase/templates/magic_link.html` into Magic Link and `supabase/templates/confirmation.html` into Confirm signup (a new claimant's first email is the confirm-signup one). Both say that ShelterPawtners never asks for the code or link back. Do this before releasing the code screen.
4. **Email rate limit.** Link emails count against the project's Auth email limit (custom SMTP through Resend).

## Abuse and limits

| Risk                                                  | Control                                                                                               |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Someone requests links to a shelter's listed inbox    | They gain nothing without the inbox. Supabase Auth's per-address and project email rate limits apply. |
| Ex-employee with an old account on the shelter domain | The claim needs a link opened in the last 30 minutes; the claim still waits for an administrator.     |
| Look-alike domain or free mail                        | Exact match only.                                                                                     |
| Phishing look-alike of the link email                 | Sent from the verified Auth domain; approval never happens by link alone.                             |

## Tests

- pgTAP `supabase/tests/cl08_signed_out_claim_link.sql`: privileges, matching, finishing, idempotency, 30-minute window, mismatches, admin views.
- Playwright (intercepted) in `e2e/directory-claims.spec.ts`: signed-out form, no-match message, link request body and return path, finishing after the link, finishing with the code (wrong code, short code, resend, reload), no Guardian link.
