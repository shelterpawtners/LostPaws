/**
 * Shared SVG parts for the ShelterCARD loops: the card front (drawn to the
 * locked issue 610 layout at 548 x 345), the house punch, the punch tool and
 * the burst. Plain SVG so the same markup renders in Remotion and in the
 * Node frame renderer.
 */
import qrcode from "qrcode-generator";
import { RUBY_PHOTO_HREF } from "./ruby-photo";
import { createContext, useContext, type ReactNode } from "react";
import { BODY, DISPLAY, T } from "./tokens";

export const CARD_W = 548;
export const CARD_H = 345;
export const HOUSE =
  "M3 11.2 L6.6 8.2 V4.4 H9.3 V5.9 L12 3.6 L21 11.2 V20.4 Q21 22 19.4 22 H4.6 Q3 22 3 20.4 Z";
export const PUNCHES = 10;

/** Punch i (0-based) is a milestone when it is every fifth. */
export const isMilestone = (i: number) => (i + 1) % 5 === 0;

/** Left edge of punch i on the card. */
export const punchX = (i: number) => 128.5 + i * 30;
export const PUNCH_Y = 304;
export const PUNCH_SIZE = 21;

export function House({
  x,
  y,
  size,
  state,
  scale = 1,
}: {
  x: number;
  y: number;
  size: number;
  state: "empty" | "filled" | "milestone";
  scale?: number;
}) {
  const s = (size / 24) * scale;
  const off = (size - 24 * s) / 2;
  const fill =
    state === "empty"
      ? "none"
      : state === "milestone"
        ? T.cardPunchMilestone
        : T.cardPunch;
  return (
    <path
      d={HOUSE}
      transform={`translate(${x + off} ${y + off}) scale(${s})`}
      fill={fill}
      stroke={state === "empty" ? T.cardPunchEmpty : fill}
      strokeWidth={state === "empty" ? 1.5 / s : 0}
      strokeLinejoin="round"
    />
  );
}

/**
 * What the loops print on the card and in the booklet. The default is the
 * sample card; a community edition (owner ask 2026-12-17) passes its own
 * through CardDataContext, so every scene renders it unchanged.
 */
export type CardData = {
  petName: string;
  /** Shelter named top right, with the label above it. */
  shelter: string;
  initials: string;
  shelterLabel: string;
  /** Community edition pill under the pet's name, e.g. "Royal Oak edition". */
  edition?: string;
  certified: boolean;
  details: [string, string][];
  code: string;
  backShelter: string;
  backNote: string;
  /** A photo (data URL) for the back; otherwise a marked placeholder. */
  photoHref?: string;
  photoNote?: string;
  offers: [string, string, string][];
};

/**
 * Ruby, the ShelterPawtners family dog, as on the site (sheltercard-motion/
 * ruby.ts): no verified adoption, so no "Certified" badge or "Adopted from".
 */
export const SAMPLE_CARD_DATA: CardData = {
  petName: "Ruby",
  shelter: "Royal Oak Animal Shelter",
  initials: "RO",
  shelterLabel: "Local shelter",
  edition: "Royal Oak edition",
  certified: false,
  details: [
    ["Came from", "Rescued in Detroit"],
    ["Card", "SC-RUBY-0001"],
  ],
  code: "SC-RUBY-0001",
  backShelter: "Royal Oak Animal Shelter",
  backNote: "Example card. Offers and terms vary by business.",
  photoHref: RUBY_PHOTO_HREF,
  offers: [
    ["Sample Groomer", "15% off a first full groom", "One per pet"],
    ["Sample Pet Supply", "$5 off a $25 purchase", "Up to 2 per Guardian"],
  ],
};

export const CardDataContext = createContext<CardData>(SAMPLE_CARD_DATA);
export const useCardData = () => useContext(CardDataContext);

export type CardProps = {
  markHref: string;
  /** How many punches are filled. */
  filled: number;
  /** A punch that is popping in, with its 0..1 progress. */
  pop?: { index: number; t: number };
  petName?: string;
  shelter?: string;
  initials?: string;
};

/** The card front, origin top left, 548 x 345. */
export function CardFront({ markHref, filled, pop, ...given }: CardProps) {
  const d = useCardData();
  const petName = given.petName ?? d.petName;
  const shelter = given.shelter ?? d.shelter;
  const initials = given.initials ?? d.initials;
  return (
    <g>
      <rect width={CARD_W} height={CARD_H} rx={22} fill={T.cardFace} />
      <rect
        x={0.75}
        y={0.75}
        width={CARD_W - 1.5}
        height={CARD_H - 1.5}
        rx={21.5}
        fill="none"
        stroke={T.cardLine}
        strokeOpacity={0.22}
        strokeWidth={1.5}
      />
      <text
        x={24}
        y={52}
        fill={T.cardInk}
        fontFamily={DISPLAY}
        fontWeight={700}
        fontSize={28}
      >
        {petName}
      </text>
      {d.edition && (
        <g>
          <rect
            x={24}
            y={64}
            width={d.edition.length * 7.4 + 22}
            height={21}
            rx={10.5}
            fill="none"
            stroke={T.cardAccent}
            strokeOpacity={0.6}
          />
          <text
            x={35}
            y={78.5}
            fill={T.cardAccent}
            fontFamily={BODY}
            fontWeight={700}
            fontSize={10}
            letterSpacing={0.6}
          >
            {d.edition.toUpperCase()}
          </text>
        </g>
      )}
      <text
        x={464}
        y={42}
        textAnchor="end"
        fill={T.cardLine}
        fontFamily={BODY}
        fontWeight={500}
        fontSize={10.5}
      >
        {d.shelterLabel}
      </text>
      <text
        x={464}
        y={56}
        textAnchor="end"
        fill={T.cardInk}
        fontFamily={BODY}
        fontWeight={700}
        fontSize={10.5}
      >
        {shelter}
      </text>
      <circle
        cx={499}
        cy={47}
        r={24}
        fill={T.surfaceInverseRaised}
        stroke={T.cardLine}
        strokeOpacity={0.5}
      />
      <text
        x={499}
        y={53}
        textAnchor="middle"
        fill={T.cardAccent}
        fontFamily={DISPLAY}
        fontWeight={700}
        fontSize={17}
      >
        {initials}
      </text>
      <image href={markHref} x={61} y={122} width={104} height={88} />
      <text
        x={179}
        y={182}
        fill={T.cardInk}
        fontFamily={DISPLAY}
        fontWeight={600}
        fontSize={46}
        letterSpacing={-0.7}
      >
        Shelter
      </text>
      <rect x={333} y={139} width={154} height={53} rx={10} fill={T.cardTag} />
      <text
        x={410}
        y={182}
        textAnchor="middle"
        fill={T.onAction}
        fontFamily={DISPLAY}
        fontWeight={800}
        fontSize={46}
        letterSpacing={-0.7}
      >
        CARD
      </text>
      <g transform="translate(142 225)">
        <circle
          cx={8.5}
          cy={8.5}
          r={7.1}
          fill="none"
          stroke={T.cardAccent}
          strokeWidth={1.84}
        />
        <path
          d="M5.7 8.5 l2.1 2.1 3.5 -4.2"
          fill="none"
          stroke={T.cardAccent}
          strokeWidth={1.84}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <text
        x={166}
        y={238}
        fill={T.cardLine}
        fontFamily={BODY}
        fontWeight={600}
        fontSize={13.5}
      >
        <tspan fill={T.cardInk} fontWeight={800}>
          C
        </tspan>
        ertified{" "}
        <tspan fill={T.cardInk} fontWeight={800}>
          A
        </tspan>
        doption{" "}
        <tspan fill={T.cardInk} fontWeight={800}>
          R
        </tspan>
        eward{" "}
        <tspan fill={T.cardInk} fontWeight={800}>
          D
        </tspan>
        iscounts
      </text>
      {Array.from({ length: PUNCHES }, (_, i) => {
        const on = i < filled;
        const popping = pop && pop.index === i;
        const state = on ? (isMilestone(i) ? "milestone" : "filled") : "empty";
        return (
          <g key={i}>
            {popping && (
              <House
                x={punchX(i)}
                y={PUNCH_Y}
                size={PUNCH_SIZE}
                state="empty"
              />
            )}
            <House
              x={punchX(i)}
              y={PUNCH_Y}
              size={PUNCH_SIZE}
              state={
                popping ? (isMilestone(i) ? "milestone" : "filled") : state
              }
              scale={popping ? popScale(pop.t) : 1}
            />
          </g>
        );
      })}
    </g>
  );
}

/** 0 -> overshoot -> 1 for a punch landing. */
export function popScale(t: number) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  // quick rise past 1, settle back
  const over = 1.35;
  return t < 0.45 ? (t / 0.45) * over : over - ((t - 0.45) / 0.55) * (over - 1);
}

/** The punch tool from the in-app animation, 48 x 72, die at the bottom. */
export function PunchTool({ milestone }: { milestone: boolean }) {
  const die = milestone ? T.cardPunchMilestone : T.cardPunch;
  return (
    <g>
      <rect x={6} y={0} width={36} height={14} rx={7} fill={T.inkInverse} />
      <rect x={20} y={14} width={8} height={16} fill={T.inkInverseMuted} />
      <path
        d="M16 30 h16 M17 34 h14 M16 38 h16"
        stroke={T.inkInverseMuted}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <rect x={8} y={40} width={32} height={8} rx={3} fill={T.inkInverse} />
      <path
        d={HOUSE}
        transform="translate(12 46) scale(1)"
        fill={die}
        stroke={T.surfaceInverse}
        strokeWidth={1}
      />
    </g>
  );
}

/** Ring and sparks around (0,0); t runs 0..1. */
export function Burst({
  t,
  milestone,
  r = 34,
}: {
  t: number;
  milestone: boolean;
  r?: number;
}) {
  if (t <= 0 || t >= 1) return null;
  const c = milestone ? T.cardPunchMilestone : T.cardPunch;
  const ringR = r * (0.4 + 0.9 * t);
  const fade = 1 - t;
  const sparks: ReactNode[] = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const d0 = r * (0.5 + 0.9 * t);
    const d1 = d0 + r * 0.35 * (1 - t * 0.6);
    sparks.push(
      <line
        key={k}
        x1={Math.cos(a) * d0}
        y1={Math.sin(a) * d0}
        x2={Math.cos(a) * d1}
        y2={Math.sin(a) * d1}
        stroke={k % 2 ? T.brandMagentaGlow : c}
        strokeWidth={4}
        strokeLinecap="round"
        opacity={fade}
      />,
    );
  }
  return (
    <g>
      <circle
        r={ringR}
        fill="none"
        stroke={c}
        strokeWidth={4 * fade + 1}
        opacity={fade}
      />
      {sparks}
    </g>
  );
}

/** Studio backdrop: navy with soft aqua and violet glows. */
export function Backdrop({
  size,
  drift = 0,
  tone = "navy",
}: {
  size: number;
  drift?: number;
  /** A brand ground that sets a navy card apart from its surroundings. */
  tone?: "navy" | "violet" | "teal";
}) {
  const ground = {
    navy: [T.surfaceInverse, T.brandAquaGlow, T.brandViolet, 0.22, 0.28],
    violet: [T.actionPressed, T.action, T.brandMagentaGlow, 0.85, 0.5],
    teal: [T.sidePeople, T.brandAquaGlow, T.surfaceInverse, 0.4, 0.5],
  } as const;
  const [base, glowA, glowB, a, b] = ground[tone];
  const dx = Math.sin(drift * Math.PI * 2) * 40;
  return (
    <g>
      <defs>
        <radialGradient id="glowA" cx={0.3 + dx / size} cy={0.25} r={0.6}>
          <stop offset={0} stopColor={glowA} stopOpacity={a} />
          <stop offset={1} stopColor={glowA} stopOpacity={0} />
        </radialGradient>
        <radialGradient id="glowB" cx={0.75 - dx / size} cy={0.8} r={0.6}>
          <stop offset={0} stopColor={glowB} stopOpacity={b} />
          <stop offset={1} stopColor={glowB} stopOpacity={0} />
        </radialGradient>
      </defs>
      <rect width={size} height={size} fill={base} />
      <rect width={size} height={size} fill="url(#glowA)" />
      <rect width={size} height={size} fill="url(#glowB)" />
    </g>
  );
}

/** A soft shadow filter for floating objects. */
export function ShadowDefs() {
  return (
    <defs>
      <filter id="lift" x="-20%" y="-20%" width="140%" height="160%">
        <feDropShadow
          dx={0}
          dy={24}
          stdDeviation={22}
          floodColor="#000000"
          floodOpacity={0.45}
        />
      </filter>
    </defs>
  );
}

/** The card back, 548 x 345: photo spot, name, badge, details and QR. */
export function CardBack({ petName: name }: { petName?: string }) {
  const d = useCardData();
  const petName = name ?? d.petName;
  const qr = d.code === SAMPLE_CARD_DATA.code ? EXAMPLE_QR : qrFor(d.code);
  const q = 100 / qr.size;
  return (
    <g>
      <rect width={CARD_W} height={CARD_H} rx={22} fill={T.cardFace} />
      <rect
        x={0.75}
        y={0.75}
        width={CARD_W - 1.5}
        height={CARD_H - 1.5}
        rx={21.5}
        fill="none"
        stroke={T.cardLine}
        strokeOpacity={0.22}
        strokeWidth={1.5}
      />
      <rect
        x={22}
        y={20}
        width={150}
        height={176}
        rx={14}
        fill={T.surfaceInverseRaised}
      />
      {d.photoHref ? (
        <>
          <defs>
            <clipPath id="photoClip">
              <rect x={22} y={20} width={150} height={176} rx={14} />
            </clipPath>
          </defs>
          <image
            href={d.photoHref}
            x={22}
            y={20}
            width={150}
            height={176}
            preserveAspectRatio="xMidYMid slice"
            clipPath="url(#photoClip)"
          />
        </>
      ) : (
        <>
          <path
            d={HOUSE}
            transform="translate(67 66) scale(2.5)"
            fill="none"
            stroke={T.cardLine}
            strokeOpacity={0.6}
            strokeWidth={0.8}
          />
          {d.photoNote && (
            <text
              x={97}
              y={164}
              textAnchor="middle"
              fill={T.cardLine}
              fontFamily={BODY}
              fontWeight={600}
              fontSize={11}
            >
              {d.photoNote}
            </text>
          )}
        </>
      )}
      {d.certified && (
        <>
          <rect
            x={22}
            y={206}
            width={150}
            height={26}
            rx={13}
            fill={T.cardTag}
          />
          <text
            x={97}
            y={223}
            textAnchor="middle"
            fill={T.onAction}
            fontFamily={BODY}
            fontWeight={700}
            fontSize={11}
          >
            Certified Shelter Pet
          </text>
        </>
      )}
      <text
        x={192}
        y={52}
        fill={T.cardInk}
        fontFamily={DISPLAY}
        fontWeight={700}
        fontSize={30}
      >
        {petName}
      </text>
      {d.details.map(([k, v], i) => (
        <g key={k}>
          <text
            x={192}
            y={86 + i * 24}
            fill={T.cardLine}
            fontFamily={BODY}
            fontWeight={500}
            fontSize={12.5}
          >
            {k}
          </text>
          <text
            x={262}
            y={86 + i * 24}
            fill={T.cardInk}
            fontFamily={BODY}
            fontWeight={700}
            fontSize={12.5}
          >
            {v}
          </text>
        </g>
      ))}
      <g transform="translate(424 24)">
        <rect width={100} height={100} rx={6} fill={T.surface} />
        <path d={qr.path} transform={`scale(${q})`} fill={T.surfaceInverse} />
      </g>
      <text
        x={474}
        y={142}
        textAnchor="middle"
        fill={T.cardLine}
        fontFamily={BODY}
        fontWeight={500}
        fontSize={10.5}
      >
        Scan at the counter
      </text>
      <rect
        x={0}
        y={262}
        width={CARD_W}
        height={83}
        fill={T.surfaceInverseRaised}
        clipPath="url(#backClip)"
      />
      <text
        x={24}
        y={298}
        fill={T.cardInk}
        fontFamily={BODY}
        fontWeight={700}
        fontSize={13}
      >
        {d.backShelter}
      </text>
      <text
        x={24}
        y={320}
        fill={T.cardLine}
        fontFamily={BODY}
        fontWeight={500}
        fontSize={11}
      >
        {d.backNote}
      </text>
      <defs>
        <clipPath id="backClip">
          <rect width={CARD_W} height={CARD_H} rx={22} />
        </clipPath>
      </defs>
    </g>
  );
}

/** The QR for the sample card, as an SVG path in module units. */
function qrFor(value: string) {
  const qr = qrcode(0, "M");
  qr.addData(value);
  qr.make();
  const count = qr.getModuleCount();
  let d = "";
  for (let r = 0; r < count; r++)
    for (let c = 0; c < count; c++)
      if (qr.isDark(r, c)) d += `M${c + 2} ${r + 2}h1v1h-1z`;
  return { path: d, size: count + 4 };
}
/** The example card has no adoption to check, so its QR explains the card. */
const EXAMPLE_QR = qrFor("https://shelterpawtners.com/sheltercard");
