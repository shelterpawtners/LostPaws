# Public shelter and rescue dashboard: design and data plan

**Status: proposal for owner approval. Nothing here is built, loaded or published.** Samples (version 2, 2026-12-29): [sample.html](sample.html) with a city shelter, a foster rescue and an unclaimed page, all fictional with stock photos. Screenshots: [city desktop](sample-maple-desktop.jpg), [city phone](sample-maple-phone.jpg), [rescue desktop](sample-harbor-desktop.jpg), [rescue phone](sample-harbor-phone.jpg), [unclaimed desktop](sample-unclaimed-desktop.jpg), [unclaimed phone](sample-unclaimed-phone.jpg).

Builds on the listing page (`DirectoryListingDetail.tsx`, `DirectoryListingProfile.tsx`), CL-04 / PD-1 / LP-1 ([contract](../../data/ORGANIZATION-DIRECTORY-CL-04.md)) and issues #513, #586 and #596.

## Recommendation

**One fixed layout for every organization, fed by two lanes of data.**

- **Public lane:** facts anyone can check (address, hours, wish-list link, how to help, events), plus, by owner decision 2026-12-29, the organization's logo, photos and the pet count on its own website. Shown on unclaimed pages with a source and date.
- **Shelter lane:** fosters needed, space, stray intake, urgency and announcements. Only a claimed, verified organization can publish these. They expire. Once claimed, its pet counts replace the public one.

| Option                                                    | For                                                                                             | Against                                                                                      |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **A. Two lanes, fixed layout (recommended)**              | Useful on day one for unclaimed pages; never guesses; gives shelters a concrete reason to claim | Live tiles stay empty until shelters join                                                    |
| B. Estimate live numbers from public or third-party pages | Looks full at launch                                                                            | Stale or wrong counts and "full" labels could mislead donors and damage a named organization |
| C. Claimed shelters only get the dashboard                | Simplest to trust                                                                               | Unclaimed pages, which is nearly all of them now, stay a plain contact card                  |

**Pet data:** how counts and photos are collected, the weekly job and the unclaimed-page notice are in [PET-DATA-PLAN.md](PET-DATA-PLAN.md).

## The page, in order

One template, top to bottom. It reads as the organization's story: what is new, who they are, how they are doing, who is waiting, how to help.

1. **Newest announcement:** one dated line at the very top (claimed pages).
2. **Identity:** cover photo, logo, name, their own line, type, city, claim state, four actions.
3. **Right now banner:** pets ready to adopt, foster homes needed, space, new strays, with icons and the update time.
4. **News and coming up:** announcements newest first, then dated events.
5. **Meet the pets:** photo, name, age, days waiting, link to ask.
6. **What they need:** wish-list items with icons and buy links, beside **Drop off here**.
7. **Ways to help**, beside **Found or lost a pet**.
8. **How to adopt:** three steps, fee, application.
9. **About:** their story and whom they serve.
10. **Follow, sources, corrections.**

**Consistency and empty states.** Order, icons and controls never change. A section with no data is hidden (existing owner direction: hide blank fields), except **Right now** (one "not shared yet" panel) and **Drop off here** (says "Call before you bring anything" when unknown). A foster rescue shows "No public drop-off" and "Arrange a handoff" in that slot, and "Foster space" and "Owner surrenders" in the banner.

## Brand kit

Only these values change per organization; layout, type, icons and status colours stay fixed, so pages stay recognizably one site.

| Value                          | Claimed page                                                 | Unclaimed page                                                   |
| ------------------------------ | ------------------------------------------------------------ | ---------------------------------------------------------------- |
| Logo                           | Uploaded by the shelter                                      | From its own website, credited                                   |
| Brand colour, deep shade, tint | Chosen by the shelter; darkened until white text reaches 7:1 | Taken from its website, same contrast rule; site navy if unclear |
| Cover photo and pet photos     | Uploaded or synced with permission                           | From its own website, credited and linked                        |
| Own line and story             | Written by the shelter                                       | None                                                             |
| Announcements                  | Written by the shelter                                       | Public-source events only                                        |

**Owner decision 2026-12-29:** show logos and photos on unclaimed pages as soon as possible, without waiting for a claim. The recommendation had been to wait for permission: logos and photos belong to the organization or photographer. Safeguards that keep the decision:

- Only from the organization's own website, never from Petfinder or Adopt-a-Pet, including their widgets on that website.
- Every page says "Not claimed, not affiliated", credits the source and offers "Ask us to remove or correct this". Removal is same day.
- No photos of identifiable children or of people's homes.
- Using others' images is on the legal review list.

## Pet listings: what can be integrated

Checked by web search and page reads on 2026-12-29. Terms can change; confirm before building.

| Route                                              | Finding                                                                                                                                                                                            | Verdict                                          |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Petfinder API                                      | [Decommissioned after 2025-12-02](https://help.petfinder.com/s/article/Petfinder-Site-Upgrade-and-Maintenance-December-2025) (search result excerpt); Petfinder offers its own list widget instead | Not available                                    |
| Weekly scrape of Adopt-a-Pet                       | [Terms](https://www.adoptapet.com/terms-of-service) forbid any robot or manual process to copy or summarize the site, and framing it                                                               | **Do not** without written permission            |
| Weekly scrape of Petfinder                         | [Terms](https://www.petfinder.com/terms-of-service/) forbid incorporating reproductions into another website; user-content areas also forbid robots                                                | **Do not** without written permission            |
| Shelter's software, with their own key             | [Shelterluv has an API](https://help.shelterluv.com/hc/en-us/articles/26162896434843-Shelterluv-API-Overview) with scoped keys and publishable animals. Other vendors not checked                  | **Best route** for claimed shelters              |
| RescueGroups.org public API                        | [API exists](https://api.rescuegroups.org/v5/public/docs) for adoptable pets; reuse terms **not checked**; covers only organizations that publish there                                            | Check terms, then pilot                          |
| Weekly read of the shelter's **own** website       | Count, names, species, photos, link. Each site's terms and robots rules need checking; skip a site that forbids it                                                                                 | **Yes, as soon as possible** (owner, 2026-12-29) |
| Shelter uploads a list or CSV in the weekly update | No third party                                                                                                                                                                                     | Always works                                     |
| Plain link to their Petfinder or Adopt-a-Pet page  | Allowed by Petfinder's linking policy for links to their site                                                                                                                                      | Use now, including unclaimed pages               |

**Plan:** link out now; read each shelter's own website weekly for the count and photos; connect claimed shelters through their own software key or an upload. Keys stay on the server. A list embedded from Petfinder or Adopt-a-Pet is not copied: link to it instead, so some shelters will show no count. Partner access requests are drafted and in the backlog ([outreach draft](INTEGRATION-PARTNER-OUTREACH.md), [#745](https://github.com/shelterpawtners/LostPaws/issues/745)), to send after MVP, legal review and business registration.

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

| Metric                                                        | Who supplies it                                                                     | Goes stale when                                  | Then / when unknown                                                                            |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Pets ready to adopt (dogs, cats, other)                       | Shelter or its authorized feed; before a claim, the count listed on its own website | Own-site count 14 days; shelter count 14 days    | Labelled "Listed on their website, checked [date]". Unknown: link to their adoptable-pets page |
| Foster homes needed (by kind)                                 | Shelter only                                                                        | 14 days                                          | "Not shared". The general "Become a foster" link stays. Zero shows as "None needed right now"  |
| Space, per species: Room / Filling up / Full / Over capacity  | Shelter only                                                                        | 7 days                                           | Hidden value, "Not shared recently". Never defaults to Room                                    |
| New strays, per species: Taking / By appointment / Not taking | Shelter only                                                                        | 7 days                                           | "Call first"                                                                                   |
| Wish-list items                                               | Own site (no priority) or shelter (Urgent / Needed)                                 | Urgent 14 days, other 90                         | Urgency drops first; then the item hides. Keep the org's wish-list link                        |
| Drop-off address and hours                                    | Own site or shelter; city or county page with amber label                           | Recheck 90 days; amber after 180; hide after 365 | "Call before you bring anything"                                                               |
| Items not accepted                                            | Own site or shelter                                                                 | 180 days                                         | Hidden                                                                                         |
| Found or lost pet contact                                     | City or county page (the authoritative source here)                                 | 180 days                                         | County contact                                                                                 |
| Adoption fee, process, requirements                           | Own site or shelter                                                                 | 180 days                                         | "Ask the shelter"                                                                              |
| Events                                                        | Existing events (`directory_listing_id`)                                            | After the date                                   | Section hidden                                                                                 |
| Last update (freshness)                                       | System                                                                              | n/a                                              | "Never updated by the shelter"                                                                 |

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
- Stock or placeholder photos never appear on a real organization's page.
- A shelter's "Full" or "Over capacity" is its own statement, shown with its date.

## Data model

Additive to LP-1. RPC-only access, as today.

| Object                                                  | Change                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `directory_listing_profile_items`                       | Add `source_tier` (`shelter`, `own_site`, `government`, `other_public`, `web_search`), `assumption` (required for the last three), `reviewed_by`, `reviewed_at`, `expires_at`. `checked_at` already stores time. New section `visit`: `dropoff_address`, `dropoff_hours`, `dropoff_instructions`, `not_accepted`, `found_pet`, `lost_pet` |
| `directory_listing_needs` (new)                         | `listing_id`, `label`, `category`, `priority` (null unless from shelter), `buy_url`, `dropoff_ok`, source fields as above                                                                                                                                                                                                                 |
| `directory_listing_status_reports` (new, append-only)   | `listing_id`, `species`, `adoptable_count`, `fosters_needed`, `space_level`, `stray_intake`, `reported_by`, `reported_at`, `expires_at`. Null means unknown, 0 means zero                                                                                                                                                                 |
| `directory_listing_brand` (new)                         | `listing_id`, `logo_path`, `cover_path`, `brand_color`, `tagline`, `story`, `permission_basis`, `approved_at`. Images in a public storage bucket, written only by the claimed organization or an administrator with recorded permission                                                                                                   |
| `directory_listing_posts` (new)                         | `listing_id`, `title`, `body`, `link`, `posted_at`, `expires_at`; claimed organization only                                                                                                                                                                                                                                               |
| `directory_listing_pets` (new, later)                   | `listing_id`, `source`, `external_id`, `name`, `species`, `age_text`, `intake_date`, `photo_url`, `profile_url`, `synced_at`; separate from private pet and PawsPort records                                                                                                                                                              |
| `public_directory_listing_dashboard(p_listing_id)`      | New read. Returns only unexpired values, same visibility rule as `public_directory_listing`                                                                                                                                                                                                                                               |
| `publish_listing_status(...)`, `set_listing_needs(...)` | Writes by active owner, administrator or publisher of the claimed organization. Database rejects shelter-tier writes on unclaimed listings; public research cannot write status reports                                                                                                                                                   |

This changes the current LP-1 rule that only the organization's own pages may be entered. The owner's 2026-12-29 rule allows other public sources with citation, assumption and highlight; the CL-04 contract needs that update in phase 1.

## Phasing

| Phase                    | Ships                                                                                                                                                     | Database                  | Gate                                                                 |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | -------------------------------------------------------------------- |
| **1. Layout**            | New page order, identity block with initials, actions, drop off card, "not shared yet" panel, claim button, link to their adoptable pets, existing events | None                      | Owner approves this design                                           |
| **2. Sources and needs** | Trust labels, needs list, visit and found-pet facts; **own-website pet counts, logos and photos**, Royal Oak area first                                   | Migration, storage, pgTAP | Batch approval; production load owner-gated                          |
| **3. Claimed shelters**  | Brand kit, announcements, weekly status form (fits #586)                                                                                                  | Migration, storage, pgTAP | Claim flow live (#596); reminder emails are a separate send approval |
| **4. Pets**              | One pilot shelter's feed or upload, pet cards                                                                                                             | Migration, scheduled job  | Shelter's written permission; terms checked                          |
| **5. Network**           | "I have towels, who needs them?" across nearby shelters; annual figures if approved                                                                       | Later design              | Phase 3 data in use                                                  |

Phase 1 is front end only and will look like the unclaimed sample. Ask two or three pilot shelters whether they will update weekly, and which pet software they use, before phase 3.

## Owner decisions

| #   | Question                                                                                   | Recommendation                                    | Status                                                                |
| --- | ------------------------------------------------------------------------------------------ | ------------------------------------------------- | --------------------------------------------------------------------- |
| 1   | Do live counts, fosters needed, space and stray intake come only from the claimed shelter? | Yes                                               | Open for fosters, space and intake; counts changed by decision 7      |
| 2   | May donation and buy links come from anywhere but the organization's own pages?            | No                                                | Open                                                                  |
| 3   | May web search finds be published at all?                                                  | Low-risk facts only, second review, 30-day expiry | Open                                                                  |
| 4   | Show state annual figures, including euthanasia, on named shelters?                        | Not at launch                                     | Open                                                                  |
| 5   | Unclaimed page with no live data: one panel, or hide the section?                          | One panel with the claim button                   | Open                                                                  |
| 6   | Build phase 1 now?                                                                         | Yes                                               | Open                                                                  |
| 7   | Show the pet count from a shelter's own website before it claims?                          | Ask first                                         | **Decided 2026-12-29: yes, as soon as possible**                      |
| 8   | Logos and photos only after a claim or written permission?                                 | Yes                                               | **Decided 2026-12-29: no, show them as soon as possible**             |
| 9   | Ask Petfinder and Adopt-a-Pet for partner access?                                          | Yes                                               | **Decided 2026-12-29: yes, after MVP, legal review and registration** |

## Design review of version 1 (2026-12-29)

Impeccable critique, single context (no review subagents, to save credits), plus its detector. Version 1 had no organization identity, buried the news, showed no pets or imagery, gave live status little weight and relied on text lists. Version 2 addresses these. Left open: the detector's advisory notes on two off-scale font sizes and one corner radius. Not checked: keyboard walk-through, screen reader, real shelter photos at their real quality.
