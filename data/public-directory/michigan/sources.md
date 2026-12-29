# Source log (Michigan public directory)

One entry per research batch. Newest first.

## 2026-12-29 · B3 Wayne, Oakland, Macomb contacts · issue #513

- Opened each organization's own site or its city or county page (robots rules respected); web search used for discovery only. Per-row source and date are in `organizations.csv`.
- Rows: 33 updated, 2 added (Almost Home, SAFARI). Batch of 35 in `batches/mi-2026-12-b3.csv`; adopt and help notes beside it; doubtful records and gaps in `batches/mi-2026-12-b3-review.md`.
- Nothing loaded into any database.

## 2026-12-10 · D3 Michigan events, fundraisers and news · issue #513

- **Blocker:** this session's network policy refused every organization host (michiganhumane.org, metrodetroitanimals.org, friendsofdacc.org, humanesocietyofmacomb.org, hshv.org, runsignup.com, bissellpetfoundation.org and others), both by direct fetch and through the fetch tool. No first-party page was opened in D3.
- Method used instead: web search only. Every new row is `status=unverified`, `checked_on` blank, and its note starts with `UNVERIFIED`. `source_url` is the page the search index cited, not a page read. Weekdays of all dates were checked and match the published day.
- Rows: events 2 -> 20 (18 new: 10 Metro Detroit, 8 elsewhere in Michigan; 10 adoption, 8 fundraiser; 0 clinic days found). News 0 -> 11 (2026 items on 6 listed orgs; 9 blog candidates). `blog-ideas.md` added (5 ideas).
- Fixed: the D1 TAILGATE row pointed to `mi-wayne-the-michigan-humane-society`, which does not exist; now `mi-wayne-the-michigan-humane-society-detroit`.
- Organizers not in `organizations.csv` (candidates for the org owner, not added here): Friends of Detroit Animal Care & Control, Humane Society of Monroe County, Copper Country Humane Society, New Hope Pet Rescue, J & J Furry Friend Foundation.
- Gaps: target was about 80 events; most 2027 calendars are not yet published (orgs post 2 to 3 months ahead), and no low-cost clinic dates for Dec 2026 to 2027 surfaced. Next: re-run with network access, open each `source_url`, set `checked_on` and `status=upcoming|past`, then sweep org calendars again in late January 2027.

## 2026-12-10 · seed

- Copied the five high/medium rows from docs/data/SHELTER-PRELOAD-ROYAL-OAK.md (checked 2026-12-09). Low-confidence Animal House row and Michigan Humane left out pending the CB15 owner review.
- Anchor source identified: MDARD registered shelter directory (about 212 registered shelters per a 2025 MDARD release). Table loads dynamically; open it in a browser.
- Gaps: every row still needs `mdard_registered` checked against the MDARD list.

## 2026-12-10 · D1 Metro Detroit (Wayne, Oakland, Macomb) · issue #513

- Opened: MDARD registered shelter directory (all 218 statewide rows read in-browser; 58 in these three counties, including the 5 seed rows, which now have `mdard_registered=yes`). Michigan Humane events calendar. Misfit Angels Rescue site. I Heart Dogs gala page. Discovery only: web search over Petfinder/Adopt-a-Pet/Best Friends/Hale Pet Door listings.
- Rows: organizations 5 -> 64 (53 MDARD shelters/registrants added, 6 rescues added: 1 medium, 5 low). Events 2 (1 upcoming, 1 past). News 0.
- Type (`shelter` vs `rescue`) for MDARD rows is inferred from the name and is not yet checked against each org's own site; the MDARD list gives no control/protection class, so `mdard_class=control` is set only for government bodies. Treat all `confidence=medium` MDARD rows as needing a first-party pass.
- MDARD list includes veterinary practices (Serenity Animal Hospital, Grosse Pointe Animal Clinic) and cafes (Rosie's Kitty Catfe, Avocato, Malu Cat Cafe, Bar[K] Nation); noted for owner review before any are shown publicly.
- Madison Heights shelter phone differs between seed and MDARD list; seed value kept, MDARD value in notes. MDARD lists Royal Oak phone with a typo; seed value kept.
- Gaps: first-party visits for ~50 MDARD rows (website, adoption URL, email, species); only 1 of 6 new rescues confirmed first-party; no news items captured; few events (most orgs post on Facebook or have no calendar; Michigan Humane showed only one upcoming item); rescues not on MDARD (Heavenly Paws, Furever Tails, SAFARI, POET, Animal Pals, Peace Love and Paws) still to be confirmed; IRS EO BMF pass not started.

## 2026-12-10 · D2 statewide shelters (outside Wayne, Oakland, Macomb) · issue #513

- Access limit: this session's network blocks michigan.gov and every org and county site tried (14 first-party sites, all refused), so no page was opened directly. MDARD rows were read from search-engine excerpts of the MDARD list page and of the older MDARD by-county PDF (about 2024). Every new row is therefore `confidence=low`, with that provenance in `notes`; rows seen only in the older PDF point `source_url` at the PDF.
- Rows: organizations 64 -> 198 (134 added: 91 `shelter`, 43 `rescue`; 125 priority B, 9 priority C in the Upper Peninsula). All `mdard_registered=yes`; `mdard_class=control` only for government bodies. Events and news not touched (owned by another session).
- Coverage: all ten priority counties (Washtenaw, Livingston, Genesee, Kent, Ingham, Kalamazoo, Ottawa, Saginaw, Monroe, St. Clair) plus 49 other counties.
- Flagged for owner review before public display: 3 veterinary practices, 9 cafes or lounges, 1 business (Doggie Play Zone), 1 farm education center (Critter Barn). Trinity Acres Rescue is registered to an individual; the person's name is not recorded.
- Conflicts noted in rows: Manistee (Homeward Bound vs Manistee County Animal Shelter), Sanilac street number, Cozy Cats address, Big Lake Humane Society former name, Kelly's Kritters county, Hard Licker Ranch county, Arenac city spelling.
- Gaps: no first-party pass (website, email, adoption URL, species all blank); 4 rows lack a phone and 6 lack a city; no MDARD row found in excerpts for St. Joseph, Presque Isle, Montmorency, Oscoda, Chippewa, Alger, Baraga, Luce, Ontonagon, Keweenaw; Allegan rescues named in one excerpt (Country Cat Lady, Wishbone Pet Rescue Alliance, For the Sake of Being Humane) left out for lack of an address; Livingston County Humane Society (not seen on MDARD) not added; excerpts may have missed registrants, so the row count versus MDARD's ~218 total (58 metro + 134 here = 192) suggests roughly 25 still missing. Fastest fix: one browser read of the MDARD page to confirm, upgrade to `medium` and add the missing rows.

## 2026-12-11 · D6 verify and D2 gaps · issue #513

- Network was open this session. Opened: MDARD registered-shelter list (all 218 rows parsed from the page table), every events/news `source_url`, and the own sites of 9 organizations.
- Events: 20 -> 12. Kept only items confirmed on the organizer's or event's own page (`status=upcoming`, `checked_on=2026-12-11`). Dropped: 7 past events (I Heart Dogs gala, DACC Furry Thursday and Troy 12-05, New Hope 12-05, Friends for Animals Dearborn 12-05, English Gardens 12-05, Bissell Empty the Shelters ending 12-11) and 1 unconfirmed (Friends for Animals PetSmart 12-12: not on the organizer's Eventbrite page). Fixed: Copper Country times, Mid-Michigan Pet Expo venue and dates (Mar 19-21 on the expo's own page), Pet Rescue 5K time, Macomb golf outing named.
- News: 11 -> 8. Dropped: Rouge Park item (page does not name the rescue), C&G Newspapers and DBusiness items (sites returned 403, not observed). Corrected the DACC 41-dogs summary to what the page says.
- Organizations: 198 -> 221 (23 added from MDARD, covering Alger, Chippewa, Luce, Montmorency, Ontonagon and St. Joseph, which had no rows). 195 existing MDARD rows matched by name/address; address and phone refreshed from MDARD where they differed (old values in `notes`), `confidence` low -> medium (government list only). `high` for 7: Royal Oak, Ferndale, AWSEM, Oakland County, Madison Heights, Humane Society of Huron Valley and Harbor Humane (name, address and website confirmed on the org's own site).
- Not on the live MDARD list: 3 rows set to `mdard_registered=unknown` (Enchanted Tails, Hard Licker Ranch, Sanilac County Animal Control Shelter); 6 non-MDARD rescues unchanged. MDARD lists no registrant in Presque Isle, Oscoda, Baraga or Keweenaw.
- New `review_flag=non_shelter` column: 19 rows (the 14 flagged earlier, plus clinics/cafes/lounges and a boarding business found in this pass).
- Gaps: first-party website, email, adoption URL and species still blank for about 200 rows; Manistee address is registered to "Homeward Bound Animal Shelter" while our row says Manistee County Animal Shelter (noted in row); 2027 calendars are sparse.
