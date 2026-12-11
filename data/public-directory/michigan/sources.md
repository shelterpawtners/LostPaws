# Source log (Michigan public directory)

One entry per research batch. Newest first.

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
