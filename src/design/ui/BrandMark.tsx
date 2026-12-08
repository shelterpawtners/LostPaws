import { useId } from "react";
import { SP_GEOMETRY as G, SP_STOPS, SP_WORDMARK } from "./brand-geometry";

const asset = (file: string) => `${import.meta.env.BASE_URL}brand/sp/${file}`;
const safeId = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, "");

/**
 * ShelterPawtners mark.
 * - `a`: full-colour signature mark for a dark or light surface.
 * - `d`: one-colour mark that inherits CSS `color` (UI, "powered by").
 * - `d-small`: simplified mark for 24–48 px.
 * Decorative by default; pass `label` when the mark is the only content.
 */
export function BrandMark({
  variant = "a",
  tone = "dark",
  size = 40,
  label,
  className,
}: {
  variant?: "a" | "d" | "d-small";
  tone?: "dark" | "light";
  size?: number;
  label?: string;
  className?: string;
}) {
  const height = Math.round((size * 850) / 1000);
  const cls = ["sp-mark", className].filter(Boolean).join(" ");
  if (variant === "d") {
    return (
      <svg
        className={cls}
        viewBox="0 0 1000 850"
        width={size}
        height={height}
        role={label ? "img" : undefined}
        aria-label={label}
        aria-hidden={label ? undefined : true}
        focusable="false"
      >
        <g fill="currentColor">
          <g
            fill="none"
            stroke="currentColor"
            strokeWidth={28}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {[G.house.roof, G.house.chimney, G.house.wallL, G.house.wallR].map(
              (d) => (
                <path key={d} d={d} />
              ),
            )}
          </g>
          <path fillRule="evenodd" d={`${G.toes[0]} ${G.toes[3]}`} />
          <path
            fillRule="evenodd"
            d={`${G.toes[1]} ${G.toes[2]} ${G.eyes.L} ${G.eyes.R}`}
          />
          <path d={G.highlights.L} />
          <path d={G.highlights.R} />
          <path
            fillRule="evenodd"
            d={`${G.pad} ${G.heart} ${G.whiskers.join(" ")}`}
          />
          <path d={G.tongue} />
        </g>
      </svg>
    );
  }
  const file =
    variant === "d-small" ? "sp-D-mark-small.svg" : `sp-A-mark-on-${tone}.svg`;
  return (
    <img
      className={cls}
      src={asset(file)}
      width={size}
      height={height}
      alt={label ?? ""}
    />
  );
}

/** Inline full-colour mark with the part classes the hover effect animates. */
function HoverMark({ tone }: { tone: "dark" | "light" }) {
  const id = safeId(useId());
  const stops = SP_STOPS[tone];
  const h = G.houseGradVec;
  const w = G.pawGradVec;
  return (
    <svg
      className="sp-logo__mark"
      viewBox="0 0 1000 850"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient
          id={`${id}h`}
          gradientUnits="userSpaceOnUse"
          x1={h.x1}
          y1={h.y1}
          x2={h.x2}
          y2={h.y2}
        >
          {stops.house.map(([o, c]) => (
            <stop key={o} offset={o} stopColor={c} />
          ))}
        </linearGradient>
        <linearGradient
          id={`${id}w`}
          gradientUnits="userSpaceOnUse"
          x1={w.x1}
          y1={w.y1}
          x2={w.x2}
          y2={w.y2}
        >
          {stops.paw.map(([o, c]) => (
            <stop key={o} offset={o} stopColor={c} />
          ))}
        </linearGradient>
      </defs>
      <g
        className="sp-house"
        fill="none"
        stroke={`url(#${id}h)`}
        strokeWidth={G.stroke}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <g className="sp-roof">
          <path d={G.house.roof} />
          <path d={G.house.chimney} />
        </g>
        <path d={G.house.wallL} />
        <path d={G.house.wallR} />
      </g>
      <g className="sp-paw" fill={`url(#${id}w)`}>
        {G.toes.map((d) => (
          <path key={d} d={d} />
        ))}
        <path fillRule="evenodd" d={`${G.pad} ${G.heart}`} />
        <path className="sp-tongue" d={G.tongue} />
      </g>
      <g className="sp-whiskers" fill={stops.whisker}>
        {G.whiskers.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <g className="sp-eyes">
        {(["L", "R"] as const).map((side) => (
          <g key={side} className="sp-eye">
            <path d={G.eyes[side]} fill={G.palette.ink} />
            <path d={G.highlights[side]} fill={G.palette.catchlight} />
          </g>
        ))}
      </g>
    </svg>
  );
}

/**
 * Header lockup: inline mark (studio sp-logo-hover: roof lifts on hover and
 * keyboard focus of the parent link) plus the outlined wordmark, which takes
 * `currentColor`. With `responsive`, phones under 640 px show the mark only.
 * The tagline is never part of the header logo.
 */
export function BrandLockup({
  tone = "dark",
  size = 44,
  responsive = true,
  className,
}: {
  tone?: "dark" | "light";
  size?: number;
  responsive?: boolean;
  className?: string;
}) {
  const cls = ["sp-logo", responsive && "sp-logo--responsive", className]
    .filter(Boolean)
    .join(" ");
  return (
    <span
      className={cls}
      role="img"
      aria-label="ShelterPawtners"
      style={{ ["--sp-logo-size" as string]: `${size}px` }}
    >
      <HoverMark tone={tone} />
      <svg
        className="sp-logo__word"
        viewBox={SP_WORDMARK.viewBox}
        aria-hidden="true"
        focusable="false"
      >
        <path d={SP_WORDMARK.d} />
      </svg>
    </span>
  );
}

/** Small one-colour "Powered by ShelterPawtners" credit for business-led pages. */
export function PoweredBy({ className }: { className?: string }) {
  return (
    <span className={["sp-powered", className].filter(Boolean).join(" ")}>
      <BrandMark variant="d" size={18} />
      Powered by ShelterPawtners
    </span>
  );
}
