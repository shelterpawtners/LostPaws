---
name: ShelterPawtners
description: "Exclusive Shelter Pet Discounts & Donations!"
colors:
  ink: "#13213b"
  ink-muted: "#4a5878"
  ink-inverse: "#f5f7fc"
  ink-inverse-muted: "#afc0dd"
  link: "#4647c7"
  link-inverse: "#d4c6f7"
  surface: "#ffffff"
  surface-subtle: "#f6f7fb"
  surface-sunken: "#eef1f7"
  surface-inverse: "#0b1426"
  surface-inverse-raised: "#13213b"
  border: "#d9dfea"
  border-control: "#7c879c"
  border-strong: "#4a5878"
  action: "#7e3fc9"
  action-hover: "#6830ab"
  action-pressed: "#56278d"
  on-action: "#ffffff"
  focus: "#1198ab"
  focus-inverse: "#3bd6dd"
  success: "#0a7861"
  success-bg: "#e7f6f1"
  warning: "#8a5300"
  warning-bg: "#fff4e0"
  danger: "#b42318"
  danger-bg: "#fdeceb"
  info: "#20709b"
  info-bg: "#e8f3fa"
  success-strong: "#075c4a"
  warning-strong: "#6b4100"
  danger-strong: "#8f1a12"
  info-strong: "#134e6b"
  action-strong: "#56278d"
  pill-text: "#0b1426"
  success-fill: "#5fd4b0"
  warning-fill: "#ffc857"
  danger-fill: "#ff9a8f"
  info-fill: "#7cc6ee"
  brand-fill: "#c9a8f5"
  neutral-fill: "#eef1f7"
  accent: "#912c93"
  brand-teal: "#12a0b4"
  brand-blue: "#2a93cc"
  brand-indigo: "#6e6fd3"
  brand-violet: "#8e57d0"
  brand-magenta: "#c23cc4"
  brand-purple: "#a954f2"
  brand-green: "#0ea585"
  brand-aqua-glow: "#3bd6dd"
  navy-market: "#101a31"
  teal-on-dark: "#75e3d4"
  teal-on-dark-soft: "#8ce3d8"
  teal-bright: "#14b8a6"
  purple-market: "#7651c9"
  ink-market-muted: "#667086"
  ink-inverse-soft: "#c7cedb"
  border-lavender: "#b9a5e7"
  border-soft: "#cbd3df"
typography:
  display:
    fontFamily: "Outfit, Segoe UI Variable Display, Segoe UI, system-ui, sans-serif"
    fontSize: "clamp(2.6rem, 1.7rem + 3.8vw, 4.25rem)"
    fontWeight: 700
    lineHeight: 1.02
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Outfit, Segoe UI Variable Display, Segoe UI, system-ui, sans-serif"
    fontSize: "clamp(2.25rem, 1.6rem + 2.6vw, 3.25rem)"
    fontWeight: 700
    lineHeight: 1.08
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Outfit, Segoe UI Variable Display, Segoe UI, system-ui, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "Manrope, Segoe UI, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Manrope, Segoe UI, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 700
    lineHeight: 1.35
  meta:
    fontFamily: "Manrope, Segoe UI, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.1rem
rounded:
  sm: "6px"
  md: "10px"
  panel: "14px"
  lg: "16px"
  xl: "24px"
  pill: "999px"
spacing:
  base: "4px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "40px"
  section: "72px"
components:
  button-primary:
    backgroundColor: "{colors.action}"
    textColor: "{colors.on-action}"
    rounded: "{rounded.pill}"
    padding: "12px 22px"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.action-hover}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "12px 22px"
    height: "48px"
  button-save:
    backgroundColor: "{colors.success}"
    textColor: "{colors.on-action}"
    rounded: "{rounded.pill}"
    padding: "12px 22px"
    height: "48px"
  button-cancel:
    backgroundColor: "{colors.danger-bg}"
    textColor: "{colors.danger}"
    rounded: "{rounded.pill}"
    padding: "12px 22px"
    height: "48px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "24px"
  field-input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "12px 14px"
    height: "48px"
  badge:
    backgroundColor: "{colors.surface-sunken}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "2px 10px"
---

# Design System: ShelterPawtners

> **All colours are PROVISIONAL** until the owner approves permanent brand values ([brand design system](docs/design/BRAND-DESIGN-SYSTEM.md)). The tokens live in [`src/design/tokens.css`](src/design/tokens.css) (Tailwind v4 `@theme`); this file explains how to use them. When the two disagree, `tokens.css` wins and this file is updated.

## Overview

**Creative North Star: "The Lit Porch"** _(inferred from the brand docs and the approved dark header; the owner may rename it)_

A navy night frame, with the iridescent house-and-paw mark glowing in it like a porch light left on for a pet coming home. Content lives on calm white surfaces in the warm daylight of the page. The brand colour sits in the mark and in one action colour. Everything a Guardian has to judge (offer value, eligibility, dates, terms, who the business is) is plain, high-contrast type.

Density is moderate: generous space between sections, tight groups inside them. Pages are mobile-first. On marketplace, offer and business pages the participating business is the hero and ShelterPawtners steps back to a small "powered by" mark.

The docs reject cartoon animals, cheap nonprofit templates, purposeless AI-style gradients, glassmorphism and clutter. Pages should feel warm and pet-branded through line art, real pet photography and one or two paw accents (see Pet warmth), never through paws scattered everywhere.

**Key Characteristics:**

- Navy frame (header, home hero, footer) with the on-dark mark; white content surfaces.
- One violet action colour; iridescent gradients only in marks and small decorative accents.
- Outfit for display and headings, Manrope for reading text.
- Pill buttons, softly rounded cards, navy-tinted shadows.
- One authored motion moment per page, always optional under reduced motion.

## Colors

The palette is drawn from the studio mark's gradient stops. Darker functional variants carry text and actions so that everything readable passes WCAG AA.

### Primary

- **Porch Violet** (#7e3fc9, `--color-action`): primary buttons and the single most important action on a screen. 6.10:1 with white text. Hover is #6830ab and pressed is #56278d.

### Secondary

- **Signal Indigo** (#4647c7, `--color-link`): inline links on light surfaces (7.03:1; A1 palette B, founder 2026-12-09). On navy, use pale lavender #d4c6f7 (`--color-link-inverse`, 11.57:1), underlined.
- **Highlight Magenta** (#912c93, `--color-accent`): highlight text on light surfaces (7.03:1; A1 palette B, founder 2026-12-09).
- **Porch-light Teal** (#1198ab, `--color-focus`): the focus ring on light surfaces. On navy, use #3bd6dd (`--color-focus-inverse`).

### Neutral

- **Wordmark Navy** (#13213b, `--color-ink`): headings and body text (16:1).
- **Tagline Slate** (#4a5878, `--color-ink-muted`): secondary text and metadata (7.1:1).
- **Night Navy** (#0b1426, `--color-surface-inverse`): the header, home hero and footer.
- **Paper** (#ffffff) and **Mist** (#f6f7fb, `--color-surface-subtle`): content surfaces and page bands.
- **Hairline** (#d9dfea, `--color-border`): card edges and dividers. Control boundaries use #7c879c (`--color-border-control`, 3.6:1).

### Status

Success #0a7861, warning #8a5300, danger #b42318 and info #20709b. Each passes AA on white. Small text on a status tint (badges, pills, tiles, notices) uses the `-strong` shade of the same hue: #075c4a, #6b4100, #8f1a12, #134e6b, and #56278d for the violet brand tint, each 7:1 or more on its tint (`--color-*-strong`). Always pair status colour with a word or an icon.

### Brand hues (decoration only)

Teal #12a0b4, blue #2a93cc, indigo #6e6fd3, violet #8e57d0, magenta #c23cc4, purple #a954f2 and green #0ea585, plus the on-dark glows. They are used in marks, `--gradient-brand` and small accents, never as text or as a background behind text.

### Named Rules

**The Porch Light Rule.** Iridescence belongs to the mark. Gradients never fill text, never sit behind body copy, and never decorate a button.

**The Readable Text Rule.** (founder, 2026-12-08) Text must read clearly at a glance, not just pass a calculator. Passing WCAG AA (4.5:1) is the floor, not the target.

- **On navy** (header, hero, footer): text, links and labels are white or a pale tint at 7:1 or more. Never a saturated mid-tone (violet, pink, magenta, aqua, blue) as text; it looks blurred on dark. Links on navy are pale lavender and underlined; hover is an underline, not a colour change.
- **On a coloured fill or tint** (pill, badge, tile, chip, notice): navy ink, white, or the `-strong` shade of that same hue, at 7:1 or more. Never grey text on a colour.
- **Pills and tags** (founder, 2026-12-08, locked): bright fill with near-black text: mint #5fd4b0, amber #ffc857, coral #ff9a8f, sky #7cc6ee, lavender #c9a8f5, mist #eef1f7, all with #0b1426 (9.0 to 16.3:1). Use the `Badge` primitive; do not hand-roll pill colours in page CSS.
- **Special occasions:** the brand gradient may ring a pill (`Badge tone="special"`), never fill behind its text; a gradient fill tops out near 4.3:1 and is ruled out.
- **Everything else:** 4.5:1 or more; buttons and text 18.66px bold / 24px and up included.
- **Enforced:** every text-on-background pair the primitives use is listed in `src/design/contrast-pairs.json`, and `npm run contrast:check` (part of `npm run check` and CI) fails when one drops below its floor. A new colour pairing is added there in the same PR. Page-level axe checks stay as the AA backstop.

**The One Action Rule.** Porch Violet marks the primary action. A screen has one violet button per decision; everything else is secondary or a link.

## Typography

**Display font:** Outfit (fallback Segoe UI Variable Display, system-ui)
**Body font:** Manrope (fallback Segoe UI, system-ui)

**Character:** Outfit's round geometry echoes the wordmark. Manrope keeps long terms and offer details easy to read on a phone.

### Hierarchy

- **Display** (700, `text-5xl` clamp 2.6–4.25rem, 1.02): the home hero heading only.
- **Headline** (700, `text-4xl` clamp 2.25–3.25rem, 1.08): page titles (h1) on marketplace, offer and business pages.
- **Title** (600, `text-2xl`/`text-xl`): section headings and card titles.
- **Body** (400, 1rem/1.6, max 70ch): reading text, terms and descriptions.
- **Label** (700, 0.875rem): buttons, field labels, badges and metadata. Sentence case only, no tracked uppercase labels.
- **Meta** (600, `text-xs` 0.75rem/1.1rem): timestamps, counts and fine print only. Never a button, link, field label or the only carrier of a fact. Sizes between 0.7 and 0.84rem map to `text-xs` or `text-sm`.

Always set the display face with `var(--font-display)`, never a literal `Outfit` (SevenStarSheltersPage.css and u1-shell.css still hard-code it; W2-06 and W2-03 fix those).

### Named Rules

**The Headline Speaks Rule.** No eyebrow or kicker text above a heading. If a heading needs a label to make sense, rewrite the heading.

## Layout

- Content container: max 1200px with 20px gutters on phones, 32px on tablets and 40px on desktop.
- Every page shell (`.shell`, `.sp-container` and page wrappers) uses `width: var(--page-width)` from `src/design/tokens.css`; never a page-specific max width. Informational pages use `.infoPage`; prose inside a page is capped at `--measure` (70ch). Narrow single-task forms (`.formPage`) stay at 600px.
- Section rhythm: 72px between sections on desktop, 48px on phones. Groups inside a section use 12–24px.
- Breakpoints: 640px (phone to large phone), 900px (two-column), 1200px (container).
- Offer and business pages are two columns from 900px: identity and value on the left, the claim and terms card on the right. On phones they stack in reading order: value, business, benefits, claim, terms.
- Touch targets are at least 44px; primary buttons are 48px.

## Elevation & Depth

Depth is mostly tonal: Mist bands and Hairline borders separate content, and shadows are reserved for things that float or need focus.

### Shadow Vocabulary

- **xs** (`0 1px 2px rgb(19 33 59 / .08)`): resting cards in a dense grid.
- **sm** (`0 2px 6px … / .08, 0 1px 2px … / .06`): resting standalone cards.
- **md** (`0 10px 28px … / .10, 0 2px 6px … / .06`): hovered cards and the claim card.
- **lg** (`0 24px 60px … / .14`): menus and overlays only.

**The Offset Rule.** Every shadow has a vertical offset and a soft blur. No zero-offset coloured halos and no hard offset blocks.

## Shapes

Radius 6px (inputs inside dense UI), 10px (fields, small cards), 14px `panel` (chips, compact panels; keeps the shipped 14px shape), 16px (cards), 24px (hero panels) and pill (buttons, badges). 12px maps to 10px or 14px, and 18 to 22px map to 16 or 24px, when a page is touched. Borders are 1px Hairline. There are no one-sided accent bars: use a full border, a tint, or a leading icon.

## Components

Reusable primitives live in [`src/design/ui/`](src/design/ui/) and are styled only from tokens in [`src/design/ui/primitives.css`](src/design/ui/primitives.css). The stylesheet uses `sp-` class names rather than Tailwind utilities because the legacy unlayered global rules (`label`, `input`, `header`, `nav`) would otherwise override utilities.

- **Button** (`primary`, `secondary`, `ghost`, plus the R4 semantic `save`, `cancel`, `publish`, `neutral`; `md` 48px, `sm` 40px): pill, Label type, 2px focus ring with a 2px offset. Disabled buttons keep AA text and show `not-allowed`. Renders an `<a>`/`Link` when given `to`/`href`. It is the only button (`ActionButton` was retired in R5). See the Primitives contract below.
- **Card**: Paper, Hairline border, 16px radius, `sm` shadow; `interactive` lifts to `md` on hover and focus-within. Never nest cards.
- **Field** (label, help, error): visible label above the control, help text in Tagline Slate, error in danger with an icon, linked through `aria-describedby` and `aria-invalid`.
- **Badge** (`neutral`, `success`, `warning`, `danger`, `info`, `brand`, `special`): pill with a bright fill and near-black text (`--color-*-fill`, `--color-pill-text`, 9:1 or more), optional leading icon. `special` is a white pill with a brand-gradient ring, for special occasions only, one per screen; on navy, wrap it in `data-surface="inverse"`.
- **PageHeader / Section**: the page title block (h1, optional lead and actions) and a vertical rhythm wrapper. PageHeader renders a `<div>`, not `<header>`, because of the legacy global header styles.
- **EmptyState**: a short heading, one sentence and one action. The marketplace variant shows `sp-anim-04`.
- **BrandMark**: the A-mark (on dark or light), the D-mark (`currentColor`) or D-small (under 48px).
- **BrandLockup**: an inline SVG house mark with `sp-logo-hover` (the roof lifts on hover and keyboard focus) plus the outlined wordmark. A-mark only under 640px. The tagline is never inside the header logo.
- **LoadingSpinner**: `sp-anim-07`, shown only after 300ms, with `role="status"` and a visible or screen-reader label.
- **BrandDepth**: a typed React port of `sp-depth.js` (dimensional sway). It uses no globals and holds a static pose under reduced motion.

## Primitives contract

The rules every page migration follows (R5, [#442](https://github.com/shelterpawtners/lostpaws/issues/442)). Import from `src/design/ui` (`import { Button, Card } from "../design/ui"`). Need something this table does not cover? Comment `PRIMITIVE REQUEST` on #442, style the page meanwhile with token variables in page-local CSS, and keep going. Never add hex values, new radii or new font sizes to page CSS. `npm run check` enforces this with a ratchet (`scripts/check-design-tokens.mjs`): raw colours, font sizes and radii outside `src/design/**` may only go down. After a migration lowers them, run `npm run design-tokens:update` and commit the new baseline.

### Button: choosing a variant

Pick by what the click does, not by how important the screen feels. One `primary` or `publish` per view.

| Variant     | Looks                                       | Use for                                                                                                           | Never for                                                    |
| ----------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `primary`   | Porch Violet fill                           | The one main forward step on a view: browse, continue, get my code, sign in                                       | Saving a form (use `save`), destructive or "go live" commits |
| `secondary` | White, grey control border                  | Every other action beside a primary: back, view details, filters                                                  | The main action                                              |
| `neutral`   | Same as `secondary`                         | R4's name for `secondary`; accepted so migrated call sites keep their meaning. Prefer `secondary` in new code     |                                                              |
| `ghost`     | Link-coloured text, no border               | Low-weight inline actions in dense rows: edit, show more, clear                                                   | Anything a Guardian must find to finish a task               |
| `save`      | Success green fill, ✓ icon                  | Stores the user's edits and keeps them on the page: save profile, save draft, save details                        | Publishing, claiming, navigation                             |
| `cancel`    | Danger tint, danger border and text, ✕ icon | Abandon or close without saving, decline, withdraw a pending item                                                 | Irreversible deletion without a confirm step                 |
| `publish`   | Publish gradient, white text                | High-impact commits others will see: publish offer, go live, publish profile, retire an offer, confirm redemption | Ordinary saves or navigation. At most one per view           |

Rules:

- `save` and `cancel` render their ✓/✕ icon themselves. Do not add another icon; meaning never rests on colour alone.
- Pair `save` + `cancel` in forms (`save` first in reading order). Put `publish` last in an action row.
- Disabled buttons of every variant share one look (sunken fill, muted text). Explain why next to the button when it is not obvious.
- Do not pass legacy classes (`btn`, `btn quiet`, `btn primary`, `marketButton*`) to `Button`; delete the page rule instead. The semantic variants win over legacy classes only as a migration safety net.

### Button props

| Prop        | Type                                                                                | Default   | Notes                                                                 |
| ----------- | ----------------------------------------------------------------------------------- | --------- | --------------------------------------------------------------------- |
| `variant`   | `primary` \| `secondary` \| `ghost` \| `save` \| `cancel` \| `publish` \| `neutral` | `primary` | See the table above                                                   |
| `size`      | `md` \| `sm`                                                                        | `md`      | `md` 48px tall. `sm` 40px, only in dense rows and tables              |
| `block`     | `boolean`                                                                           | `false`   | Full width, for phone-width forms and sticky actions                  |
| `to`        | `string`                                                                            |           | Renders a router `Link` (internal navigation)                         |
| `href`      | `string`                                                                            |           | Renders an `<a>` (external or download)                               |
| `type`      | `button` \| `submit` \| `reset`                                                     | `button`  | Forms must pass `type="submit"` explicitly                            |
| `className` | `string`                                                                            |           | Layout only (margins, grid placement). Never colour, border or radius |
| other       | native button or anchor attributes                                                  |           | `disabled`, `onClick`, `aria-*`, `data-*` pass through                |

`buttonClass({ variant, size, block })` returns the same classes for the rare element that cannot be a `Button` (a `<label>` for a file input).

### Other primitives

| Component                                 | Props                                                                                              | When to use                                                                                                                                                                                                                |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Card`                                    | `as` (`div` \| `article` \| `section` \| `aside` \| `li`), `interactive`, `flush`                  | A self-contained item in a list or grid: an offer, a pet, a claim. `interactive` when the whole card is a link target. `flush` removes padding for media-first cards. Never nest cards; never use a card as page structure |
| `Field`                                   | `label` (required), `help`, `error`, `trailing`, `className`; one control as its child             | Every form input, select and textarea. It wires `id`, `aria-describedby` and `aria-invalid`; do not hand-build labels. `trailing` holds one 44px in-field button (`sp-field__trailing`), such as show password             |
| `Badge`                                   | `tone` (`neutral` \| `success` \| `warning` \| `danger` \| `info` \| `brand` \| `special`), `icon` | Short status words: Published, Draft, Claimed, Expired. Always a word, never colour alone. Not for buttons or filters                                                                                                      |
| `PageHeader`                              | `title` (required), `lead`, `actions`, `before`, `titleId`                                         | The h1 block of every page. One per page. No eyebrow above the title                                                                                                                                                       |
| `Section`                                 | `tone` (`default` \| `subtle`), `contained`                                                        | Vertical rhythm between page bands; `subtle` for an alternate band                                                                                                                                                         |
| `EmptyState`                              | `title` (required), `children` (one sentence), `action`, `art`, `headingLevel`                     | No data yet, no results, or nothing claimed. One action. `art={<BreathingMarkArt />}` only on Marketplace-side empty states                                                                                                |
| `LoadingSpinner`                          | `label`, `visibleLabel`, `delayMs` (300), `center`                                                 | Waits over 300ms.                                                                                                                                                                                                          |
| `BrandMark` / `BrandLockup` / `PoweredBy` | see source                                                                                         | Brand placement rules below. `PoweredBy` sits under business-led offer and profile content                                                                                                                                 |
| `BrandDepth`                              | `intensity`, `label`                                                                               | Home hero only                                                                                                                                                                                                             |
| `FormStatus` (`src/components`)           | `message`, `isError`                                                                               | The one status line under a blocking form. Errors take `role="alert"` and focus; success stays polite. Do not hand-roll a status `<p>`. Moves into `design/ui` with the Notice primitive (W2-19)                          |
| `FormSteps` / `FormStep` (`src/components`) | `variant` (`tabs` \| `progress`), `disabled`, `reachable`                                        | Multi-step forms: offer, onboarding, claim. Moves into `design/ui` in W2-19                                                                                                                                                |
| `LoadingState` (`src/components`)         | `children`                                                                                         | Inline wait text inside a panel. Page-level or long waits use `LoadingSpinner`. Moves into `design/ui` in W2-19                                                                                                            |

## Pet warmth

Founder direction (2026-12-10): more modern, warmer and more clearly pet-branded, without excess.

- **The Paw Rule.** One or two paw motifs per page at most, not counting the logo. A paw must complement the mark: never overlapping it, never cropped or half-finished, never used as a texture or pattern. The home hero mark already is the page's paw.
- **Line art.** Illustrations are hand-authored SVG in `src/components/illustrations/`, drawn in the mark's language: round caps and joins, one stroke weight per size (3.5 on plates, 1.75 on 24px spot icons), `currentColor` ink. Colour sits inside the lines as a soft offset wash from `--plate-wash` and `--plate-accent`, never as a flat fill under a thin outline. Objects only (PawsPort booklet, ID tag, bowl, leash, storefront, booth); no faces and no cartoon animals.
- **Photography.** Real pets with real people in warm natural light. Current photos are free-licence placeholders in `public/images/placeholder/` (see its CREDITS.md) until ShelterPawtners has its own.
- **Audience hues.** Each signup audience owns one hue for its landing page, home tab and plate wash: Pet Guardians violet (`--color-brand-fill`), shelters and rescues teal (`--color-success-fill`), pet businesses blue (`--color-info-fill`), RAVE Shelter vendors indigo. The hue tints whole regions; text on it stays navy ink.
- **Value before forms.** Public entry points send each audience to its value page (`/participate/<audience>`) first: what they get, a labelled example, how it works, questions, then the account form. The form repeats a short "What you get" recap.

## Brand placement

- **ShelterPawtners leads site-wide:** the name-only outlined lockup in the header (dark option, approved 2026-12-08), the A-mark on mobile, and D-small under 48px. The favicon and app icons come from `public/brand/sp/`.
- **Offer and business pages:** the business's logo (or its initials) leads. A small D-currentcolor "Powered by ShelterPawtners" sits below. No motion.
- **RAVE Shelter:** only on RAVE and festival-side content, using `rave-shelter-logo-mark.svg`.
- **LostPaws:** only in LostPaws/Excision contexts; it is never shown on the pilot pages.

## Taglines

The only approved lines ([D-047](docs/DECISIONS.md), amended 2026-12-15) are ShelterPawtners "Exclusive Shelter Pet Discounts & Donations!" (with "powered by ShelterCARD" and a visible "Donations coming soon" until give-back is live) and RAVE Shelter "RAVE Shelter — Rewarding Adoption with Vendor Exclusives". The tagline is set as real HTML text and always sits near a line naming participating businesses and offer terms; it never implies guaranteed savings. Retired lines are blocked by `npm run check`.

## Motion

- No splash screen. Nothing delays content or LCP: motion layers on top of content that is already rendered.
- One-shot motion (`sp-anim-01` on the home hero) plays once per session, tracked in `sessionStorage` inside try/catch, then settles into the BrandDepth sway.
- Every animation respects `prefers-reduced-motion`. The studio SVGs already stop themselves; React components check the media query and show the static mark or poster.
- Durations come from tokens: 120 / 200 / 320ms with `--ease-out`, all 0ms under reduced motion.
- No PNG or GIF over 150KB in the UI, and no video or 3D files.

## Page-build method

1. **Reuse the primitives** in `src/design/ui/` first.
2. **Then the closest pilot pattern:** home (persuade, navy hero), `/marketplace` (browse grid and empty state), `/offers/:offerId` (value, claim card, terms) or `/partners/:id` (business-led profile with an offer list).
3. **New design work only when neither fits:** add tokens to `tokens.css` first, then a primitive, then the page.

### Onboarding pattern

Every persona onboarding screen (Guardian, shelter, Pawtner) follows one shape. The reference is `src/components/ShelterOnboarding.tsx` with `shelter-onboarding.css`.

1. **Back link first, on its own line.** A text link above the page title (never beside it), at least 44px tall, in `--color-link`. It goes back to the previous step or the dashboard, not to the browser history.
2. **One page header.** Eyebrow, title and one short lead. The title takes focus when the step changes so screen readers hear where they are; it shows a focus ring only for keyboard focus.
3. **One form, one action bar.** The form ends in a single action bar: one full-width primary `Button` (`block`), with `FormStatus` directly under it. Secondary choices sit inside panels above the bar, never next to the primary button.
4. **`FormStatus` carries every outcome.** Saving, success and errors are announced there (polite live region), not in alerts or toasts. While saving, the button keeps its label's meaning ("Sending…") and uses `aria-disabled`, so focus is not lost.
5. **Panels for interruptions.** A same-name match, a hint or a claim suggestion appears as a labelled region panel with its own heading, which takes focus when it appears.
6. **Tokens only.** Onboarding stylesheets use `--color-*` tokens. Any rule that sets both a text colour and a background must use a pair declared in `src/design/contrast-pairs.json`; `npm run contrast:check` enforces this for the three onboarding stylesheets.

## Do's and Don'ts

### Do:

- **Do** put offer value, eligibility, dates and terms where a Guardian decides, in Wordmark Navy on Paper.
- **Do** let the business lead on its own pages, with ShelterPawtners as a quiet "powered by".
- **Do** pair every status colour with a word or an icon, and keep focus rings visible on both navy and white.
- **Do** mark every colour as provisional until the owner approves it.

### Don't:

- **Don't** use gradient text, glass blur, or a bar down one side of a rounded box.
- **Don't** put an eyebrow or kicker above a heading.
- **Don't** use a retired tagline or the word "Shop" in messaging.
- **Don't** imply guaranteed savings, verified savings totals, ratings, urgency or partnerships the data does not support.
- **Don't** use cartoon animals, more than two paw motifs on a page, or emoji as icons; icons come from lucide-react, the studio SVGs or `src/components/illustrations/`.
