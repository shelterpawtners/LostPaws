/**
 * The seal of certification for a ShelterCARD pet (verified adoption): a navy
 * medallion with a thin gold foil edge and a gold CERTIFIED band, so the word
 * reads first. All vector. `compact` is for small places such as the card back:
 * it drops the small lettering and enlarges the rest.
 */
import { useId } from "react";
import "./certified-seal.css";

const MARK_MONO = `${import.meta.env.BASE_URL}brand/sp/sp-D-mark-currentcolor.svg`;

const C = 170;
const point = (r: number, turn: number) => {
  const a = turn * 2 * Math.PI - Math.PI / 2;
  return `${(C + r * Math.cos(a)).toFixed(2)} ${(C + r * Math.sin(a)).toFixed(2)}`;
};
/** A closed outline that alternates between two radii: the foil's cut edge. */
const EDGE = `M${Array.from({ length: 112 }, (_, i) =>
  point(i % 2 ? 146 : 154, i / 112),
).join(" L")} Z`;

function Star({ x, y, r }: { x: number; y: number; r: number }) {
  const d = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * 2 * Math.PI - Math.PI / 2;
    const rad = i % 2 ? r * 0.44 : r;
    return `${(x + rad * Math.cos(a)).toFixed(2)} ${(y + rad * Math.sin(a)).toFixed(2)}`;
  }).join(" L");
  return <path d={`M${d} Z`} />;
}

/** Where each part sits, in the 340-unit square. */
const LAYOUT = {
  full: {
    mark: { x: 140, y: 68, w: 60, h: 52 },
    band: { y: 128, h: 60, size: 46 },
    adopted: { y: 222, size: 29, width: 148 },
    pet: { y: 255, size: 27, width: 192 },
    stars: 280,
  },
  compact: {
    mark: { x: 137, y: 36, w: 66, h: 56 },
    band: { y: 98, h: 80, size: 62 },
    adopted: { y: 222, size: 40, width: 196 },
    pet: { y: 263, size: 34, width: 198 },
    stars: 290,
  },
};

export function CertifiedSeal({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const foil = `url(#foil${id})`;
  const at = LAYOUT[compact ? "compact" : "full"];
  const bandTop = at.band.y;
  const bandEnd = bandTop + at.band.h;
  const bandMid = bandTop + at.band.h / 2;
  return (
    <svg
      className={["certSeal", className].filter(Boolean).join(" ")}
      viewBox="0 0 340 340"
      role="img"
      aria-label="Seal of certification: Certified Adopted Shelter Pet"
    >
      <defs>
        {/* Alternating light and dark bands read as reflective foil. */}
        <linearGradient id={`foil${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="certSeal__gold" />
          <stop offset="0.2" className="certSeal__shine" />
          <stop offset="0.45" className="certSeal__light" />
          <stop offset="0.6" className="certSeal__gold" />
          <stop offset="0.8" className="certSeal__shine" />
          <stop offset="1" className="certSeal__gold" />
        </linearGradient>
        <linearGradient id={`glint${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" className="certSeal__shine" stopOpacity="0" />
          <stop offset="0.5" className="certSeal__shine" stopOpacity="0.7" />
          <stop offset="1" className="certSeal__shine" stopOpacity="0" />
        </linearGradient>
        <path
          id={`arc${id}`}
          d={`M ${C - 111} ${C} A 111 111 0 0 1 ${C + 111} ${C}`}
        />
        <mask id={`mark${id}`} style={{ maskType: "alpha" }}>
          <image
            href={MARK_MONO}
            x={at.mark.x}
            y={at.mark.y}
            width={at.mark.w}
            height={at.mark.h}
          />
        </mask>
        <clipPath id={`cut${id}`}>
          <path d={EDGE} />
        </clipPath>
      </defs>

      <path d={EDGE} fill={foil} />
      <circle className="certSeal__face" cx={C} cy={C} r="141" />
      <circle cx={C} cy={C} r="134" fill="none" stroke={foil} strokeWidth="2" />

      {!compact && (
        <text className="certSeal__ring" fontSize="20">
          {/* Sized to stay above the gold band. */}
          <textPath
            href={`#arc${id}`}
            startOffset="50%"
            textAnchor="middle"
            textLength="228"
            lengthAdjust="spacingAndGlyphs"
          >
            SEAL OF CERTIFICATION
          </textPath>
        </text>
      )}
      <rect
        className="certSeal__mark"
        x={at.mark.x}
        y={at.mark.y}
        width={at.mark.w}
        height={at.mark.h}
        mask={`url(#mark${id})`}
      />

      <path
        className="certSeal__band"
        d={`M2 ${bandTop} H338 L324 ${bandMid} L338 ${bandEnd} H2 L16 ${bandMid} Z`}
        fill={foil}
      />
      <text
        className="certSeal__certified"
        x={C}
        y={bandMid}
        fontSize={at.band.size}
        textAnchor="middle"
        dominantBaseline="central"
        textLength="292"
        lengthAdjust="spacingAndGlyphs"
      >
        CERTIFIED
      </text>

      <g className="certSeal__words" textAnchor="middle">
        <text
          x={C}
          y={at.adopted.y}
          fontSize={at.adopted.size}
          textLength={at.adopted.width}
          lengthAdjust="spacingAndGlyphs"
        >
          ADOPTED
        </text>
        <text
          x={C}
          y={at.pet.y}
          fontSize={at.pet.size}
          textLength={at.pet.width}
          lengthAdjust="spacingAndGlyphs"
        >
          SHELTER PET
        </text>
      </g>
      <g fill={foil}>
        <Star x={C - 24} y={at.stars} r={6} />
        <Star x={C} y={at.stars + 3} r={9} />
        <Star x={C + 24} y={at.stars} r={6} />
      </g>

      {!compact && (
        <g clipPath={`url(#cut${id})`}>
          <rect
            className="certSeal__glint"
            x="-130"
            y="-40"
            width="60"
            height="420"
            fill={`url(#glint${id})`}
          />
        </g>
      )}
    </svg>
  );
}
