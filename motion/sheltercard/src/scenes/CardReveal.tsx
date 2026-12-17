/**
 * Card reveal, 4 s loop. The card turns in, light runs across it, four
 * punches land one by one, then it turns away so the loop joins cleanly.
 */
import { ramp, settle, springy, turnY, keys } from "../anim";
import { Backdrop, CARD_H, CARD_W, CardFront, ShadowDefs } from "../parts";
import { BODY, SIZE, T } from "../tokens";
import type { SceneProps } from "./types";

export const CARD_REVEAL_FRAMES = 120;
const SCALE = 1.55;

export function CardReveal({ frame, markHref }: SceneProps) {
  const inT = ramp(frame, 0, 36, settle);
  const outT = ramp(frame, 100, 120);
  const sway =
    Math.sin(((frame - 36) / 64) * Math.PI) *
    (frame > 36 && frame < 100 ? 5 : 0);
  const angle = -72 * (1 - inT) + 72 * outT + sway;
  const lift = 70 * (1 - inT) - 40 * outT;
  const alpha = Math.min(inT * 1.4, 1) * (1 - outT);

  const filled = [50, 58, 66, 74].filter((f) => frame >= f).length;
  const popAt = [50, 58, 66, 74].find((f) => frame >= f && frame < f + 12);
  const pop =
    popAt === undefined
      ? undefined
      : { index: [50, 58, 66, 74].indexOf(popAt), t: (frame - popAt) / 12 };

  const sheenX = keys(frame, [38, 74], [-260, CARD_W + 260]);
  const w = CARD_W * SCALE;
  const h = CARD_H * SCALE;
  const x = (SIZE - w) / 2;
  const y = (SIZE - h) / 2 - 40 + lift;
  const cap = ramp(frame, 74, 90) * (1 - outT);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={SIZE}
      height={SIZE}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
    >
      <ShadowDefs />
      <defs>
        <clipPath id="cardClip">
          <rect width={CARD_W} height={CARD_H} rx={22} />
        </clipPath>
        <linearGradient id="sheen" x1={0} y1={0} x2={1} y2={0}>
          <stop offset={0} stopColor={T.inkInverse} stopOpacity={0} />
          <stop offset={0.5} stopColor={T.inkInverse} stopOpacity={0.22} />
          <stop offset={1} stopColor={T.inkInverse} stopOpacity={0} />
        </linearGradient>
      </defs>
      <Backdrop size={SIZE} drift={frame / CARD_REVEAL_FRAMES} />
      <ellipse
        cx={SIZE / 2}
        cy={y + h + 70}
        rx={(w / 2) * Math.abs(Math.cos((angle * Math.PI) / 180)) * 0.9}
        ry={22}
        fill={T.surfaceInverse}
        opacity={0.55 * alpha}
      />
      <g opacity={alpha} transform={turnY(angle, SIZE / 2, -0.12)}>
        <g
          transform={`translate(${x} ${y}) scale(${SCALE})`}
          filter="url(#lift)"
        >
          <CardFront markHref={markHref} filled={filled} pop={pop} />
          <g clipPath="url(#cardClip)">
            <rect
              x={sheenX}
              y={-60}
              width={180}
              height={CARD_H + 120}
              fill="url(#sheen)"
              transform={`rotate(18 ${sheenX + 90} ${CARD_H / 2})`}
            />
          </g>
        </g>
      </g>
      <text
        x={SIZE / 2}
        y={y + h + 150}
        textAnchor="middle"
        fill={T.inkInverseMuted}
        fontFamily={BODY}
        fontWeight={600}
        fontSize={34}
        opacity={cap}
        transform={`translate(0 ${12 * (1 - ramp(frame, 74, 90, springy))})`}
      >
        A punch for every offer you redeem
      </text>
    </svg>
  );
}
