/**
 * The gold foil seal for a pet whose adoption is verified: a serrated medallion
 * with ribbon tails, "Certified Adopted / Shelter Pet" around our own mark.
 * All vector, so it stays sharp at any size and prints cleanly. Colors come
 * from the --color-seal-* tokens through sheltercard-book.css.
 */
import { useId } from "react";

const MARK_MONO = `${import.meta.env.BASE_URL}brand/sp/sp-D-mark-currentcolor.svg`;

const C = 160;
const point = (r: number, turn: number) => {
  const a = turn * 2 * Math.PI - Math.PI / 2;
  return `${(C + r * Math.cos(a)).toFixed(2)} ${(C + r * Math.sin(a)).toFixed(2)}`;
};
/** A closed outline that alternates between two radii: the foil's cut edge. */
const serrated = (outer: number, inner: number, teeth: number) =>
  `M${Array.from({ length: teeth * 2 }, (_, i) =>
    point(i % 2 ? inner : outer, i / (teeth * 2)),
  ).join(" L")} Z`;

const EDGE = serrated(150, 139, 44);
/** Fine engraved rays behind the mark. */
const RAYS = Array.from(
  { length: 72 },
  (_, i) => `M${point(52, i / 72)} L${point(78, i / 72)}`,
).join(" ");

function Star({ x, y, r }: { x: number; y: number; r: number }) {
  const d = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * 2 * Math.PI - Math.PI / 2;
    const rad = i % 2 ? r * 0.44 : r;
    return `${(x + rad * Math.cos(a)).toFixed(2)} ${(y + rad * Math.sin(a)).toFixed(2)}`;
  }).join(" L");
  return <path d={`M${d} Z`} />;
}

export function CertifiedSeal() {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const foil = `url(#foil${id})`;
  const foilBack = `url(#back${id})`;
  return (
    <svg
      className="scbSeal"
      viewBox="0 0 320 372"
      role="img"
      aria-label="Certified Adopted Shelter Pet seal"
    >
      <defs>
        {/* Alternating light and dark bands read as reflective foil. */}
        <linearGradient id={`foil${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="scbSeal__deep" />
          <stop offset="0.18" className="scbSeal__shine" />
          <stop offset="0.36" className="scbSeal__gold" />
          <stop offset="0.52" className="scbSeal__light" />
          <stop offset="0.68" className="scbSeal__gold" />
          <stop offset="0.84" className="scbSeal__shine" />
          <stop offset="1" className="scbSeal__deep" />
        </linearGradient>
        <linearGradient id={`back${id}`} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" className="scbSeal__deep" />
          <stop offset="0.3" className="scbSeal__shine" />
          <stop offset="0.55" className="scbSeal__gold" />
          <stop offset="0.75" className="scbSeal__light" />
          <stop offset="1" className="scbSeal__deep" />
        </linearGradient>
        <radialGradient id={`disc${id}`} cx="0.38" cy="0.32" r="0.8">
          <stop offset="0" className="scbSeal__shine" />
          <stop offset="0.55" className="scbSeal__light" />
          <stop offset="1" className="scbSeal__gold" />
        </radialGradient>
        <linearGradient id={`glint${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" className="scbSeal__shine" stopOpacity="0" />
          <stop offset="0.5" className="scbSeal__shine" stopOpacity="0.75" />
          <stop offset="1" className="scbSeal__shine" stopOpacity="0" />
        </linearGradient>
        <path
          id={`top${id}`}
          d={`M ${C - 103} ${C} A 103 103 0 0 1 ${C + 103} ${C}`}
        />
        <path
          id={`low${id}`}
          d={`M ${C - 117} ${C} A 117 117 0 0 0 ${C + 117} ${C}`}
        />
        <mask id={`mark${id}`} style={{ maskType: "alpha" }}>
          <image href={MARK_MONO} x="108" y="102" width="104" height="90" />
        </mask>
        <clipPath id={`cut${id}`}>
          <path d={EDGE} />
        </clipPath>
      </defs>

      {/* Ribbon tails, behind the medallion. */}
      <g stroke={foil} strokeWidth="3" strokeLinejoin="round">
        <path
          className="scbSeal__ribbon"
          d="M104 250 L62 352 L94 340 L112 368 L150 270 Z"
        />
        <path
          className="scbSeal__ribbon"
          d="M216 250 L258 352 L226 340 L208 368 L170 270 Z"
        />
      </g>

      <path className="scbSeal__edge" d={EDGE} fill={foil} />
      <circle cx={C} cy={C} r="133" fill={foilBack} />
      <circle className="scbSeal__band" cx={C} cy={C} r="127" />
      <circle className="scbSeal__beads" cx={C} cy={C} r="122" stroke={foil} />
      <circle cx={C} cy={C} r="90" fill={foil} />
      <circle cx={C} cy={C} r="83" fill={`url(#disc${id})`} />
      <path className="scbSeal__rays" d={RAYS} />

      <g className="scbSeal__words" fill={foil}>
        <text fontSize="23">
          <textPath href={`#top${id}`} startOffset="50%" textAnchor="middle">
            CERTIFIED ADOPTED
          </textPath>
        </text>
        <text fontSize="23">
          <textPath href={`#low${id}`} startOffset="50%" textAnchor="middle">
            SHELTER PET
          </textPath>
        </text>
        <Star x={C - 108} y={C} r={9} />
        <Star x={C + 108} y={C} r={9} />
      </g>

      <rect
        className="scbSeal__ink"
        x="108"
        y="102"
        width="104"
        height="90"
        mask={`url(#mark${id})`}
      />
      <g className="scbSeal__ink">
        <Star x={C - 24} y={206} r={7} />
        <Star x={C} y={210} r={10} />
        <Star x={C + 24} y={206} r={7} />
      </g>

      <g clipPath={`url(#cut${id})`}>
        <rect
          className="scbSeal__glint"
          x="-120"
          y="-60"
          width="70"
          height="440"
          fill={`url(#glint${id})`}
        />
      </g>
    </svg>
  );
}
