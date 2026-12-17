/**
 * Why it matters, 7 s loop. Short lines for social and the How it works
 * page: adopt, get the card, redeem offers from participating businesses,
 * each redemption a punch. No savings figures or guarantees (D-047).
 */
import { ramp, settle, springy, turnY } from "../anim";
import {
  Backdrop,
  Burst,
  CARD_H,
  CARD_W,
  CardFront,
  PUNCH_SIZE,
  PUNCH_Y,
  ShadowDefs,
  punchX,
} from "../parts";
import { BODY, DISPLAY, SIZE, T } from "../tokens";
import type { SceneProps } from "./types";

export const WHY_FRAMES = 210;
const S = 1.1;
const PUNCH_AT = [146, 156, 166];

function Line({
  text,
  t,
  y,
  size,
  color,
  weight = 700,
  font = DISPLAY,
}: {
  text: string;
  t: number;
  y: number;
  size: number;
  color: string;
  weight?: number;
  font?: string;
}) {
  return (
    <text
      x={SIZE / 2}
      y={y + 16 * (1 - t)}
      textAnchor="middle"
      fill={color}
      fontFamily={font}
      fontWeight={weight}
      fontSize={size}
      opacity={t}
    >
      {text}
    </text>
  );
}

export function WhyItMatters({ frame, markHref }: SceneProps) {
  const a = ramp(frame, 4, 18, springy) * (1 - ramp(frame, 40, 50));
  const cardIn = ramp(frame, 46, 78, settle);
  const out = ramp(frame, 190, 206);
  const b = ramp(frame, 74, 88, springy) * (1 - ramp(frame, 132, 142));
  const c = ramp(frame, 140, 152, springy) * (1 - out);

  const w = CARD_W * S;
  const h = CARD_H * S;
  const x = (SIZE - w) / 2 + 380 * (1 - cardIn);
  const y = 210;
  const angle = 60 * (1 - cardIn) + Math.sin(frame / 18) * 3 * cardIn;
  const filled = 2 + PUNCH_AT.filter((f) => frame >= f).length;
  const popAt = PUNCH_AT.find((f) => frame >= f && frame < f + 12);
  const pop =
    popAt === undefined
      ? undefined
      : { index: 2 + PUNCH_AT.indexOf(popAt), t: (frame - popAt) / 12 };

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={SIZE}
      height={SIZE}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
    >
      <ShadowDefs />
      <Backdrop size={SIZE} drift={frame / WHY_FRAMES} />
      <Line
        text="Adopted a shelter pet?"
        t={a}
        y={560}
        size={78}
        color={T.inkInverse}
      />
      <g opacity={cardIn * (1 - out)} transform={turnY(angle, SIZE / 2, -0.12)}>
        <g transform={`translate(${x} ${y}) scale(${S})`} filter="url(#lift)">
          <CardFront markHref={markHref} filled={filled} pop={pop} />
        </g>
        {PUNCH_AT.map((f, i) => (
          <g
            key={f}
            transform={`translate(${x + (punchX(2 + i) + PUNCH_SIZE / 2) * S} ${y + (PUNCH_Y + PUNCH_SIZE / 2) * S})`}
          >
            <Burst t={(frame - f) / 18} milestone={i === 2} r={34} />
          </g>
        ))}
      </g>
      <Line
        text="Your ShelterCARD unlocks exclusive offers"
        t={b}
        y={y + h + 130}
        size={44}
        color={T.inkInverse}
      />
      <Line
        text="from participating local businesses."
        t={b}
        y={y + h + 186}
        size={34}
        color={T.inkInverseMuted}
        weight={600}
        font={BODY}
      />
      <Line
        text="Every redeemed offer earns a punch."
        t={c}
        y={y + h + 130}
        size={44}
        color={T.inkInverse}
      />
      <Line
        text="Offers and terms vary by business."
        t={c}
        y={y + h + 186}
        size={30}
        color={T.inkInverseMuted}
        weight={600}
        font={BODY}
      />
    </svg>
  );
}
