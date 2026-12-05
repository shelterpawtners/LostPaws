# Demo rebaseline: plan in plain language

Status: **prepared and rehearsed locally. Not run anywhere hosted.** Running it on production needs a separate founder approval of the exact inventory it prints (#325, December 5 decision "Prepare a rebaseline plan for after R1").

## What it does

Production (`shelterpawtners-dev`) holds demo and test content from development: demo businesses and their offers, test offers left by hosted QA runs, demo pets, the "R1 Smoke Pet" and the claims and redemptions made while testing. The rebaseline removes that content, removes the photos and files that belong to it, and adds back a small, clearly labelled demo set from this folder.

**Every login stays.** There are 102 accounts and 46 tables that point at people's profiles. The script never touches `auth.users` or `public.profiles`, and it stops and undoes everything if either count changes. A person who belonged to a removed demo business keeps their login; only that membership goes.

## What counts as demo (the one place to change it)

In `demo_rebaseline.sql`, section 0:

- anything flagged demo in the database (`is_demo`);
- businesses, offers and pets whose names match the test patterns `Hosted QA %`, `QA golden-path%`, `R1 Smoke%`, `Playwright%`, `E2E %`;
- any id the founder adds to the three "extra ids" lists after reading the inventory;
- everything that hangs off those: a removed business's offers, catalog, sides, profile, locations and events; claims, redemptions and demo accrual records of removed offers or pets.

Anything else is **kept** and printed in a "kept for review" list, so nothing a real person made is removed without the founder seeing it first (#355 CLAUDE-8, PARKED).

## How it runs (about 15 minutes, in this order)

1. **After R2.** The script needs the R2 schema and refuses to run before it.
2. **Inventory (read-only).** Run `demo_rebaseline.sql` as it is (mode `inventory`). It prints the counts (`expected_counts`), every business, offer and pet it would remove with the reason, everything it keeps, and the storage files. Nothing changes.
3. **Founder approval.** The founder reads the lists and approves the exact counts, or adds or removes ids and runs the inventory again.
4. **Apply.** Set mode `apply` and paste the approved `expected_counts`. One transaction: if anything differs from the approval, or any check fails, nothing changes.
5. **Files.** Export `private.rebaseline_storage_paths` to `paths.json` and run `node supabase/rebaseline/remove-storage.mjs paths.json` (dry run), then with `--apply`. Supabase only allows file removal through its Storage API. Profile pictures are never touched.
   `psql "$DB_URL" -Atc "select coalesce(json_agg(json_build_object('bucket_id',bucket_id,'name',name)),'[]') from private.rebaseline_storage_paths" > paths.json`
6. **Reseed.** `psql "$DB_URL" -v ON_ERROR_STOP=1 -v demo_owner=<profile id> -f supabase/rebaseline/demo_seed.sql` adds three labelled demo businesses ("Demo · ..."), two published demo offers, a small catalog and published profiles. It creates no login, pet or claim. Running it twice changes nothing.
7. **Check.** Marketplace and directory load; a founder phone check; drop `private.rebaseline_storage_paths`.

## Safety built in

- Inventory mode changes nothing.
- Apply mode refuses unless the counts equal the approved inventory, so it cannot remove more than was approved, and a second run is refused.
- One transaction: all or nothing. The append-only and guard triggers on the affected tables are switched off only inside that transaction and checked back on before it commits; foreign keys stay on throughout.
- Logins and profiles are counted before and after; any change aborts.
- An audit row (`platform.demo_rebaseline`) records the counts.
- Recovery: Supabase's daily backup is not available on the free plan, so take a manual backup (`supabase db dump --linked --data-only`) right before step 4, as for R1.

## Rehearsal (local only)

On a disposable local stack rebuilt like production: the R1 production schema dump, the R1 migrations, R2, reference data and storage policies from a clean replay of `main`, plus synthetic data shaped like production (102 logins, demo and real businesses, a hosted-QA test offer under a real business, the smoke pet, claims, a redemption, photos):

- Inventory listed 5 businesses, 3 offers, 3 pets, 2 claims, 1 redemption and 3 files, and kept the real business, its real offer, the real pet and its photo.
- Apply removed exactly those. Logins 102 → 102, profiles 102 → 102, no trigger left off, audit row written. A second apply with the old counts was refused.
- An apply in the wrong order (tokens before claims) was refused by a foreign key and changed nothing; the order is fixed.
- The storage script removed the 3 listed files through the local Storage API and left the kept files and the profile picture.
- The reseed created 3 demo businesses and 2 published offers; a second run changed nothing.

## Open founder decisions (#355)

- **CLAUDE-8 (PARKED):** whether to also remove content that is not flagged demo and does not match a test name (for example businesses created by testers in the live app). Default: kept and listed.
- **CLAUDE-9 (PARKED):** whether the live site should show the reseeded demo set. Today's demo isolation hides demo-flagged content from the public Marketplace and directory, so after the rebaseline the public lists show only non-demo content.
- **CLAUDE-7 (ASSUMED):** the demo businesses are owned by the account given as `demo_owner` (recommended: the founder's administrator account).
