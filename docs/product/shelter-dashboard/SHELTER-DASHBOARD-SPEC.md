# Public shelter and rescue dashboard: design and data plan

**Status: proposal for owner approval. Nothing here is built, loaded or published.** Samples: [sample.html](sample.html) (fictional organization and data), [desktop](sample-desktop.png), [phone](sample-phone.png), [unclaimed desktop](sample-unclaimed-desktop.png), [unclaimed phone](sample-unclaimed-phone.png).

Builds on the listing page (`DirectoryListingDetail.tsx`, `DirectoryListingProfile.tsx`), CL-04 / PD-1 / LP-1 ([contract](../../data/ORGANIZATION-DIRECTORY-CL-04.md)) and issues #513, #586 and #596.

## Recommendation

**One fixed layout for every organization, fed by two lanes of data.**

- **Public lane:** practical facts anyone can check (address, hours, wish-list link, how to help, events). Shown on unclaimed pages with a source and date.
- **Shelter lane:** anything that changes daily or could hurt a named organization if wrong (pet counts, fosters needed, space, stray intake, urgency). Only a claimed, verified organization can publish it. It expires.

| Option                                                    | For                                                                                             | Against                                                                                      |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **A. Two lanes, fixed layout (recommended)**              | Useful on day one for unclaimed pages; never guesses; gives shelters a concrete reason to claim | Live tiles stay empty until shelters join                                                    |
| B. Estimate live numbers from public or third-party pages | Looks full at launch                                                                            | Stale or wrong counts and "full" labels could mislead donors and damage a named organization |
| C. Claimed shelters only get the dashboard                | Simplest to trust                                                                               | Unclaimed pages, which is nearly all of them now, stay a plain contact card                  |

## The page, in order

The order never changes, so a visitor learns it once.

1. **Header:** name, type, city, who maintains the page and when it was last updated.
2. **Action bar:** Drop off or donate (primary), Adopt, Foster or volunteer, Call.
3. **Right now:** pets ready to adopt, foster homes needed, space, new strays.
4. **What they need:** wish-list items, each with a buy link and whether it can be dropped off; what they cannot accept.
5. **Drop off here:** address, hours, directions, instructions.
6. **Found or lost a pet:** who to contact for that city.
7. **Ways to help:** foster, volunteer, give money, business support.
8. **Adopt:** process, fee, what is included.
9. **Coming up:** this organization's events.
10. **Sources and corrections:** every source and date, "Something wrong? Tell us", claim button.

**Consistency and empty states.** Sections keep their place. A section with no data is hidden (existing owner direction: hide blank fields), with two exceptions that always render because absence is itself useful: **Right now** (one "not shared yet" panel, not four empty tiles) and **Drop off here** (says "Call before you bring anything" when unknown).

**Phone:** one column in the order above, with the action bar at the top. **Desktop:** needs and help on the left, drop off and found-pet on the right.

## Trust labels

Colour always comes with words. Each fact carries its own label, not each page.

| Label on screen                    | Source                                         | Look                                                      | Rules                                               |
| ---------------------------------- | ---------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------- |
| Updated by the shelter             | Claimed organization                           | Green, date and time                                      | Expires (below)                                     |
| From their website                 | Organization's own page, or one it links to    | Plain, checked date                                       | Existing LP-1 rule                                  |
| **Not confirmed by the shelter**   | City, county, state or other local public page | Amber box, source link, date, **assumption stated**       | Human review before publish                         |
| **Web search find, not confirmed** | Search result, news, third-party listing       | Amber box with dashed edge, date **and time**, assumption | Second look by an administrator; expires in 30 days |

**Never from the last two tiers (recommended):** pet counts, fosters needed, space, stray intake, urgency, donation or buy links, payment handles. A wrong donation link sends money to the wrong party.

## Each metric: supplier, expiry, unknown

Expiry periods are proposals to tune after the pilot.

| Metric                                                        | Who supplies it                                           | Goes stale when                                  | Then / when unknown                                                                           |
| ------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Pets ready to adopt (dogs, cats, other)                       | Shelter only; later its pet roster or an authorized feed  | 14 days                                          | "Not shared recently" and a link to their own adoptable-pets page                             |
| Foster homes needed (by kind)                                 | Shelter only                                              | 14 days                                          | "Not shared". The general "Become a foster" link stays. Zero shows as "None needed right now" |
| Space, per species: Room / Filling up / Full / Over capacity  | Shelter only                                              | 7 days                                           | Hidden value, "Not shared recently". Never defaults to Room                                   |
| New strays, per species: Taking / By appointment / Not taking | Shelter only                                              | 7 days                                           | "Call first"                                                                                  |
| Wish-list items                                               | Own site (no priority) or shelter (Urgent / Needed)       | Urgent 14 days, other 90                         | Urgency drops first; then the item hides. Keep the org's wish-list link                       |
| Drop-off address and hours                                    | Own site or shelter; city or county page with amber label | Recheck 90 days; amber after 180; hide after 365 | "Call before you bring anything"                                                              |
| Items not accepted                                            | Own site or shelter                                       | 180 days                                         | Hidden                                                                                        |
| Found or lost pet contact                                     | City or county page (the authoritative source here)       | 180 days                                         | County contact                                                                                |
| Adoption fee, process, requirements                           | Own site or shelter                                       | 180 days                                         | "Ask the shelter"                                                                             |
| Events                                                        | Existing events (`directory_listing_id`)                  | After the date                                   | Section hidden                                                                                |
| Last update (freshness)                                       | System                                                    | n/a                                              | "Never updated by the shelter"                                                                |

Space and intake are **words chosen by the shelter, not percentages**: capacity is defined differently by each organization and changes with staffing and medical holds.

### Other measures worth adding

| Measure                                                        | Verdict                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Longest-waiting pets, senior and medical-need pets             | Add with the pet roster (phase 3). Highly actionable                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Volunteer shifts and transport drivers needed                  | Add as need items in phase 2                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Adoptions this month                                           | Optional, shelter supplied                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Last year's intake, adoptions, reunions, transfers, euthanasia | **Hold for owner decision 4.** Registered shelters report these to MDARD each year (form AI-034), and MDARD posts [2017](https://www.michigan.gov/documents/mdard/2017_Shelter_Reports_wQA_1_15_19_646018_7.pdf) and [2018](https://www.michigan.gov/documents/mdard/2018_Compiled_Annual_Reports_w_QA_6272019_659371_7.pdf) compilations (found by web search 2026-12-29, files not opened). Whether recent per-shelter figures are downloadable is **not checked**. MDARD describes the data as partial and not individually validated |
| Money raised, items fulfilled, donor counts                    | No. We cannot verify them                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

## Safety rules

- Never show a foster home's or volunteer's address. A rescue with no public site shows "No public drop-off. Contact them to arrange" and buy-online links.
- Donation and buy links go to the organization's own destination. No LostPaws affiliate tags or money handling.
- Never imply an unclaimed organization has joined. Keep the current unclaimed notice.
- A shelter's "Full" or "Over capacity" is its own statement, shown with its date.

## Data model

Additive to LP-1. RPC-only access, as today.

| Object                                                  | Change                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `directory_listing_profile_items`                       | Add `source_tier` (`shelter`, `own_site`, `government`, `other_public`, `web_search`), `assumption` (required for the last three), `reviewed_by`, `reviewed_at`, `expires_at`. `checked_at` already stores time. New section `visit`: `dropoff_address`, `dropoff_hours`, `dropoff_instructions`, `not_accepted`, `found_pet`, `lost_pet` |
| `directory_listing_needs` (new)                         | `listing_id`, `label`, `category`, `priority` (null unless from shelter), `buy_url`, `dropoff_ok`, source fields as above                                                                                                                                                                                                                 |
| `directory_listing_status_reports` (new, append-only)   | `listing_id`, `species`, `adoptable_count`, `fosters_needed`, `space_level`, `stray_intake`, `reported_by`, `reported_at`, `expires_at`. Null means unknown, 0 means zero                                                                                                                                                                 |
| `public_directory_listing_dashboard(p_listing_id)`      | New read. Returns only unexpired values, same visibility rule as `public_directory_listing`                                                                                                                                                                                                                                               |
| `publish_listing_status(...)`, `set_listing_needs(...)` | Writes by active owner, administrator or publisher of the claimed organization. Database rejects shelter-tier writes on unclaimed listings; public research cannot write status reports                                                                                                                                                   |

This changes the current LP-1 rule that only the organization's own pages may be entered. The owner's 2026-12-29 rule allows other public sources with citation, assumption and highlight; the CL-04 contract needs that update in phase 1.

## Phasing

| Phase                    | Ships                                                                                                             | Database         | Gate                                                                    |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------- | ---------------- | ----------------------------------------------------------------------- |
| **1. Layout**            | New page order, action bar, drop off card, "not shared yet" panel, claim CTA, using today's data                  | None             | Owner approves this design                                              |
| **2. Sources and needs** | Trust labels, amber highlight, needs list, visit and found-pet facts; research batch for Royal Oak area first     | Migration, pgTAP | Batch approval; production load owner-gated                             |
| **3. Shelter updates**   | A two-minute "weekly update" form for claimed shelters (fits #586), status reports, expiry                        | Migration, pgTAP | Claim flow live (#596); reminders by email are a separate send approval |
| **4. Network**           | Roster or feed counts, "I have towels, who needs them?" search across nearby shelters, annual figures if approved | Later design     | Phase 3 data in use; OD-002 for the roster                              |

Phase 1 is front end only. For phase 3, ask two or three pilot shelters whether they will update weekly before building more than the form: empty live tiles are the main risk.

## Owner decisions

| #   | Question                                                                                       | Recommendation                                                                       |
| --- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 1   | Do live counts, fosters needed, space and stray intake come **only** from the claimed shelter? | **Yes**                                                                              |
| 2   | May donation and buy links come from anywhere but the organization's own pages?                | **No**, even with the amber label                                                    |
| 3   | May web search finds be published at all?                                                      | Yes for low-risk facts (hours, events), after a second review, 30-day expiry         |
| 4   | Show state annual figures, including euthanasia, on named shelters?                            | **Not at launch.** Without context (medical, owner-requested) they read as a ranking |
| 5   | When the shelter hasn't shared live data: one panel, or hide the section?                      | **One panel** with the claim button                                                  |
| 6   | Build phase 1 now, ahead of claimed shelters?                                                  | **Yes**                                                                              |
