/**
 * Punch on redeem, 5 s loop. The punch tool comes down over the fifth
 * house, presses, the house fills violet (a milestone) with a burst, and
 * the tool lifts away. The new punch fades back out so the loop joins.
 */
import { keys, ramp, springy } from "../anim";
import {
  Backdrop,
  Burst,
  CARD_H,
  CARD_W,
  CardFront,
  House,
  PUNCH_SIZE,
  PUNCH_Y,
  PunchTool,
  ShadowDefs,
  punchX,
} from "../parts";
import { BODY, DISPLAY, SIZE, T } from "../tokens";
import type { SceneProps } from "./types";

export const PUNCH_REDEEM_FRAMES = 150;
const SCALE = 1.7;
const INDEX = 4; // the fifth punch, a milestone
const PRESS = 50;

export function PunchRedeem({ frame, markHref }: SceneProps) {
  const w = CARD_W * SCALE;
  const h = CARD_H * SCALE;
  const cx = (SIZE - w) / 2;
  const cy = (SIZE - h) / 2 + 30;
  const dip =
    frame >= PRESS && frame < PRESS + 8
      ? 5 * Math.sin(((frame - PRESS) / 8) * Math.PI)
      : 0;

  const slotX = cx + (punchX(INDEX) + PUNCH_SIZE / 2) * SCALE;
  const slotY = cy + dip + (PUNCH_Y + PUNCH_SIZE / 2) * SCALE;

  // Tool: k scales the 24-unit die to the punch on the card.
  const k = (PUNCH_SIZE * SCALE) / 24;
  const dieCentreY = (46 + 12.8) * k;
  const toolX = slotX - 24 * k;
  const hover = slotY - dieCentreY - 60;
  const press = slotY - dieCentreY;
  const toolY = keys(
    frame,
    [14, 40, PRESS - 4, PRESS, PRESS + 6, PRESS + 26],
    [-420, hover, hover - 8, press, press, -420],
  );
  const toolOn = frame >= 14 && frame <= PRESS + 26;

  const landed = frame >= PRESS;
  const popT = (frame - PRESS) / 14;
  const fadeBack = ramp(frame, 128, 146);
  const burstT = (frame - PRESS) / 22;

  const label =
    ramp(frame, PRESS + 6, PRESS + 18, springy) * (1 - ramp(frame, 122, 136));
  const kicker = ramp(frame, 0, 12) * (1 - ramp(frame, 122, 136));

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={SIZE}
      height={SIZE}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
    >
      <ShadowDefs />
      <Backdrop size={SIZE} drift={frame / PUNCH_REDEEM_FRAMES} />
      <text
        x={SIZE / 2}
        y={150}
        textAnchor="middle"
        fill={T.inkInverseMuted}
        fontFamily={BODY}
        fontWeight={700}
        fontSize={30}
        letterSpacing={4}
        opacity={kicker}
      >
        OFFER REDEEMED
      </text>
      <g
        transform={`translate(${cx} ${cy + dip}) scale(${SCALE})`}
        filter="url(#lift)"
      >
        <CardFront
          markHref={markHref}
          filled={4}
          pop={
            landed && fadeBack < 1
              ? { index: INDEX, t: Math.min(popT, 1) }
              : undefined
          }
        />
        {landed && fadeBack > 0 && (
          <g opacity={fadeBack}>
            <rect
              x={punchX(INDEX) - 2}
              y={PUNCH_Y - 2}
              width={PUNCH_SIZE + 4}
              height={PUNCH_SIZE + 4}
              fill={T.cardFace}
            />
            <House
              x={punchX(INDEX)}
              y={PUNCH_Y}
              size={PUNCH_SIZE}
              state="empty"
            />
          </g>
        )}
      </g>
      <g transform={`translate(${slotX} ${slotY})`}>
        <Burst t={burstT} milestone r={70} />
      </g>
      {toolOn && (
        <g
          transform={`translate(${toolX} ${toolY}) scale(${k})`}
          filter="url(#lift)"
        >
          <PunchTool milestone />
        </g>
      )}
      <g opacity={label} transform={`translate(0 ${16 * (1 - label)})`}>
        <text
          x={SIZE / 2}
          y={cy + h + 120}
          textAnchor="middle"
          fill={T.inkInverse}
          fontFamily={DISPLAY}
          fontWeight={700}
          fontSize={52}
        >
          Punch 5 of 10
        </text>
        <text
          x={SIZE / 2}
          y={cy + h + 172}
          textAnchor="middle"
          fill={T.cardPunchMilestone}
          fontFamily={BODY}
          fontWeight={700}
          fontSize={32}
        >
          Milestone reached
        </text>
      </g>
    </svg>
  );
}
