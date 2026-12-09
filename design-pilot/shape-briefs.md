# Pilot page briefs (/impeccable shape)

Visual authority: DESIGN.md and the approved dark header. All four pages keep their routes, data loading, Supabase calls, copy intent and the class names and accessible names the e2e specs rely on. The pages are restyled from tokens and primitives; JSX changes are limited to what each brief names.

## Shared: header brand

- Replace the PNG tile and gradient-text wordmark with `BrandLockup` (inline mark with the studio hover; outlined wordmark). Phones under 640 px show the A-mark only. The link's accessible name stays "ShelterPawtners".
- Swap the favicon and app icons to the sp set (head tags only).

## a) `/` home (Persuade)

- **Job:** a first-time visitor, usually on a phone, understands within one screen that adopting through ShelterPawtners unlocks offers from participating businesses, then either adds a pet or browses the Marketplace.
- **Direction:** the navy hero continues from the dark header ("The Lit Porch"). Copy column on the left: the existing h1, lead, two actions and the Michigan note. Brand column on the right: the mark plays `sp-anim-01` once per session (sessionStorage in try/catch), then settles into the BrandDepth sway. Under it, real HTML text: "Rewarding Adoption. Everyone Saves." with "Offers come from participating businesses and follow each offer's terms."
- **Reduced motion:** the static on-dark A-mark; no reveal and no sway. Motion never delays the h1 (it is the LCP), and there is no splash screen.
- **PawsPort:** the current hero card moves below the hero as a full-width band (Mist) with the same copy and link, so the hero has one focal point.
- **Get involved:** the four role cards become Card primitives with consistent icon tiles and focus states.
- **RAVE teaser:** keeps its copy. The "RAVE Shelter" eyebrow label is replaced by the RAVE Shelter mark (`rave-shelter-logo-mark.svg`, alt "RAVE Shelter") because DESIGN.md bans eyebrows. The h1/h2 and link names are unchanged.
- **States:** none data-driven. Phone: the brand column stacks under the actions at a smaller size.

## b) `/marketplace` (Operate)

- **Job:** a Guardian scans current offers, filters by audience and search, and opens one.
- **Direction:** a PageHeader-style title row (h1 "Marketplace", the audience switch as a segmented control), a search bar with a filter button, then the offer grid. Offer cards keep their content order (audience chip, title link, business, summary, benefit tiers, facts, terms). Benefit tiers become the visual anchor: standard and certified values set in large type, with certified in the brand tint.
- **Empty and no-results states:** the EmptyState primitive with `sp-anim-04` art, the same headings and actions.
- **Loading:** the existing LoadingState is kept (the spinner change goes through StateBlock only if it keeps the accessible text).
- **Trust note:** stays at the bottom ("Businesses provide the advertised savings…").

## c) `/offers/:offerId` and `/offers/structured/:id` (Operate, decision)

- **Job:** a Guardian decides whether the offer is worth claiming and applies to them, then claims it.
- **Direction:** the business leads. Under the back link, a business identity row: initials tile (no public logo field exists yet) plus the business name, linking to `/partners/:organizationId` (new link). Then the h1 (offer title), summary and facts, and a small `PoweredBy` line. The right column holds the existing benefits, claim limits, terms and claim panel in one claim card with the `md` shadow. No motion.
- **Phone:** stacked in reading order: business, title, benefits, claim, terms.
- **Unavailable state:** the same copy, set in the EmptyState style.

## d) `/partners/:id` (Read/Operate)

- **Job:** a visitor learns who the business is and sees all its current offers.
- **Direction:** a business-led header (initials tile, h1 business name, description). The participation state becomes a Badge next to the name instead of an eyebrow. A facts card (how they serve customers, service area, locations, hours, contact actions) and the "Verified impact" card (copy unchanged, testid kept) sit side by side on desktop. Then the "Offers from this provider" grid (the shared offer cards) and the participation disclaimer. A `PoweredBy` credit sits at the foot. No motion.
- **Loading:** a LoadingSpinner while the profile request is in flight, instead of flashing "Partner not available" first. The RPC call is unchanged.
- **Not available:** the EmptyState with the existing copy and "Back to directory" link.

## Not in scope

The site footer, other routes, data and RPCs, the claim flow logic, and Live Apply.
