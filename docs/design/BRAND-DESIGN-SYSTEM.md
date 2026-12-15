# Brand design system

## Status

This document preserves the established ShelterPawtners brand direction. ShelterPawtners black-text, white-text, and icon-only PNG assets and a LostPaws PNG asset were supplied and visually reviewed on September 5, 2026. They have not yet been committed as production assets. Permanent hex values, final typography, vector masters, and asset-specific visual tokens are not established. Derive final colors from the actual ShelterPawtners logo assets when available, with accessible functional variants where necessary.

## Approved C2 experience direction (2026-12-03)

[Owner-approved prototype](https://github.com/shelterpawtners/LostPaws/issues/311#issuecomment-7371360837), version 1796283833-d30e, incorporates revisions 6–8; version 1796305478-2c94 [adds the later owner decisions](https://github.com/shelterpawtners/LostPaws/issues/311#issuecomment-7380320482). These are approved direction and scoped prototype tokens, not a formal accessibility audit or implementation authorization. Use light surfaces, light header and bottom navigation, deliberately dark logo square, and one dark website area (footer); app screens have no dark area beyond the logo treatment. Step-by-step signup uses one decision per screen, progressive disclosure and an offer preview. Use the shared two-tier reward presentation wherever applicable, updated to match the [later owner decisions](https://github.com/shelterpawtners/LostPaws/issues/311#issuecomment-7371715791) including certified-only free-item/buy-one options.

Semantic accents: Pets `#7c2db8`; People `#0a7874`; Business `#3354c4`; Navy `#13213b`. Use solid scoped accents across shared components, not a gradient on every action. Reserve the gradient `#8b26c9 → #3d62dd → #0b807c` for Certified Shelter Pets and the homepage headline word. Labels and status meaning must remain independent of color. Prototype colors still require formal contrast checks. Final typography, photography rights, tablet layouts and all interactive states remain subject to review. A public pet profile photo or a Guardian's sharing setting allows viewing only and gives no permission to reuse the image in design or marketing. Existing imagery safeguards remain in force.

## Visual character

The experience should feel modern, premium, forward thinking, warm, hopeful, credible, emotionally engaging, technology enabled, and community driven. Favor real pet photography over cartoon illustrations. Use imagery with appropriate rights and avoid suggesting that stock photography depicts a real participating shelter, guardian, or partner.

Avoid cartoon animals, excessive paw prints, childish illustration, cheap nonprofit templates, purposeless AI-style gradients, excessive glassmorphism, visual clutter, clip art, and emoji navigation icons.

## Color and visual system

The established iridescent family includes purple, violet, blue, and teal. Keep interface colors to the shades the current site uses; pink appears in the logo artwork and is not an interface accent (owner direction, 2026-12-03). Use gradients intentionally to support hierarchy and brand expression. Do not rely on them to carry text legibility or meaning alone.

After logo review, document source assets and semantic tokens for text, surfaces, borders, actions, focus, and status. Select reusable typography, spacing, component states, and responsive conventions during approved design work. Do not invent permanent brand hex values before reviewing the logo. Any temporary exploration must be explicitly labeled provisional.

## Accessibility and responsiveness

Support WCAG-conscious contrast, readable typography, visible focus, keyboard navigation, and responsive layout. Choose and verify the formal conformance target before implementation; this document does not claim certification.

Future reviews should include text over imagery and gradients, color-independent status cues, meaningful image alternatives, form labels and error messages, semantic headings, logical keyboard order, usable zoom, and narrow-screen layouts. Components must account for loading, empty, error, disabled, and success states without obscuring important information.

## Required design sequence

1. Establish the product requirement.
2. Identify the user need.
3. Define the page purpose.
4. Develop information architecture.
5. Establish content hierarchy.
6. Create a wireframe or layout concept.
7. Apply design system components.
8. Define responsive behavior.
9. Review accessibility.
10. Implement after authorization.
11. Review the real page in a browser.
12. Iterate on the observed result.

Do not jump from requirements directly to finished pages. A compiling page is not a completed design. Reuse coherent components while keeping the primary audiences and purpose of each page visible.

## Taglines

Owner decision 2026-12-08, amended 2026-12-15 ([D-047](../DECISIONS.md)); these are the only approved lines. The site still shows the superseded ShelterPawtners line until the copy sweep ships:

- ShelterPawtners: **Exclusive Shelter Pet Discounts & Donations!** with "powered by ShelterCARD" and a visible "Donations coming soon" until give-back is live. Copy near it must not imply guaranteed savings: mention participating businesses and offer terms.
- RAVE Shelter: **RAVE Shelter — Rewarding Adoption with Vendor Exclusives**. The expansion is the descriptor line; there is no separate RAVE Shelter tagline for now.

Avoid the word "Shop" in ShelterPawtners and RAVE Shelter messaging. D-047 lists the retired lines, and `scripts/check-retired-taglines.mjs` (part of `npm run check`) fails if one reappears.

## RAVE Shelter brand

RAVE Shelter means **Rewarding Adoption with Vendor Exclusives**. Its brand line is **RAVE Shelter — Rewarding Adoption with Vendor Exclusives** (see Taglines above).

RAVE Shelter should bridge the ShelterPawtners iridescent purple, blue, and teal palette with the bolder music-community energy of LostPaws. It should feel mature, premium, energetic, and credible. Use original sound, connection, heart, shelter, exchange, or event geometry rather than cartoon animals or generic paw-print clip art.

The complete lockup should support:

- full logo with RAVE Shelter and its expansion;
- simplified horizontal website header;
- compact marketplace and social mark;
- one-color and high-contrast variants;
- transparent-background production files;
- legibility on printed festival signup cards.

Do not mimic the identity of Lost Lands, Excision, another festival, artist, promoter, or vendor.

## Homepage application

The homepage should visually explain mutual ecosystem value and the collective effect of many small actions. Prioritize a clear opening, understandable benefits, and a next step over decorative density or a long business explanation. Use [Product requirements](PRODUCT-REQUIREMENTS.md) for page outcomes and [Content standards](CONTENT-STANDARDS.md) for hooks and copy. LostPaws may express its music-community context without mimicking an unaffiliated festival's identity or implying endorsement.
