/** The founding Guardian mark: 2027 in a paw print embossed into the card. */
import { useId } from "react";

export function FoundingPunch() {
  const id = useId();
  return (
    <svg
      className="scFront__founding"
      viewBox="0 0 100 100"
      role="img"
      aria-label="Founding Guardian 2027"
    >
      <filter id={id} x="-20%" y="-20%" width="140%" height="140%">
        <feOffset in="SourceAlpha" dx="1.6" dy="1.8" result="down" />
        <feFlood
          style={{ floodColor: "var(--color-card-shade)" }}
          floodOpacity="0.65"
        />
        <feComposite in2="down" operator="in" result="shade" />
        <feOffset in="SourceAlpha" dx="-1.4" dy="-1.6" result="up" />
        <feFlood
          style={{ floodColor: "var(--color-card-light)" }}
          floodOpacity="0.4"
        />
        <feComposite in2="up" operator="in" result="light" />
        <feMerge>
          <feMergeNode in="shade" />
          <feMergeNode in="light" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
      <g filter={`url(#${id})`}>
        <ellipse
          cx="17"
          cy="40"
          rx="10"
          ry="13"
          transform="rotate(-22 17 40)"
        />
        <ellipse
          cx="37"
          cy="18"
          rx="10.5"
          ry="14"
          transform="rotate(-6 37 18)"
        />
        <ellipse
          cx="63"
          cy="18"
          rx="10.5"
          ry="14"
          transform="rotate(6 63 18)"
        />
        <ellipse cx="83" cy="40" rx="10" ry="13" transform="rotate(22 83 40)" />
        <path d="M50 35C68 35 74 49 85 63C95 77 88 95 72 95C63 95 58 90 50 90C42 90 37 95 28 95C12 95 5 77 15 63C26 49 32 35 50 35Z" />
      </g>
      <text x="50" y="76" textAnchor="middle" fontSize="23">
        2027
      </text>
    </svg>
  );
}
