# Public shelter and rescue dashboard: design and data plan

**Status: proposal for owner approval. Nothing here is built, loaded or published.** Samples (version 3, 2026-12-29): [sample.html](sample.html) with two approved shelter pages, an unclaimed page and the shelter review screen, all fictional with stock photos. Screenshots: [city desktop](sample-maple-desktop.jpg), [city phone](sample-maple-phone.jpg), [rescue desktop](sample-harbor-desktop.jpg), [rescue phone](sample-harbor-phone.jpg), [unclaimed desktop](sample-unclaimed-desktop.jpg), [unclaimed phone](sample-unclaimed-phone.jpg), [review desktop](sample-review-desktop.jpg), [review phone](sample-review-phone.jpg).

Builds on the listing page (`DirectoryListingDetail.tsx`, `DirectoryListingProfile.tsx`), CL-04 / PD-1 / LP-1 ([contract](../../data/ORGANIZATION-DIRECTORY-CL-04.md)) and issues #513, #586 and #596.

## Publishing rule (owner decision 2026-12-29)

**The shelter provides or approves it, or it is not on the page. We do not collect or maintain information on a shelter's behalf.** This replaces the earlier decisions to show counts, logos and photos on unclaimed pages.

| Page state        | Shows                                                                                                                                                                     | Who maintains it     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| **Unclaimed**     | Name, type, city, address, phone, website, link to their pets, local found-pet contact, claim button, correct-or-remove link. No logo, photos, pets, needs, hours or news | Directory facts only |
| **Private draft** | Suggested items the verified shelter asked us to fetch; keep, replace or remove each                                                                                      | Shelter              |
| **Published**     | Only what the shelter approved, plus their later updates                                                                                                                  | Shelter              |

**Claim and publish steps**

1. The organization claims its page and is verified (#596).
2. It uploads its own material, or presses "Suggest from my website". We fetch **only then**, into a private draft. Loading copies before the shelter asks would itself be copying without permission.
3. For each item: keep, replace or remove.
4. An authorized person confirms they may share what they keep, and presses **Approve and publish**. We record who, when, what and the wording they agreed to.
5. They can edit or withdraw at any time; withdrawn files are deleted within one business day.

Nothing is suggested from Petfinder or Adopt-a-Pet.

**Data provider rule:** a feed (RescueGroups, shelter software, Petfinder, Adopt-a-Pet) is switched on only with **both** the shelter's approval and the provider's written approval or partnership. Until then the page is fed by the shelter's own uploads and entries. The page is built ready for a feed, with it off.

**Pet data:** [PET-DATA-PLAN.md](PET-DATA-PLAN.md), permissions and records in [PERMISSIONS-AND-SOURCES.md](PERMISSIONS-AND-SOURCES.md), research in [PET-DATA-RESEARCH.md](PET-DATA-RESEARCH.md).

## The published page, in order

One template for every shelter: newest announcement, identity (their cover, logo, colour and line), "right now" banner, news and coming up, pets (new this week, waiting longest), needs beside drop-off, ways to help beside found or lost, how to adopt, about, follow and corrections. A section the shelter has not filled is hidden. A foster rescue shows "No public drop-off" and "Arrange a handoff".

Only logo, colour, cover, photos, line and story change between organizations. Colours are darkened until white text reaches 7:1.

## Labels

Published items say "Published and updated by [shelter]" with the date. Directory facts on unclaimed pages say where they came from and when they were checked. Colour always comes with words. Donation and buy links, counts, space and intake come only from the shelter.

## Each metric: supplier, expiry, unknown

Expiry periods are proposals to tune after the pilot.

| Metric                                                        | Who supplies it                                     | Goes stale when          | Then / when unknown                                                                           |
| ------------------------------------------------------------- | --------------------------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------- |
| Pets ready to adopt (dogs, cats, other)                       | Shelter, or its approved feed                       | 14 days                  | "Not shared", with a link to their pets page                                                  |
| Foster homes needed (by kind)                                 | Shelter only                                        | 14 days                  | "Not shared". The general "Become a foster" link stays. Zero shows as "None needed right now" |
| Space, per species: Room / Filling up / Full / Over capacity  | Shelter only                                        | 7 days                   | Hidden value, "Not shared recently". Never defaults to Room                                   |
| New strays, per species: Taking / By appointment / Not taking | Shelter only                                        | 7 days                   | "Call first"                                                                                  |
| Wish-list items                                               | Shelter only (Urgent / Needed)                      | Urgent 14 days, other 90 | Urgency drops first; then the item hides                                                      |
| Drop-off address and hours                                    | Shelter; unclaimed pages show a public address only | Recheck 180 days         | "Call or check their website"                                                                 |
| Items not accepted                                            | Shelter                                             | 180 days                 | Hidden                                                                                        |
| Found or lost pet contact                                     | City or county page (the authoritative source here) | 180 days                 | County contact                                                                                |
| Adoption fee, process, requirements                           | Shelter                                             | 180 days                 | "Ask the shelter"                                                                             |
| Events                                                        | Existing events (`directory_listing_id`)            | After the date           | Section hidden                                                                                |
| Last update (freshness)                                       | System                                              | n/a                      | "Never updated by the shelter"                                                                |

Space and intake are **words chosen by the shelter, not percentages**: capacity is defined differently by each organization and changes with staffing and medical holds.

### Other measures worth adding

| Measure                                                        | Verdict                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Longest-waiting pets, senior and medical-need pets             | Shown on pet cards once a feed or upload exists. Highly actionable                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Volunteer shifts and transport drivers needed                  | Add as need items in phase 2                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Adoptions this month                                           | Optional, shelter supplied                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Last year's intake, adoptions, reunions, transfers, euthanasia | **Hold for owner decision 4.** Registered shelters report these to MDARD each year (form AI-034), and MDARD posts [2017](https://www.michigan.gov/documents/mdard/2017_Shelter_Reports_wQA_1_15_19_646018_7.pdf) and [2018](https://www.michigan.gov/documents/mdard/2018_Compiled_Annual_Reports_w_QA_6272019_659371_7.pdf) compilations (found by web search 2026-12-29, files not opened). Whether recent per-shelter figures are downloadable is **not checked**. MDARD describes the data as partial and not individually validated |
| Money raised, items fulfilled, donor counts                    | No. We cannot verify them                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

## Safety rules

- Never show a foster home's or volunteer's address. A rescue with no public site shows "No public drop-off. Contact them to arrange" and buy-online links.
- Donation and buy links go to the organization's own destination. No LostPaws affiliate tags or money handling.
- Never imply an unclaimed organization has joined. Keep the current unclaimed notice.
- No photos of identifiable children or of people's homes.
- Stock or placeholder photos never appear on a real organization's page.
- A shelter's "Full" or "Over capacity" is its own statement, shown with its date.

## Data model

Additive to LP-1, RPC-only access as today.

| Object                                                                          | Purpose                                                                                                                             |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `directory_listing_drafts` (new)                                                | Suggested and uploaded items, state (draft, approved, removed), source address; readable only by that organization's verified staff |
| `directory_listing_approvals` (new, append-only)                                | Who approved which items, when, and the wording agreed                                                                              |
| `directory_listing_brand`, `_posts`, `_needs`, `_status_reports`, `_pets` (new) | Published content; only an approval or the claimed organization can write it                                                        |
| Storage                                                                         | Private bucket for drafts; public bucket holds approved files only                                                                  |
| Feed switch                                                                     | Per listing and provider: shelter approval record and provider approval record, both required                                       |

## Phasing

| Phase                          | Ships                                                               | Database                  | Gate                                                         |
| ------------------------------ | ------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------ |
| **1. Unclaimed layout**        | The plain page: actions, visit and contact, found-pet, claim button | None                      | Owner approves this design                                   |
| **2. Claim, review, publish**  | Private draft, upload, replace, remove, approve; published template | Migration, storage, pgTAP | Claim flow live (#596); legal review of the approval wording |
| **3. Suggest from my website** | Fetch on the shelter's request                                      | Edge Function             | Legal review                                                 |
| **4. Feeds**                   | One provider, one pilot shelter                                     | Migration, scheduled job  | Written approval from provider **and** shelter               |
| **5. Network**                 | Needs matching across nearby shelters                               | Later design              | Phase 2 data in use                                          |

## Owner decisions

| #   | Question                                          | Status                                                        |
| --- | ------------------------------------------------- | ------------------------------------------------------------- |
| 1   | Who supplies a shelter's content?                 | **Decided:** the shelter provides or approves it              |
| 2   | Show counts, logos or photos before a claim?      | **Decided:** no (replaces the earlier "yes")                  |
| 3   | Use a data provider's API?                        | **Decided:** only with its written approval and the shelter's |
| 4   | Ask Petfinder and Adopt-a-Pet for partner access? | **Decided:** yes, after MVP, legal review and registration    |
| 5   | Show state annual figures on named shelters?      | Open; recommended not at launch                               |
| 6   | Build the pages in the app (phases 1 and 2) now?  | Open                                                          |

## Design review of version 1 (2026-12-29)

Impeccable critique, single context (no review subagents, to save credits), plus its detector. Version 1 had no organization identity, buried the news, showed no pets or imagery, gave live status little weight and relied on text lists. Version 2 addresses these. Left open: the detector's advisory notes on two off-scale font sizes and one corner radius. Not checked: keyboard walk-through, screen reader, real shelter photos at their real quality.
