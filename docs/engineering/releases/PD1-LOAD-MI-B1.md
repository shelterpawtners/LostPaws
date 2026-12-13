# PD-1 load: Michigan batch 1 (prepared, not run)

Status: **prepared 2026-12-12 for [#513](https://github.com/shelterpawtners/LostPaws/issues/513). Nothing here has been run against production.** The founder approved preparation only ("Yes, prep the import", recorded on #513). Each production step below needs its own yes.

Contract: PD-1 in [INTERFACES.md](../INTERFACES.md) and [ORGANIZATION-DIRECTORY-CL-04.md](../../data/ORGANIZATION-DIRECTORY-CL-04.md). The functions were released in R5.2 ([R5.2.md](R5.2.md)).

## What batch 1 loads

Built by `npm run directory:build-import -- --batch mi-2026-12-b1` from `data/public-directory/michigan/*.csv` on `main`.

|                 | Rows    | Notes                                                                                                                                                                                             |
| --------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Listings loaded | **194** | 134 shelters, 60 rescues. All from the MDARD registered-shelter list or the organization's own site                                                                                               |
| Listings held   | 27      | 19 with `review_flag` (vet clinics, cat cafés and other businesses on the MDARD list: confirm they place animals first); 8 with `confidence` low (third-party sources only, no confirmed address) |
| Events loaded   | **5**   | Copper Country Humane (Feb 20), Friends for Animals (May 7), Michigan Humane (May 8), Humane Society of Macomb (Jun 13, Sep 12)                                                                   |
| Events held     | 7       | 6 have no organizer listing (Friends of DACC ×2, two commercial pet expos, Humane Society of Monroe County, J & J Furry Friend Foundation); 1 was on Dec 12 and is over                           |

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

See the checkpoint on #513 for the run: local stack from `main`, the 5 CB15 rows entered by hand first, then the generated `load.sql`, then a re-run to prove idempotency, then `publish_directory_import` and an anon read.

## Production steps (founder yes at each gate)

1. **Backup.** Free Supabase plan, no automatic backups: take a manual data dump and store it in restricted storage.
2. **Pre-check (read only).** `select count(*) from organization_directory_listings` and `select count(*) from events` match the last checkpoint (5 and 3); `select user_id from user_roles where role_code = 'platform_admin' and revoked_at is null` gives the administrator the load runs as (the founder's own account).
3. **Load hidden.** Build with `--admin-uid <that administrator>` and run `load.sql` step 1 (listings), then step 2 (events), each one transaction. Expect `created` 189 to 194 (the rest `linked` or `matches_existing_listing`), `rejected` 0 otherwise, and 5 events `created`. Nothing is public yet: new listings load suppressed and events as drafts.
4. **Review.** Spot-check 10 listings and all 5 events in the admin view.
5. **Publish (separate yes: shows real organization names).** `publish_directory_import(<listings job id>)`, then the events job. Check as anon: `public_directory_listings()` returns about 199 rows and `/events` shows the 5 events.

**Rollback.** Before publish: nothing is public; leave the rows hidden or suppress them with `set_directory_listing_status`. After publish: suppress a listing or event individually. The R5.2 schema rollback script refuses to run once an import job exists; fix forward. Last resort: restore the step 1 backup.

## Not in this batch

- The 27 held listings and 7 held events: research follow-up (confirm each business places animals; find first-party sources; add organizer listings for Friends of DACC, Humane Society of Monroe County and J & J Furry Friend Foundation).
- Display-name clean-up: some MDARD names keep registry casing (for example "Serenity Animal Hospital, P.c."). A cosmetic pass can follow; the import updates names in place on re-run.
- Shelter or rescue type is inferred from the name for many MDARD rows. The claim flow lets each organization correct it.
- Invitations (D5) and the weekly refresh (D6): separately owner-gated.
