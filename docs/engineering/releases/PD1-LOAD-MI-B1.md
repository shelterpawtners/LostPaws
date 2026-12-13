# PD-1 load: Michigan batch 1 (published)

Status: **published in production 2026-12-13 for [#513](https://github.com/shelterpawtners/LostPaws/issues/513).** The founder approved preparation ("Yes, prep the import"), the backup and hidden load ("Yes, backup and load") and publishing ("Yes, publish"), each recorded on #513.

Contract: PD-1 in [INTERFACES.md](../INTERFACES.md) and [ORGANIZATION-DIRECTORY-CL-04.md](../../data/ORGANIZATION-DIRECTORY-CL-04.md). The functions were released in R5.2 ([R5.2.md](R5.2.md)).

## What batch 1 loads

Built by `npm run directory:build-import -- --batch mi-2026-12-b1` from `data/public-directory/michigan/*.csv` on `main`.

|                 | Rows    | Notes                                                                                                                                                                                                                                                                                                                                                                        |
| --------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Listings loaded | **192** | 133 shelters, 59 rescues. All from the MDARD registered-shelter list or the organization's own site                                                                                                                                                                                                                                                                          |
| Listings held   | 29      | 19 with `review_flag` (vet clinics, cat cafés and other businesses on the MDARD list: confirm they place animals first); 8 with `confidence` low (third-party sources only, no confirmed address); 2 second locations (Country Cat Lady and Al-Van Humane Society each have two MDARD sites in one postal code, and only one listing per name and postal code can be public) |
| Events loaded   | **5**   | Copper Country Humane (Feb 20), Friends for Animals (May 7), Michigan Humane (May 8), Humane Society of Macomb (Jun 13, Sep 12)                                                                                                                                                                                                                                              |
| Events held     | 7       | 6 have no organizer listing (Friends of DACC ×2, two commercial pet expos, Humane Society of Monroe County, J & J Furry Friend Foundation); 1 was on Dec 12 and is over                                                                                                                                                                                                      |

The builder writes the payloads and the held list (with reasons) to `.ai-runs/public-directory-import/<batch>/` (gitignored).

## Conversions the builder makes

The research CSVs and the PD-1 contract differ in three places. Loading the CSV rows as they are would have rejected or misplaced every event:

1. **Event type:** CSV `adoption` → contract `adoption_event`. Without this, adoption events are rejected (`unsupported_event_type`).
2. **Status:** CSV `upcoming` → contract `scheduled`. Without this, every event is rejected (`unsupported_status`). `unverified` rows are held.
3. **Time zone:** CSV times are Michigan local with no offset. The database reads an offset-less time as UTC, so a 7 PM event would be stored as 2 PM local. The builder adds the America/Detroit offset (-05:00 in winter, -04:00 in summer). A date with no time starts at 00:00 local; the Events pages show the date only.

One data fix in this PR: the Copper Country Humane Society event now names its organizer listing (`mi-houghton-copper-country-humane-society`, same name and city).

## Existing production rows

Production holds 5 hand-entered listings (CB15) and 3 member events (R5.2 checkpoint, #311). The import matches on normalized name and postal code:

- A hand-entered listing with no import key is **linked** (it takes the key and the CSV facts).
- One that already has a source reference is **rejected** with `matches_existing_listing` and left as it is.

Either way no duplicate is created. Member events are not touched: imported events are keyed on `public_research` + `event_key`.

## Local dry run (evidence)

Local stack from `main` 265085b (115 migrations, `db reset`), Supabase CLI 2.117.0, run 2026-12-12. The 5 CB15 listings were entered by hand first (3 with no source reference, 2 with a URL reference), as in production.

| Step                          | Result                                                                                                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Load listings                 | 192 received: 190 created (187 new hidden, 3 linked to the hand-entered rows), 2 `matches_existing_listing` (the two with a URL reference, left unchanged), 0 other rejects |
| Load events                   | 5 created as drafts                                                                                                                                                         |
| Re-run both                   | 190 unchanged, 2 `matches_existing_listing`; 5 events unchanged. No duplicates                                                                                              |
| Publish listings, then events | 187 published, 0 failed; 5 events active                                                                                                                                    |
| Anon reads                    | 192 listings public (5 existing + 187); 5 public-source events; anon `import_directory_listings` refused (401)                                                              |
| Event times                   | 7 PM 20 Feb stored as `2027-02-21T00:00Z` (7 PM EST); summer dates at `04:00Z` (00:00 EDT)                                                                                  |

The first run (before the second-location rule) showed publish refusing the two second locations through the name-and-postal unique index, as designed.

## Production steps (founder yes at each gate)

1. **Backup.** Free Supabase plan, no automatic backups: take a manual data dump and store it in restricted storage.
2. **Pre-check (read only).** `select count(*) from organization_directory_listings` and `select count(*) from events` match the last checkpoint (5 and 3); `select user_id from user_roles where role_code = 'platform_admin' and revoked_at is null` gives the administrator the load runs as (the founder's own account).
3. **Load hidden.** Build with `--admin-uid <that administrator>` and run `load.sql` step 1 (listings), then step 2 (events), each one transaction. Expect 192 received: `created` (including `linked`) plus `matches_existing_listing` adds up to 192 with no other rejects, and 5 events `created`. Stop and review any other reject. Nothing is public yet: new listings load suppressed and events as drafts.
4. **Review.** Spot-check 10 listings and all 5 events in the admin view.
5. **Publish (separate yes: shows real organization names).** `publish_directory_import(<listings job id>)`, then the events job. Check as anon: `select count(*) from organization_directory_listings where listing_status = 'unclaimed'` is 192 and `/events` shows the 5 events.

**Rollback.** Before publish: nothing is public; leave the rows hidden or suppress them with `set_directory_listing_status`. After publish: suppress a listing or event individually. The R5.2 schema rollback script refuses to run once an import job exists; fix forward. Last resort: restore the step 1 backup.

## Production run (2026-12-13)

| Step         | Result                                                                                                                                                                                                                                                |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backup       | `supabase db dump --linked` (data, roles, schema), 145 data tables; checked 5 listings, 3 events, 0 platform import jobs. Stored in the restricted Drive folder "513 - PD-1 Batch 1 Backup Restricted" with a SHA-256 manifest, verified after copy   |
| Pre-check    | 115 migrations including PD-1; 5 listings, all public and all with a URL source reference; 3 events; 0 platform import jobs                                                                                                                           |
| Name check   | Two live listings use other names than the CSV ("Royal Oak Animal Shelter", "Madison Heights Animal Control"). The import matches on name and postal code, so those two CSV rows were left out with `--skip` to avoid a second listing for each place |
| Auth context | Run through `supabase db query --linked -f` (Management API) as the founder's platform-administrator account; context checked first in a rolled-back transaction                                                                                      |
| Listings     | Job `b461d302`: 190 received, 187 created hidden, 3 `matches_existing_listing` (Ferndale Cat Shelter, Animal Welfare Society, Oakland County: left unchanged)                                                                                         |
| Events       | Job `1859f5cb`: 5 received, 5 created as drafts. Local start times 2027-02-20 19:00, then 00:00 on May 7, May 8, Jun 13 and Sep 12                                                                                                                    |
| Public check | Anon read: 5 listings and 0 public-source events, the same as before the load                                                                                                                                                                         |

**Published 2026-12-13** (founder: "Yes, publish"): `publish_directory_import` on job `b461d302` published 187 listings with 0 failed, then job `1859f5cb` published 5 events. Production now has 192 public listings, 0 hidden, and 5 live public-source events. Anon checks: the listing read returns its 100-row cap; a search for "Copper Country" finds the Houghton listing; `/events` shows all 5 with the right dates and "Listed from public sources"; `/directory`, `/events` and `/shelters` return 200.

**Gap seen on the live Directory:** the shelters-and-rescues view loads the first 100 listings by name and then filters by type, so it reads "70 shelters" (there are 131) and listings after about "H" appear only through search. Fix: page the read, or raise its cap, before inviting organizations.

## Not in this batch

- The 29 held listings and 7 held events: research follow-up (confirm each business places animals; find first-party sources; add organizer listings for Friends of DACC, Humane Society of Monroe County and J & J Furry Friend Foundation).
- Display-name clean-up: some MDARD names keep registry casing (for example "Serenity Animal Hospital, P.c."). A cosmetic pass can follow; the import updates names in place on re-run.
- Shelter or rescue type is inferred from the name for many MDARD rows. The claim flow lets each organization correct it.
- Invitations (D5) and the weekly refresh (D6): separately owner-gated.
- Directory paging: the public read returns at most 100 rows per call and the Directory page shows the first 100 with a truncated notice. With 192 listings, people reach the rest through search or the city filter. Paging or a county filter is a follow-up.
