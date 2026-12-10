---
name: public-directory-research
description: Find, verify and record public data about Michigan animal shelters, rescues, adoption events, fundraisers and news for the ShelterPawtners public directory, events and news pages. Use for the statewide lists, the weekly refresh, and building invitation target lists.
---

# Public directory research (Michigan first)

Purpose: make the public site real with **public knowledge only**. We list
organizations and events from what they or their government publish, label them
"listed from public sources", and invite them to claim their page before the
2027 launch. Plan and status: issue #513 (data files described in
`data/public-directory/README.md`). Data rules extend
[SHELTER-PRELOAD-ROYAL-OAK.md](../../../docs/data/SHELTER-PRELOAD-ROYAL-OAK.md) and
[ORGANIZATION-DIRECTORY-CL-04.md](../../../docs/data/ORGANIZATION-DIRECTORY-CL-04.md).

## Hard rules

- **Organization-level facts only.** No staff, volunteer or adopter names, no
  personal emails or phones, no animal medical details. Free-mail org addresses
  are allowed only when the org publishes them as its contact.
- **First-party source wins.** Every row has a `source_url` you opened and a
  `checked_on` date. Third-party listings (Petfinder, Adopt-a-Pet, CauseIQ,
  Facebook) may _find_ a candidate but cannot be the only source for an
  address, phone or email: mark `confidence=low` until a first-party page
  confirms it.
- **Respect site terms.** Read pages like a person would. Do not bulk-scrape
  sites whose terms forbid it (most pet-listing portals). Government and IRS
  open data are fine.
- **Never imply partnership.** Rows are research data, not partners. Site copy
  for unclaimed rows follows the CB15 copy rules.
- **Writes are gated.** This skill writes CSV files in the repo only. Loading
  rows into any database, sending any invitation, or posting to social media
  needs a separate owner approval.
- Write summaries in your own words (25 words max); never copy article text.

## Shelter vs rescue (same category: animal welfare organization)

| `organization_type_code` | Use when                                                                                                                                                           | Typical evidence                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `shelter`                | Operates a physical facility that houses animals and is registered with MDARD as an _animal control shelter_ (government) or _animal protection shelter_ (private) | Appears on the MDARD registered-shelter directory; has a public address with hours            |
| `rescue`                 | Places animals mainly through foster homes or a private network; no public housing facility, or not on the MDARD list                                              | 501(c)(3) with adoption program; "foster-based" language; adoption by application/appointment |

Record `mdard_registered` (yes / no / unknown) and `mdard_class`
(control / protection / blank) separately, so the label can be revisited
without re-research. Edge cases (a rescue that is MDARD-registered but foster
based) get `organization_type_code=rescue`, `mdard_registered=yes` and a note.

## Sources, in priority order

1. **MDARD registered shelter directory**: michigan.gov/mdard/licensing/animal/shelter/animal-shelters-list
   (county, name, address, city, zip, phone; about 212 registered). The
   anchor list for `shelter`.
2. **The organization's own website** (about, contact, adopt, events pages).
3. **IRS Exempt Organizations Business Master File** (public bulk file, state
   MI, NTEE animal-welfare codes) for rescues with an EIN; confirms nonprofit
   status and legal name. Use the EIN as `source_reference` when present.
4. City and county government pages (municipal shelters, animal control).
5. Discovery only, then confirm first-party: Michigan Pet Alliance and
   Michigan Pet Fund Alliance lists, Petfinder / Adopt-a-Pet org pages,
   Eventbrite, Facebook events, local news.

## Files (all under `data/public-directory/michigan/`)

- `organizations.csv`: shelters and rescues, one row each (columns in
  README). Stable `listing_key` = `mi-<county>-<slug>`; never reuse a key.
- `events.csv`: adoption events, fundraisers, low-cost clinics. Only events
  with a date and a public page. Past events stay (`status=past`).
- `news.csv`: news about listed orgs (blog candidates). Link and own-words
  summary only.
- `sources.md`: each batch: date, sources opened, rows added/changed, gaps.

## Workflow per batch (one county or about 25 rows)

1. Pull candidates for the county from source 1 (shelters) and sources 3 and 5
   (rescues). Check `organizations.csv` first; update, do not duplicate.
2. Open each org's own site; fill fields; set `confidence`
   (high = first-party fetched; medium = government list only; low = third-party only).
3. On the same visit, capture upcoming events into `events.csv` and any
   news into `news.csv`.
4. Set `outreach_priority`: A = Metro Detroit (Wayne, Oakland, Macomb) or
   high adoption volume; B = rest of the Lower Peninsula; C = other.
5. Append a `sources.md` entry; commit on a branch; open a PR to
   `integration` labelled data. Stop after the batch.

## Weekly refresh (once the owner approves the routine)

Re-open `events.csv` sources for upcoming events, check each priority-A org's
events and news page, re-check the MDARD list for new registrations, and open
one PR with the diff plus a 5-line summary (new orgs, new events, news, blog
ideas, dead links). No database writes, no messages sent.
