# Getting shelter pet data: short and long term plan

Status: proposed, 2026-12-29. Nothing is built and no data is stored.

## What local shelter sites actually publish

One automated fetch per page on 2026-12-29, 14 sites around Royal Oak. Lists that load only in the browser may be missed, so confirm each before collecting.

| How pets are listed               | Sites                                                                                                                      | Weekly job can read it?                   |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| On the organization's own pages   | Michigan Animal Rescue League, Michigan Humane (its pages reference Petango), Bloomfield Township, K-9 Stray Rescue League | **Yes**, after checking each site's terms |
| Link to or embed from Adopt-a-Pet | **Royal Oak**, Oakland County, Humane Society of Macomb                                                                    | No                                        |
| Petfinder                         | Animal Welfare Society, Hazel Park                                                                                         | No                                        |
| Other third party                 | New Beginnings (Shelterluv and Adopt-a-Pet), Ferndale Cat Shelter (Wagtopia), Canine Companions (RescueGroups reference)   | Only with the shelter's key or permission |
| No list found                     | Madison Heights, Almost Home                                                                                               | Confirm by hand                           |

About 4 of 14 can be read automatically. Royal Oak, the pilot city, is not one of them.

**Why not read the embedded lists anyway:** a program can load them, but it is still copying from Petfinder or Adopt-a-Pet, which their terms forbid (Adopt-a-Pet also forbids manual copying). It could get us blocked or refused the partner access we plan to request.

## Short term (now to MVP launch)

| Step               | What happens                                                                                                                                                                                                   | Covers             |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| 1. Weekly read     | Own-page lists only: count by species, names, date first seen, profile links; photos only with permission                                                                                                      | The readable sites |
| 2. Ask the shelter | A one-page email or visit: "May we show your pets? Send your software's key, an export, or use a 2-minute weekly form." The shelter owns this information and can give it to us directly. Start with Royal Oak | Everyone else      |
| 3. Link out        | "See adoptable pets" button to their Petfinder or Adopt-a-Pet page, no count                                                                                                                                   | Until they answer  |

Every number shows **"Data refreshed as of [date]"** and its source.

Asking is the fastest route to the pilot city: it needs a yes from one organization, not from a platform. Sending is owner-only.

## Long term (after launch)

1. Claimed shelters connect their software with their own key (Shelterluv first; [its API](https://help.shelterluv.com/hc/en-us/articles/26162896434843-Shelterluv-API-Overview) has scoped keys). Refresh daily.
2. RescueGroups.org feed: its terms permit display with conditions, so apply for a key now (see [permissions](PERMISSIONS-AND-SOURCES.md)).
3. Petfinder and Adopt-a-Pet partner access ([#745](https://github.com/shelterpawtners/LostPaws/issues/745)).
4. The claimed dashboard becomes the source: fosters, space, needs and news that no listing site has.

## How the weekly job works

```mermaid
flowchart LR
  A[Source list: allowed sites only] --> B[Weekly job]
  B --> C{Looks right?}
  C -- yes --> D[Supabase: dated snapshot]
  C -- no --> E[Keep last value, flag for review]
  D --> F[Page: Data refreshed as of date]
```

| Part         | Design                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------- |
| Source list  | `directory_listing_sources`: listing, page address, method, terms checked on, allowed yes/no            |
| Snapshot     | `directory_listing_pet_snapshots`: listing, counts, pets, source address, checked at                    |
| Scheduler    | Supabase Cron calling an Edge Function                                                                  |
| Safety       | Obey robots.txt; skip on a fetch error; hold for review if a count hits zero or moves by more than half |
| Expiry       | Hide the number after 14 days without a good read                                                       |
| Photos       | Only with permission or a licensed feed (see PERMISSIONS-AND-SOURCES.md)                                |
| Environments | Build and prove on dev. Production migration and first load need owner approval                         |

## Notice for unclaimed pages and the site disclaimer

Draft, in the founder's wording. **Legal review must confirm "within our rights" before this goes live:** a public page is not a licence to reuse its images, and the notice does not give permission.

> We only show logos and images pulled from public sources, and use them as shared public information within our rights. They belong to their owners. If you are the owner and want something removed, contact us. If this is your shelter, claim this page.

Buttons: **Ask us to remove it** and **Claim this shelter page**. Removal is same day, so the contact address must be monitored. The same text goes into the site disclaimer when the page is built.
