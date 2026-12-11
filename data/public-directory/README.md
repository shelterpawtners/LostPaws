# Public directory research data

Research data for the public-knowledge MVP: Michigan shelters, rescues, adoption
events, fundraisers and news. **Public, organization-level facts only.** These
files are not loaded into any database; loading, invitations and social posts
each need separate owner approval. Method and rules: the
`public-directory-research` skill (`.claude/skills/public-directory-research/SKILL.md`).

| File                         | One row per                                 | Key                                            |
| ---------------------------- | ------------------------------------------- | ---------------------------------------------- |
| `michigan/organizations.csv` | shelter or rescue                           | `listing_key` (`mi-<county>-<slug>`)           |
| `michigan/events.csv`        | public adoption event, fundraiser or clinic | `event_key` (`<yyyy-mm-dd>-<org-slug>-<slug>`) |
| `michigan/news.csv`          | news item about a listed org                | `news_key`                                     |
| `michigan/sources.md`        | research batch                              | date                                           |

`organizations.csv` maps to `organization_directory_listings`:
`display_name`, `organization_type_code` (`shelter` or `rescue`), address
fields, `public_phone`, `public_email`, `website_url`, `source_url` →
`source_reference`, `checked_on` → `source_observed_at`. Columns
`mdard_*`, `ein`, `confidence`, `outreach_priority` and `review_flag` are research-only.
`review_flag=non_shelter` marks vets, cafes, lounges and other businesses on the MDARD list; do not show them publicly until reviewed.

Validate with `node scripts/validate-public-directory.mjs` (add `--check-urls` for HTTP status of every URL).

`events.csv` `status`: `upcoming`, `past`, or `unverified` (found through search
only; the page was not opened, so `checked_on` is blank). A blank `checked_on` in
`news.csv` means the same. Verify before any public use.

Outreach status (who was contacted, replies) is **not** kept here; it stays in
private storage until a CRM decision is made.
