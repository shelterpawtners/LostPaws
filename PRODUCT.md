# Product

<!-- impeccable:product-schema 1 -->

Source of truth: this file summarizes repository docs for design work. When they disagree, [AGENTS.md](AGENTS.md), [product vision](docs/product/PRODUCT-VISION.md), [product requirements](docs/product/PRODUCT-REQUIREMENTS.md), [content standards](docs/design/CONTENT-STANDARDS.md), [brand design system](docs/design/BRAND-DESIGN-SYSTEM.md) and [decisions](docs/DECISIONS.md) win.

## Platform

web

## Users

- **Guardians** (primary): people caring for a pet, often a recently adopted shelter pet, browsing on a phone. Their job is to find a worthwhile offer from a participating business, judge whether it applies to them, and use it. Guardian access to the core platform is free.
- **Participating businesses** (PetBiz, RAVE Shelter vendors, community partners): owners publishing offers and a public profile to reach adopters and show mission participation.
- **Shelters and rescues**: confirm adoptions and keep shelter knowledge attached to the pet's identity.

## Product Purpose

ShelterPawtners partners with businesses to reward adoption and help end avoidable shelter euthanasia. It makes adopting a shelter pet financially rewarding and lifelong care more affordable. Success means Guardians return to the Marketplace, use real offers, and more shelter pets are adopted.

## Positioning

Rewards are tied to a verified shelter adoption. The Digital Shelter Report Card and the single Digital Pet Passport share one pet identity, and ShelterCARD eligibility comes from verified adoption. The Certified Shelter Pet Discounted Marketplace connects qualifying Guardians with adoption-exclusive offers, subject to availability and terms. A generic coupon directory cannot truthfully claim that link.

## Operating Context

- Mobile-first browsing; desktop for businesses managing offers and profiles.
- Michigan-first launch, nationwide-capable (D-021).
- Sub-brands: RAVE Shelter (festival and human-side marketplace) and LostPaws (reserved for Lost Lands/Excision campaigns).

## Capabilities and Constraints

- React, TypeScript, Vite, Tailwind v4 and Supabase; Git migrations are schema authority. RLS, tenant isolation and integer minor-unit money are preserved.
- Offers, business profiles, Marketplace browse and claims exist; verified-savings claims, charitable money movement and online payments are owner-gated (OD-003, OD-004).
- ShelterPawtners accepts no direct charitable donations today.

## Brand Commitments

- Names: ShelterPawtners, RAVE Shelter, LostPaws; preserve spelling and capitalization.
- Taglines (D-047, amended 2026-12-15): ShelterPawtners "Exclusive Shelter Pet Discounts & Donations!" with "powered by ShelterCARD" and a visible "Donations coming soon" until give-back is live; RAVE Shelter "RAVE Shelter — Rewarding Adoption with Vendor Exclusives". Retired lines must never appear. Avoid "Shop" in messaging.
- Voice: clear, warm, credible and concise; no em dashes in body copy, no fake urgency, no overly cute pet language.
- Assets: studio marks, icons and motion in `public/brand/sp/`; RAVE marks in `public/brand/RAVE Shelter/`.
- All brand hex values are provisional until the owner approves them.

## Evidence on Hand

Real offers and business profiles come from the database. There are no testimonials, ratings, savings totals or impact results to show; do not fabricate them.

## Product Principles

1. Make offer value, eligibility, dates and terms clear before decoration.
2. Every claim is supportable; "Everyone Saves" always sits near participating businesses and offer terms.
3. Keep Guardian access free and each step useful.
4. On offer and business pages, the business leads; ShelterPawtners powers quietly.
5. Human identity and access stay separate from pet data.

## Accessibility & Inclusion

WCAG AA contrast for text and actions (4.5:1), visible focus, full keyboard use, reduced-motion support, 44 px touch targets, and phone, tablet and desktop layouts.
