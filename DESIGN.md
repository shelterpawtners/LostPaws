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

<!-- impeccable:design-map -->

Name: ShelterPawtners
Colors: ink #13213b, ink-muted #4a5878, ink-inverse #f5f7fc, ink-inverse-muted #afc0dd, link #4647c7, link-inverse #d4c6f7, surface #ffffff, surface-subtle #f6f7fb, surface-sunken #eef1f7, surface-inverse #0b1426 (+48 more in the frontmatter)
Fonts: Outfit (display, headline, title); Manrope (body, label, meta)
Spacing: base 4px, xs 8px, sm 12px, md 16px, lg 24px, xl 40px, section 72px
Radius: sm 6px, md 10px, panel 14px, lg 16px, xl 24px, pill 999px
North Star: "The Lit Porch" _(inferred from the brand docs and the approved dark header; the owner may rename it)_
Rules:

- The Porch Light Rule. Iridescence belongs to the mark.
- The Readable Text Rule. (founder, 2026-12-08) Text must read clearly at a glance, not just pass a calculator.
- The One Action Rule. Porch Violet marks the primary action.
- The Headline Speaks Rule. No eyebrow or kicker text above a heading.
- The Offset Rule. Every shadow has a vertical offset and a soft blur.
  Elevation:
- xs: 0 1px 2px rgb(19 33 59 / .08)
- sm: 0 2px 6px … / .08, 0 1px 2px … / .06
- md: 0 10px 28px … / .10, 0 2px 6px … / .06
- lg: 0 24px 60px … / .14
  Don't:
- Do not pass legacy classes (`btn`, `btn quiet`, `btn primary`, `marketButton*`) to `Button`; delete the page rule instead.
- Don't use gradient text, glass blur, or a bar down one side of a rounded box.
- Don't put an eyebrow or kicker above a heading.
- Don't use a retired tagline or the word "Shop" in messaging.
- Don't imply guaranteed savings, verified savings totals, ratings, urgency or partnerships the data does not support.
- Don't use cartoon animals, more than two paw motifs on a page, or emoji as icons; icons come from lucide-react, the studio SVGs or `src/components/illustrations/`.
  Do:
- Do put offer value, eligibility, dates and terms where a Guardian decides, in Wordmark Navy on Paper.
- Do let the business lead on its own pages, with ShelterPawtners as a quiet "powered by".
- Do pair every status colour with a word or an icon, and keep focus rings visible on both navy and white.
- (+1 more)
  Map: src/design/tokens.css
  Map: docs/design/BRAND-DESIGN-SYSTEM.md
  Map: src/design/contrast-pairs.json
  Map: src/design/ui/
  Map: src/design/ui/primitives.css
  Map: src/design/ui
  Map: scripts/check-design-tokens.mjs
  Map: src/components
  Full: .impeccable/design-full.md (read a section when you need its detail)
