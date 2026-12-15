// Hand-authored line-art plates for ShelterPawtners pages.
// Ink follows CSS `color`; washes follow --plate-wash and --plate-accent.
import { illustrationA11y, type IllustrationProps } from "./illustrationA11y";

const WASH = { fill: "var(--plate-wash, var(--color-brand-fill))" } as const;
const ACCENT = { fill: "var(--plate-accent, var(--color-info-fill))" } as const;

/** pet profile booklet tilted with a collar ID tag on a ring and a checked price tag: your pet's record and adoption savings in one place. */
export function PlateGuardian({ className, title }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 240 200"
      fill="none"
      stroke="currentColor"
      strokeWidth={3.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...illustrationA11y(title)}
    >
      {title ? <title>{title}</title> : null}
      <g transform="translate(46 46) rotate(-8 35 48)">
        <g
          stroke="none"
          style={WASH}
          fillOpacity="0.45"
          transform="translate(4 4)"
        >
          <rect x="0" y="0" width="70" height="96" rx="9" />
        </g>
        <rect x="0" y="0" width="70" height="96" rx="9" />
        <path d="M71 6.5c3.6.6 5.5 3 5.5 6.5v78a9 9 0 0 1-9 9H13c-3.3 0-5.6-1.6-6.4-4.2" />
        <path strokeWidth={2} d="M12 6v84" />
        <g transform="translate(22 22) scale(.32)" strokeWidth="10.5">
          <path d="M8 42 50 6l42 36" />
          <path d="M20 31.7V12h11v10.3" />
          <path d="M18 40v34a10 10 0 0 0 10 10h9" />
          <path d="M82 40v34a10 10 0 0 1-10 10h-9" />
        </g>
        <path strokeWidth={2} d="M22 66h32M27 74h22" />
        <g
          stroke="none"
          style={ACCENT}
          fillOpacity="0.55"
          transform="translate(3 3)"
        >
          <path d="M48 100v14l-6-4.5-6 4.5v-14z" />
        </g>
        <path d="M48 100.5V114l-6-4.5-6 4.5v-13.5" />
      </g>
      <g transform="rotate(8 180 58)">
        <g stroke="none" style={ACCENT} fillOpacity="0.5">
          <circle cx="183" cy="101" r="21" />
        </g>
        <circle cx="180" cy="98" r="21" />
        <circle cx="180" cy="70" r="9" />
        <g fill="currentColor" stroke="none" transform="translate(170 91)">
          <path d="M10 10.4c-3.1 0-5.7 3.2-5.7 5.5 0 1.7 1.2 2.7 2.8 2.7 1.2 0 1.8-.6 2.9-.6s1.7.6 2.9.6c1.6 0 2.8-1 2.8-2.7 0-2.3-2.6-5.5-5.7-5.5z" />
          <ellipse
            cx="3.2"
            cy="8.7"
            rx="1.9"
            ry="2.4"
            transform="rotate(-24 3.2 8.7)"
          />
          <ellipse
            cx="7.4"
            cy="4.3"
            rx="2.1"
            ry="2.7"
            transform="rotate(-8 7.4 4.3)"
          />
          <ellipse
            cx="12.6"
            cy="4.3"
            rx="2.1"
            ry="2.7"
            transform="rotate(8 12.6 4.3)"
          />
          <ellipse
            cx="16.8"
            cy="8.7"
            rx="1.9"
            ry="2.4"
            transform="rotate(24 16.8 8.7)"
          />
        </g>
      </g>
      <g transform="translate(144 160) rotate(-16)">
        <g
          stroke="none"
          style={WASH}
          fillOpacity="0.45"
          transform="translate(3 3)"
        >
          <path d="M0 0 17-18h39a6 6 0 0 1 6 6v24a6 6 0 0 1-6 6H17Z" />
        </g>
        <path d="M0 0 17-18h39a6 6 0 0 1 6 6v24a6 6 0 0 1-6 6H17Z" />
        <circle strokeWidth={2} cx="14" cy="0" r="3.2" />
        <path d="m28 0 7 7 15-15" />
      </g>
      <path strokeWidth={2} d="M212 132v8M208 136h8M206 168v5M203.5 170.5h5" />
    </svg>
  );
}

/** Logo-style house with an open front door, a leash trailing out of the doorway and a checked clipboard leaning on the step: the shelter hands off the pet's history at adoption. */
export function PlateShelter({ className, title }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 240 200"
      fill="none"
      stroke="currentColor"
      strokeWidth={3.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...illustrationA11y(title)}
    >
      {title ? <title>{title}</title> : null}
      <g
        stroke="none"
        style={WASH}
        fillOpacity="0.4"
        transform="translate(4 4)"
      >
        <path d="M100 170V110a8 8 0 0 1 8-8h24a8 8 0 0 1 8 8v60z" />
      </g>
      <g
        stroke="none"
        style={ACCENT}
        fillOpacity="0.35"
        transform="translate(3 3)"
      >
        <path d="M140 106 127 113v52l13 5z" />
      </g>
      <path d="M34 98 120 32l86 66" />
      <path d="M64 75V44h18v17.2" />
      <path d="M54 96v72a10 10 0 0 0 10 10h14" />
      <path d="M186 96v33" />
      <path d="M100 170V110a8 8 0 0 1 8-8h24a8 8 0 0 1 8 8v60" />
      <path d="M140 106 127 113v52l13 5" />
      <g fill="currentColor" stroke="none">
        <circle cx="131.5" cy="139" r="2.2" />
      </g>
      <path d="M92 170v4a4 4 0 0 0 4 4h48a4 4 0 0 0 4-4v-4" />
      <path strokeWidth={2} d="M115.4 152.6a3.2 3.2 0 1 1 3 3.6" />
      <path d="M117 157c-2 7-7 11.5-17 12.6-6 .7-8.6 2.6-9.8 6.6-1.6 5.4-7 9.4-19.2 10.8" />
      <path d="M71 187c-5-8-25-11-28-3-2.6 7 17.4 9.6 28 3Z" />
      <g transform="translate(156 136) rotate(-6 16 21)">
        <g
          stroke="none"
          style={WASH}
          fillOpacity="0.45"
          transform="translate(3 3)"
        >
          <rect x="0" y="0" width="32" height="42" rx="4" />
        </g>
        <rect x="0" y="0" width="32" height="42" rx="4" />
        <path d="M10 0v-3a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v3" />
        <path d="m7 15 3 3 6-6M7 29l3 3 6-6" />
        <path strokeWidth={2} d="M20 15h6M20 29h6" />
      </g>
      <path d="M200 178h18" />
    </svg>
  );
}

/** Small storefront with a scalloped striped awning, a blank hanging shop sign, a window with a tag and a door: a local pet business welcoming adopters. */
export function PlatePetBusiness({ className, title }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 240 200"
      fill="none"
      stroke="currentColor"
      strokeWidth={3.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...illustrationA11y(title)}
    >
      {title ? <title>{title}</title> : null}
      <g stroke="none" style={WASH} fillOpacity="0.45">
        <path d="M51 82h16l-8 24H42z" />
        <path d="M83 82h16l-2 24H79z" />
        <path d="M115 82h16l2 24h-18z" />
        <path d="M147 82h16l8 24h-18z" />
      </g>
      <g
        stroke="none"
        style={ACCENT}
        fillOpacity="0.35"
        transform="translate(4 4)"
      >
        <rect x="58" y="124" width="54" height="40" rx="5" />
        <rect x="190" y="70" width="32" height="22" rx="5" />
      </g>
      <path d="M40 52h144" />
      <path d="M48 52v26M176 52v26" />
      <path d="M48 78h128" />
      <path d="m48 78-8 26M176 78l8 26" />
      <path d="M40 104a9 9 0 0 0 18 0 9 9 0 0 0 18 0 9 9 0 0 0 18 0 9 9 0 0 0 18 0 9 9 0 0 0 18 0 9 9 0 0 0 18 0 9 9 0 0 0 18 0 9 9 0 0 0 18 0" />
      <path
        strokeWidth={2}
        d="m64 78-6 26M80 78l-4 26M96 78l-2 26M112 78v26M128 78l2 26M144 78l4 26M160 78l6 26"
      />
      <path d="M48 118v54M176 118v54" />
      <rect x="58" y="124" width="54" height="40" rx="5" />
      <path strokeWidth={2} d="M85 124v6M64 138l8-8M64 146l14-14" />
      <g transform="rotate(-10 85 130)">
        <path d="M85 130l9 9v15a3 3 0 0 1-3 3H79a3 3 0 0 1-3-3v-15z" />
        <circle strokeWidth={2} cx="85" cy="138.5" r="2.2" />
        <path strokeWidth={2} d="m80.5 148 3 3 6-6" />
      </g>
      <path d="M126 172v-44a6 6 0 0 1 6-6h24a6 6 0 0 1 6 6v44" />
      <rect strokeWidth={2} x="134" y="130" width="20" height="16" rx="3" />
      <path strokeWidth={2} d="M138 140l6-6" />
      <g fill="currentColor" stroke="none">
        <circle cx="155" cy="152" r="2.2" />
      </g>
      <path d="M176 60h40" />
      <path strokeWidth={2} d="m176 72 12-12M196 60v10M216 60v10" />
      <rect x="190" y="70" width="32" height="22" rx="5" />
      <path d="M28 172h190" />
    </svg>
  );
}

/** Peaked event vendor tent with a scalloped valance, a string of round festoon lights and a beamed music note: festival vendors supporting adoption. */
export function PlateRaveVendor({ className, title }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 240 200"
      fill="none"
      stroke="currentColor"
      strokeWidth={3.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...illustrationA11y(title)}
    >
      {title ? <title>{title}</title> : null}
      <g
        stroke="none"
        style={WASH}
        fillOpacity="0.42"
        transform="translate(4 4)"
      >
        <path d="M34 88 120 40l86 48z" />
        <rect x="58" y="146" width="124" height="30" rx="3" />
      </g>
      <path d="M120 40V24" />
      <path d="M120 24l15 6-15 6" />
      <path d="M34 88 120 40l86 48" />
      <path strokeWidth={2} d="m120 40-30 48M120 40l30 48" />
      <path d="M34 88h172" />
      <path d="M34 88a10.75 10.75 0 0 0 21.5 0 10.75 10.75 0 0 0 21.5 0 10.75 10.75 0 0 0 21.5 0 10.75 10.75 0 0 0 21.5 0 10.75 10.75 0 0 0 21.5 0 10.75 10.75 0 0 0 21.5 0 10.75 10.75 0 0 0 21.5 0 10.75 10.75 0 0 0 21.5 0" />
      <path d="M44 102v76M196 102v76" />
      <path strokeWidth={2} d="M44 108q76 26 152 0" />
      <path
        strokeWidth={2}
        d="M65.7 113.6v4M87.4 117.6v4M109.1 119.6v4M130.9 119.6v4M152.6 117.6v4M174.3 113.6v4"
      />
      <g stroke="none" style={ACCENT} fillOpacity="0.7">
        <circle cx="65.7" cy="123" r="5" />
        <circle cx="87.4" cy="127" r="5" />
        <circle cx="109.1" cy="129" r="5" />
        <circle cx="130.9" cy="129" r="5" />
        <circle cx="152.6" cy="127" r="5" />
        <circle cx="174.3" cy="123" r="5" />
      </g>
      <g strokeWidth={2}>
        <circle cx="65.7" cy="123" r="5" />
        <circle cx="87.4" cy="127" r="5" />
        <circle cx="109.1" cy="129" r="5" />
        <circle cx="130.9" cy="129" r="5" />
        <circle cx="152.6" cy="127" r="5" />
        <circle cx="174.3" cy="123" r="5" />
      </g>
      <path d="M52 146h136" />
      <path d="M58 146v30M182 146v30" />
      <g fill="currentColor" stroke="none">
        <ellipse
          cx="183"
          cy="55"
          rx="5.2"
          ry="4"
          transform="rotate(-20 183 55)"
        />
        <ellipse
          cx="205"
          cy="49"
          rx="5.2"
          ry="4"
          transform="rotate(-20 205 49)"
        />
      </g>
      <path d="M187.6 53.5V31.5M209.6 47.5v-22" />
      <path d="m187.6 31.5 22-6" />
      <path d="M24 178h192" />
    </svg>
  );
}

/** Wide path running left to right past a logo-style house, a pet profile booklet and a checked price tag: adopt, keep the record, save. */
export function PlateHomePath({ className, title }: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 600 200"
      fill="none"
      stroke="currentColor"
      strokeWidth={3.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...illustrationA11y(title)}
    >
      {title ? <title>{title}</title> : null}
      <path
        strokeDasharray="0 11"
        d="M20 170c50-8 100-8 150-4s90 6 130 2 90-8 130-4 100 8 150 0"
      />
      <g transform="translate(60 64)">
        <g
          stroke="none"
          style={ACCENT}
          fillOpacity="0.35"
          transform="translate(4 4)"
        >
          <path d="M18 40v34a10 10 0 0 0 10 10h44a10 10 0 0 0 10-10V40L50 12z" />
        </g>
        <path d="M8 42 50 6l42 36" />
        <path d="M20 31.7V12h11v10.3" />
        <path d="M18 40v34a10 10 0 0 0 10 10h9" />
        <path d="M82 40v34a10 10 0 0 1-10 10h-9" />
        <path d="M50 70c-7.5-5.2-12-9-12-13.6a6 6 0 0 1 12-1.6 6 6 0 0 1 12 1.6c0 4.6-4.5 8.4-12 13.6z" />
      </g>
      <g transform="translate(265 52) rotate(-6 35 48)">
        <g
          stroke="none"
          style={WASH}
          fillOpacity="0.45"
          transform="translate(4 4)"
        >
          <rect x="0" y="0" width="70" height="96" rx="9" />
        </g>
        <rect x="0" y="0" width="70" height="96" rx="9" />
        <path d="M71 6.5c3.6.6 5.5 3 5.5 6.5v78a9 9 0 0 1-9 9H13c-3.3 0-5.6-1.6-6.4-4.2" />
        <path strokeWidth={2} d="M12 6v84" />
        <g transform="translate(22 22) scale(.32)" strokeWidth="10.5">
          <path d="M8 42 50 6l42 36" />
          <path d="M20 31.7V12h11v10.3" />
          <path d="M18 40v34a10 10 0 0 0 10 10h9" />
          <path d="M82 40v34a10 10 0 0 1-10 10h-9" />
        </g>
        <path strokeWidth={2} d="M22 66h32M27 74h22" />
      </g>
      <g
        transform="translate(452 126) rotate(-18) scale(1.25)"
        strokeWidth="2.8"
      >
        <g
          stroke="none"
          style={WASH}
          fillOpacity="0.45"
          transform="translate(3 3)"
        >
          <path d="M0 0 17-18h39a6 6 0 0 1 6 6v24a6 6 0 0 1-6 6H17Z" />
        </g>
        <path d="M0 0 17-18h39a6 6 0 0 1 6 6v24a6 6 0 0 1-6 6H17Z" />
        <circle strokeWidth="1.6" cx="14" cy="0" r="3.2" />
        <path d="m28 0 7 7 15-15" />
      </g>
      <path strokeWidth={2} d="M548 92v9M543.5 96.5h9M534 132v6M531 135h6" />
    </svg>
  );
}
