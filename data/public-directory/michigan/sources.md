# Source log (Michigan public directory)

One entry per research batch. Newest first.

## 2026-12-10 · seed

- Copied the five high/medium rows from docs/data/SHELTER-PRELOAD-ROYAL-OAK.md (checked 2026-12-09). Low-confidence Animal House row and Michigan Humane left out pending the CB15 owner review.
- Anchor source identified: MDARD registered shelter directory (about 212 registered shelters per a 2025 MDARD release). Table loads dynamically; open it in a browser.
- Gaps: every row still needs `mdard_registered` checked against the MDARD list.

## 2026-12-10 · D1 Metro Detroit (Wayne, Oakland, Macomb) · issue #513

- Opened: MDARD registered shelter directory (all 218 statewide rows read in-browser; 58 in these three counties, including the 5 seed rows, which now have `mdard_registered=yes`). Michigan Humane events calendar. Misfit Angels Rescue site. I Heart Dogs gala page. Discovery only: web search over Petfinder/Adopt-a-Pet/Best Friends/Hale Pet Door listings.
- Rows: organizations 58 -> 64 (52 MDARD shelters/registrants added, 6 rescues added: 1 medium, 5 low). Events 2 (1 upcoming, 1 past). News 0.
- Type (`shelter` vs `rescue`) for MDARD rows is inferred from the name and is not yet checked against each org's own site; the MDARD list gives no control/protection class, so `mdard_class=control` is set only for government bodies. Treat all `confidence=medium` MDARD rows as needing a first-party pass.
- MDARD list includes veterinary practices (Serenity Animal Hospital, Grosse Pointe Animal Clinic) and cafes (Rosie's Kitty Catfe, Avocato, Malu Cat Cafe, Bar[K] Nation); noted for owner review before any are shown publicly.
- Madison Heights shelter phone differs between seed and MDARD list; seed value kept, MDARD value in notes. MDARD lists Royal Oak phone with a typo; seed value kept.
- Gaps: first-party visits for ~50 MDARD rows (website, adoption URL, email, species); only 1 of 6 new rescues confirmed first-party; no news items captured; few events (most orgs post on Facebook or have no calendar; Michigan Humane showed only one upcoming item); rescues not on MDARD (Heavenly Paws, Furever Tails, SAFARI, POET, Animal Pals, Peace Love and Paws) still to be confirmed; IRS EO BMF pass not started.
