# Design pilot report (2026-12-08)

Branch `design/impeccable-pilot` in `C:\Users\jimwa\lostpaws-design-pilot`, based on `main` `2bbc65f`. Local commits only: nothing pushed and no PR.

## Outcome

The four pilot pages, the site header and the favicon/app icons now use the provisional ShelterPawtners token system and the studio brand assets. Routes, data loading, Supabase calls and copy intent are unchanged; the one tagline change is the owner-approved D-047. All checks pass except two pre-existing items (see Tests).

## Commits

| Commit                                                                       | Files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `b7bafbd` design: brand assets                                               | 20 studio files plus 4 outlined lockups in `public/brand/sp/`                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `fcc8afd` content: owner tagline decision 2026-12-08 + retired-tagline guard | `docs/DECISIONS.md` (D-047), 9 other current docs, `scripts/check-retired-taglines.mjs`, `package.json` (`taglines:check` in `npm run check`), `src/components/RaveShelterMission.tsx`, `src/lib/document-title.ts`, `public/rave-vendors.html`, `public/brand/RAVE Shelter/rave-shelter-logo-v2.svg`, `e2e/rave-shelter-mission.spec.ts` (heading regex changed to the approved line only)                                                                                                               |
| `4af553d` design: tokens + DESIGN.md + primitives                            | `DESIGN.md`, `PRODUCT.md`, `src/design/tokens.css`, `src/design/ui/*` (primitives, BrandDepth, brand geometry), one `@import` in `src/styles.css`                                                                                                                                                                                                                                                                                                                                                         |
| design: pilot pages                                                          | `src/design/pilot.css`, `src/components/HomePage.tsx`, `HomeHeroMark.tsx` (new), `PublicPartnerProfile.tsx`, `marketplace/BusinessIdentity.tsx` (new), `marketplace/MarketplaceOffer.tsx`, `marketplace/MarketplacePrimitives.tsx`, `src/main.tsx` (header lockup and stylesheet import), `index.html` (icon head tags), `src/design/ui/primitives.test.tsx` (new), token additions, dead-CSS removals in `src/styles.css`, `u1-shell.css` and `marketplace-premium.css`, and this folder's text evidence |

## Before and after

| Measure                                                                                    | Before                                                         | After                                                                                                                                |
| ------------------------------------------------------------------------------------------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Detector anti-patterns                                                                     | 4 (gradient text ×2, side-tab, border accent on a rounded box) | 2 (`bounce-easing` in the studio's logo hover, kept for fidelity)                                                                    |
| Detector design-system findings                                                            | not measured: no DESIGN.md existed                             | 763, all in legacy CSS outside the pilot (148 radius, 245 font size, 370 colour); 0 in `pilot.css` and `tokens.css`                  |
| Distinct hex colours in `src`                                                              | 424                                                            | 467 overall: 416 legacy (down 8) plus 59 in `src/design` (tokens and studio mark geometry). Pilot page code has 0 literal hex values |
| axe (WCAG 2.1 AA), 4 pilot pages plus the "partner not available" state at 390 and 1440 px | not measured                                                   | 0 violations                                                                                                                         |
| Horizontal overflow at 320 px                                                              | not measured                                                   | none on any pilot page                                                                                                               |

Screenshots: `design-pilot/before/` and `design-pilot/after/` (`home`, `marketplace`, `offer`, `partner` at 390 and 1440 px). The checkpoint board is in `design-pilot/checkpoint/`. The PNGs are not committed (they total about 6 MB); the detect JSON and hex lists are.

## Provisional tokens (`src/design/tokens.css`)

Every colour is labelled PROVISIONAL. Text and action pairs pass AA:

- **Ink:** `#13213b` (16.05:1); muted `#4a5878` (7.10:1); link `#5e5fce` (5.24:1).
- **Action:** `#7e3fc9` (6.10:1), hover `#6830ab`, pressed `#56278d`.
- **Focus:** `#1198ab` on light; `#3bd6dd` on navy `#0b1426`.
- **Status (on white and on their own tint):** success `#0a7861`, warning `#8a5300`, danger `#b42318`, info `#20709b`.
- **Marketplace side colours:** pets = action; people `#0a7874`; business `#3354c4` (the existing approved colour meaning).
- **Brand hues** come from the studio gradient stops and are decoration only.
- **Type, spacing, radius, shadow and motion** tokens are in the same file; durations go to 0 ms under reduced motion.

## Logo placement used

- **Header (all pages, dark option approved):** inline `BrandLockup` with the studio hover (on hover and keyboard focus) and the outlined wordmark; the A-mark only under 640 px. No tagline inside the logo.
- **Home hero:** `sp-anim-01` plays once per session (sessionStorage in try/catch), then crossfades into the `BrandDepth` sway. Under reduced motion it is the static on-dark A-mark. The tagline is HTML text with "Offers come from participating businesses and follow each offer's terms." beside it.
- **Offer and business pages:** the business leads. An initials tile stands in for the logo because there is no public logo field. A small D-mark "Powered by ShelterPawtners" credit; no motion.
- **Marketplace empty and no-results states:** `sp-anim-04`.
- **Business profile loading:** `LoadingSpinner` (`sp-anim-07`) after 300 ms, with `role="status"`.
- **RAVE Shelter:** `rave-shelter-logo-mark.svg` on the home RAVE teaser only, replacing the eyebrow label.
- **LostPaws:** no mark on the pilot pages. The existing "Explore LostPaws" text link remains.
- **Favicon:** `sp-favicon.svg`, 32 and 48 px PNGs, and the 180 px apple-touch icon.

## Raster images still carrying old taglines (not edited)

- "Deals for ravers…": `public/brand/RAVE Shelter/rave-shelter-logo-static-PNG.png`, `rave-shelter-logo-animated-GIF.gif`, `rave-shelter-logo-animated-v2.gif`, `rave-shelter.png`, `RaveShelter logo - LostLands Theme.png`, and `public/Store/Tshirts/rave-shelter-logo-static-PNG.png`.
- "Rave with purpose. Shop with impact.": `public/brand/RAVE Shelter/rave-shelter-logo-static-v2.png`.

## Tests

- **`npm run check` steps:** grants, retired taglines, shell lint, typecheck, release state and unit tests (134/134, including 6 new primitive tests) pass. `npm run lint` fails only on 36 untracked Impeccable install files under `.github/`; tracked files pass.
- **Mocked-backend e2e** (`e2e/u1-local.config.ts`: marketplace-j1, home-navigation-u1, if05, structured offer, R4 layout and others): 125 passed, 6 skipped and 2 failed. Both failures are the R4 "public account" accessibility sweep: the Google sign-in button (`.btn.google`, `#4285f4` with white text, 3.56:1) on register and login. They fail identically on unmodified `main` `2bbc65f`, so they are pre-existing and not caused by this pilot. One regression this pilot introduced ("Filters and sort" clipped at 360/390 px) was found by the run and fixed; that spec now passes.
- **Public-lane e2e** (`J1_PUBLIC_ONLY=1`: RAVE mission, issue-125, track3, site hygiene, seven stars, store, home U1 public, phase-1 accessibility): 77 passed, 5 skipped.
- **Not run:** `.github/workflows/github-pages-mvp-acceptance.yml` still asserts the retired `/rave` heading and will fail. I did not edit it because CI workflows are out of scope.

## Database

- **Used:** the local `lp-r4-claude` stack (`127.0.0.1:56321`, owner-approved), through an ignored `.env.development.local`.
- **One seed write (owner-approved):** a published "Sample:" `organization_partner_profiles` row for test business `c0c414c5-1844-40b7-9848-6b8376f437c2`. To undo it, delete that one row.
- **No other writes:** the e2e runs used the mocked backend and wrote nothing.

## Open decisions

1. **Colours:** approve permanent values; all are provisional.
2. **Business logos:** offer and business pages need a public business logo field (data change, out of scope); initials are the fallback today.
3. **Logo hover easing:** the studio hover uses an overshoot (bounce) curve that the detector flags. Keep the studio motion or switch to ease-out?
4. **Em dash:** content standards ban em dashes in customer copy, but the approved RAVE line contains one.
5. **Google button:** the pre-existing contrast failure on `.btn.google` needs a fix outside this pilot.
6. **Pages CI:** the Pages acceptance workflow needs its `/rave` heading updated by someone allowed to edit CI.
7. **Raster artwork:** the RAVE rasters above need regenerated artwork.
8. **Unused app icons:** `sp-app-icon-192/512/maskable-512` were copied but are unused until a web manifest exists. Both 512 px files are over 150 KB; they are icons and are not shown in the UI.
9. **Legacy CSS drift:** the 763 design-system findings are a migration backlog for pages outside the pilot. Dead U1 home rules (`u1Hero`, `u1Passport`, `u1Rave*`) can be removed in that pass.
10. **Studio open items:** condensed versus one-word wordmark; the home-screen short name.
