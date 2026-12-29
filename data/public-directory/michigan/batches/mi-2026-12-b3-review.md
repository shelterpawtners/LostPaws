# Review sheet: mi-2026-12-b3 (Wayne, Oakland, Macomb)

Researched 2026-12-29 for issue #513. **Nothing is loaded.** Production needs the owner's separate approval.

## Counts

| Result                               | Rows                                                                  |
| ------------------------------------ | --------------------------------------------------------------------- |
| Ready in the batch                   | 35 (32 updates to loaded listings, 3 new); 28 high, 7 medium          |
| By type                              | 18 rescue, 17 shelter                                                 |
| By county                            | Wayne 18, Oakland 10, Macomb 7                                        |
| Doubtful, left out                   | 16 (below)                                                            |
| Duplicates or lookalikes in the file | 0                                                                     |
| Adopt / ways-to-help notes           | 33 / 29 in `mi-2026-12-b3-adopt-help.csv` (research only, not loaded) |

Checks: `validate-public-directory.mjs` passed (2 warnings about past events, not from this batch). Import `review` and `build` ran against the local mirror saved after batch 1, not a fresh production read. `dry-run` was not run (needs a local database). Links were not re-checked with `--check-urls`.

## Before you approve

**Updates change live pages at load time.** The load keeps a published listing published and replaces its name, type, address, phone, email, website and source. A blank cell clears the stored value. Only new rows stay hidden until published.

| Change to a live listing | Items                                                                                                                                                                                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Names                    | Wyandotte Animal Adoption Center; Michigan Humane (Detroit, Westland); Woodhaven and Trenton Animal Control Shelter; ReJoyceful Animal Rescue; T.A.I.L.S., Inc.; D.A.W.G. (capitals)                                                                                |
| Phones                   | New Beginnings (248) 543-4070; Detroit Dog Rescue (313) 458-8014; ReJoyceful (586) 329-4404; Michigan Humane (866) 648-6263 (both); Misfit Angels (586) 339-5443 added                                                                                              |
| Address                  | Grosse Pointe Animal Adoption Society 20542 Harper Ave; Michigan Anti-Cruelty Society city typo fixed                                                                                                                                                               |
| Sources disagree         | Canine Companions and Detroit Dog Rescue (PO box vs street); Misfit Angels (Port Huron PO box vs Eastpointe); phone variants for Bloomfield Township, Detroit Animal Care, Taylor, Hazel Park; Humane Society of Macomb (Utica vs Shelby Twp). Stored address kept. |
| Website only             | Sterling Heights police and Downriver Central Animal Control take in strays but are not places to adopt                                                                                                                                                             |

## Five records to spot-check

| Organization                             | Check                           | Source                                      |
| ---------------------------------------- | ------------------------------- | ------------------------------------------- |
| New Beginnings Animal Rescue (Royal Oak) | phone (248) 543-4070            | https://www.nbarmichigan.org/adopt.html     |
| Michigan Animal Rescue League (Pontiac)  | (248) 335-9290, apply to adopt  | https://marl.org/adopt/process-application/ |
| Almost Home Animal Rescue (new)          | (248) 200-2695, West Bloomfield | https://almosthomeanimals.org/contact-us/   |
| Detroit Dog Rescue                       | phone (313) 458-8014            | https://detroitdogrescue.com/contact/       |
| Humane Society of Macomb (Shelby Twp)    | (586) 731-9210                  | https://humanesocietyofmacomb.org/adopt/    |

The other new rows are SAFARI (Novi, medium: third parties say Livonia) and Heavenly Paws of Michigan (city from a third party only).

## Doubtful: not in the batch, rows unchanged

**Live today and possibly wrong. Recommendation: review and hide until confirmed.**

| Listing                       | Why                                                                      |
| ----------------------------- | ------------------------------------------------------------------------ |
| City of Southfield shelter    | A 2019 city page says the city partnered with the Oakland County shelter |
| City of Warren police shelter | City page says recovered animals are moved to a shelter in Mount Clemens |
| City of Livonia               | City FAQ says strays go to Michigan Humane under contract                |
| City of Oak Park              | Unclaimed dogs and cats move to Michigan Humane after 4 to 7 days        |

**Unverified**

| Listing                    | Why                                                                                                   |
| -------------------------- | ----------------------------------------------------------------------------------------------------- |
| Black Cat Society          | No official site found                                                                                |
| Make A Difference Rescue   | Site unreachable                                                                                      |
| Michigan Animal Initiative | Link page only                                                                                        |
| Mutts of Motown            | Facebook only                                                                                         |
| Happy Tails                | **Its domain now serves gambling spam**; do not link it                                               |
| Furget Us Not              | Official site works (furgetusnotrescue.org, (248) 667-8386) but sources split Shelby Twp / Hazel Park |
| Berkley shelter            | City page unreachable; may run no adoption program                                                    |
| Romulus                    | City site refused the request                                                                         |
| Grosse Ile                 | Site's robots rules disallow reading                                                                  |
| Paws for Life              | Its site says adoption is paused; not added                                                           |
| Haven of Love alias        | "Poet Dog Rescue" is the same group; not added separately                                             |
| Flagged non-shelter rows   | Rosie's, Serenity, Avocato, Bar[k], Grosse Pointe Animal Clinic, Malu stay held                       |

Not researched yet: Brownstown, River Rouge, City of Wayne, Flat Rock, Inkster, Eastpointe, Mount Clemens.

## Load steps (each needs the owner's yes)

Run from the repo root. `<dir>` is restricted storage outside the repo.

1. Manual production backup ([runbook](../../../../docs/engineering/releases/PD1-LOAD-MI-B1.md)).
2. Read-only snapshot: `supabase db query --linked -f scripts/sql/export-directory-listings.sql`, saved as `snapshot.json`.
3. `npm run directory:import -- review --batch mi-2026-12-b3 --existing snapshot.json --source data/public-directory/michigan/batches/mi-2026-12-b3.csv --out <dir>`, then record the decisions.
4. `npm run directory:import -- build --batch mi-2026-12-b3 --source data/public-directory/michigan/batches/mi-2026-12-b3.csv --admin-uid <founder admin uid> --out <dir>`
5. **Load:** `supabase db query --linked -f <dir>/load.sql`. Updates go live here.
6. **Publish the new rows** (separate yes): `publish_directory_import(<job id>)`.

Rollback: `rollback.sql` hides listings and never deletes them; restore updated fields from the backup.
