/**
 * Colours and fonts for the ShelterCARD video loops. These mirror
 * src/design/tokens.css (the one source of truth for the app); the render
 * script fails if any value here drifts from that file.
 */
export const T = {
  surfaceInverse: "#0b1426", // --color-surface-inverse
  surfaceInverseRaised: "#13213b", // --color-surface-inverse-raised
  surface: "#ffffff", // --color-surface
  surfaceSubtle: "#f6f7fb", // --color-surface-subtle
  border: "#d9dfea", // --color-border
  ink: "#13213b", // --color-ink
  inkMuted: "#4a5878", // --color-ink-muted
  inkInverse: "#f5f7fc", // --color-ink-inverse
  inkInverseMuted: "#afc0dd", // --color-ink-inverse-muted
  action: "#7e3fc9", // --color-action
  actionPressed: "#56278d", // --color-action-pressed
  sidePeople: "#0a7874", // --color-side-people
  onAction: "#ffffff", // --color-on-action
  success: "#0a7861", // --color-success
  successBg: "#e7f6f1", // --color-success-bg
  brandAquaGlow: "#3bd6dd", // --color-brand-aqua-glow
  brandMagentaGlow: "#cf4ed0", // --color-brand-magenta-glow
  brandViolet: "#8e57d0", // --color-brand-violet
  cardFace: "#0b1426", // --color-card-face
  cardInk: "#f5f7fc", // --color-card-ink
  cardLine: "#c9d4ea", // --color-card-line
  cardAccent: "#3bd6dd", // --color-card-accent
  cardTag: "#6e34b8", // --color-card-tag
  cardPunch: "#3bd6dd", // --color-card-punch
  cardPunchMilestone: "#a97ff0", // --color-card-punch-milestone
  cardPunchEmpty: "#7c879c", // --color-card-punch-empty
} as const;

/** Token names for the drift check, in the same order as T. */
export const TOKEN_NAMES: Record<keyof typeof T, string> = {
  surfaceInverse: "--color-surface-inverse",
  surfaceInverseRaised: "--color-surface-inverse-raised",
  surface: "--color-surface",
  surfaceSubtle: "--color-surface-subtle",
  border: "--color-border",
  ink: "--color-ink",
  inkMuted: "--color-ink-muted",
  inkInverse: "--color-ink-inverse",
  inkInverseMuted: "--color-ink-inverse-muted",
  action: "--color-action",
  actionPressed: "--color-action-pressed",
  sidePeople: "--color-side-people",
  onAction: "--color-on-action",
  success: "--color-success",
  successBg: "--color-success-bg",
  brandAquaGlow: "--color-brand-aqua-glow",
  brandMagentaGlow: "--color-brand-magenta-glow",
  brandViolet: "--color-brand-violet",
  cardFace: "--color-card-face",
  cardInk: "--color-card-ink",
  cardLine: "--color-card-line",
  cardAccent: "--color-card-accent",
  cardTag: "--color-card-tag",
  cardPunch: "--color-card-punch",
  cardPunchMilestone: "--color-card-punch-milestone",
  cardPunchEmpty: "--color-card-punch-empty",
};

export const DISPLAY = "Outfit";
export const BODY = "Manrope";

export const SIZE = 1080;
export const FPS = 30;
