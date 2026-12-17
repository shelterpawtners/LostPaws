/**
 * Card and booklet, 7 s loop. The ShelterCARD is the hard plastic cover of
 * a paper offer booklet bound along the top. The card lifts and flips up,
 * showing its back above this edition's offers; one offer is redeemed, the
 * card closes and the punch lands on the fifth house, a violet milestone.
 */
import { inOut, keys, ramp, settle, springy } from "../anim";
import {
  Backdrop,
  Burst,
  CARD_H,
  CARD_W,
  CardBack,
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

export const CARD_BOOKLET_FRAMES = 210;
const S = 1.2;
const W = CARD_W * S;
const H = CARD_H * S;
const X = (SIZE - W) / 2;
const TAP = 92;
const PRESS = 150;
export const EDITION = "New offers this week";

const OFFERS = [
  ["Sample Groomer", "15% off a first full groom", "One per pet"],
  ["Sample Pet Supply", "$5 off a $25 purchase", "Up to 2 per Guardian"],
] as const;

/** The paper booklet page, in card units (548 x 345). */
function BookletPage({
  redeemed,
  frame,
}: {
  redeemed: boolean;
  frame: number;
}) {
  const bx = 16;
  const by = 9;
  const bw = CARD_W - 32;
  const bh = CARD_H - 9;
  const press = keys(
    frame,
    [TAP - 6, TAP - 2, TAP + 4, TAP + 10],
    [0, 1, 1, 0],
  );
  const chip = 1 + 0.06 * Math.sin(ramp(frame, 56, 76) * Math.PI);
  return (
    <g>
      {/* page stack edges */}
      {[3, 2, 1].map((k) => (
        <rect
          key={k}
          x={bx + 2}
          y={by + k * 3}
          width={bw - 4}
          height={bh}
          rx={6}
          fill={k % 2 ? T.border : T.surface}
        />
      ))}
      <rect x={bx} y={by} width={bw} height={bh} rx={6} fill={T.surface} />
      {Array.from({ length: 11 }, (_, i) => (
        <line
          key={i}
          x1={bx}
          x2={bx + bw}
          y1={by + 30 + i * 30}
          y2={by + 30 + i * 30}
          stroke={T.border}
          strokeOpacity={0.35}
        />
      ))}
      <rect
        x={bx + 110}
        y={by + 7}
        width={36}
        height={5}
        rx={2.5}
        fill={T.cardPunchEmpty}
      />
      <rect
        x={bx + bw - 146}
        y={by + 7}
        width={36}
        height={5}
        rx={2.5}
        fill={T.cardPunchEmpty}
      />
      <text
        x={bx + 20}
        y={by + 44}
        fill={T.ink}
        fontFamily={DISPLAY}
        fontWeight={700}
        fontSize={18}
      >
        Shelter
      </text>
      <rect
        x={bx + 85}
        y={by + 29}
        width={46}
        height={20}
        rx={4}
        fill={T.cardTag}
      />
      <text
        x={bx + 108}
        y={by + 44}
        textAnchor="middle"
        fill={T.onAction}
        fontFamily={DISPLAY}
        fontWeight={800}
        fontSize={15}
      >
        CARD
      </text>
      <text
        x={bx + 137}
        y={by + 44}
        fill={T.ink}
        fontFamily={DISPLAY}
        fontWeight={700}
        fontSize={18}
      >
        offers
      </text>
      <g transform={`translate(${bx + bw - 92} ${by + 38}) scale(${chip})`}>
        <rect
          x={-74}
          y={-14}
          width={148}
          height={28}
          rx={14}
          fill={T.successBg}
        />
        <text
          x={0}
          y={5}
          textAnchor="middle"
          fill={T.success}
          fontFamily={BODY}
          fontWeight={700}
          fontSize={12.5}
        >
          {EDITION}
        </text>
      </g>
      {OFFERS.map(([biz, reward, detail], i) => {
        const y = by + 66 + i * 104;
        const done = i === 0 && redeemed;
        return (
          <g key={biz}>
            <rect
              x={bx + 16}
              y={y}
              width={bw - 32}
              height={92}
              rx={10}
              fill={done ? T.successBg : T.surface}
              stroke={done ? T.success : T.cardPunchEmpty}
              strokeDasharray={done ? undefined : "5 4"}
            />
            <text
              x={bx + 34}
              y={y + 28}
              fill={T.inkMuted}
              fontFamily={BODY}
              fontWeight={700}
              fontSize={12}
            >
              {biz}
            </text>
            <text
              x={bx + 34}
              y={y + 54}
              fill={T.ink}
              fontFamily={DISPLAY}
              fontWeight={600}
              fontSize={19}
            >
              {reward}
            </text>
            <text
              x={bx + 34}
              y={y + 76}
              fill={T.inkMuted}
              fontFamily={BODY}
              fontWeight={500}
              fontSize={12}
            >
              {detail}
            </text>
            <g transform={`translate(${bx + bw - 86} ${y + 46})`}>
              {i === 0 && (
                <circle r={34 * press} fill={T.action} opacity={0.18 * press} />
              )}
              <rect
                x={-52}
                y={-19}
                width={104}
                height={38}
                rx={19}
                fill={done ? T.surface : T.action}
                stroke={done ? T.success : "none"}
              />
              <text
                x={0}
                y={6}
                textAnchor="middle"
                fill={done ? T.success : T.onAction}
                fontFamily={BODY}
                fontWeight={700}
                fontSize={14}
              >
                {done ? "Redeemed" : "Redeem"}
              </text>
            </g>
          </g>
        );
      })}
      <text
        x={bx + 20}
        y={by + bh - 14}
        fill={T.inkMuted}
        fontFamily={BODY}
        fontWeight={500}
        fontSize={11}
      >
        Page 1 of 2
      </text>
      <text
        x={bx + bw - 20}
        y={by + bh - 14}
        textAnchor="end"
        fill={T.inkMuted}
        fontFamily={BODY}
        fontWeight={500}
        fontSize={11}
      >
        Sample offers. Terms vary by business.
      </text>
    </g>
  );
}

function Caption({ text, t, y }: { text: string; t: number; y: number }) {
  return (
    <text
      x={SIZE / 2}
      y={y + 14 * (1 - t)}
      textAnchor="middle"
      fill={T.inkInverse}
      fontFamily={DISPLAY}
      fontWeight={700}
      fontSize={46}
      opacity={t}
    >
      {text}
    </text>
  );
}

export function CardBooklet({ frame, markHref }: SceneProps) {
  const openT = ramp(frame, 14, 50, inOut) * (1 - ramp(frame, 104, 136, inOut));
  const angle = 176 * openT;
  const cos = Math.cos((angle * Math.PI) / 180);
  const sin = Math.sin((angle * Math.PI) / 180);
  // Hinge (top edge): centred card when closed, lower when open.
  const hinge = keys(openT, [0, 1], [(SIZE - H) / 2 + 40, 586]);
  const redeemed = frame >= TAP + 4;
  const punched = frame >= PRESS;
  const fadeBack = ramp(frame, 186, 204);
  const bob = Math.sin((frame / CARD_BOOKLET_FRAMES) * Math.PI * 2) * 4;

  // Punch tool over the fifth house of the closed card.
  const slotX = X + (punchX(4) + PUNCH_SIZE / 2) * S;
  const slotY = hinge + (PUNCH_Y + PUNCH_SIZE / 2) * S;
  const k = (PUNCH_SIZE * S) / 24;
  const dieY = (46 + 12.8) * k;
  const toolY = keys(
    frame,
    [130, 144, PRESS, PRESS + 6, PRESS + 24],
    [-300, slotY - dieY - 50, slotY - dieY, slotY - dieY, -300],
  );
  const toolOn = frame >= 130 && frame <= PRESS + 24;

  // Cover: scaleY follows the turn about the top edge; it widens a touch as
  // it comes toward the viewer. Past 90 degrees the back of the card shows.
  const sx = 1 + 0.07 * sin;
  const cover =
    cos >= 0 ? (
      <CardFront
        markHref={markHref}
        filled={punched && fadeBack < 1 ? 5 : 4}
        pop={
          punched && fadeBack < 1
            ? { index: 4, t: Math.min((frame - PRESS) / 14, 1) }
            : undefined
        }
      />
    ) : (
      <g transform={`translate(0 ${CARD_H}) scale(1 -1)`}>
        <CardBack />
      </g>
    );

  const c1 = ramp(frame, 0, 10, settle) * (1 - ramp(frame, 30, 40));
  const c2 = ramp(frame, 52, 64, springy) * (1 - ramp(frame, 100, 110));
  const c3 =
    ramp(frame, PRESS + 6, PRESS + 18, springy) * (1 - ramp(frame, 186, 200));

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={SIZE}
      height={SIZE}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
    >
      <ShadowDefs />
      <Backdrop size={SIZE} drift={frame / CARD_BOOKLET_FRAMES} />
      <Caption text="Your ShelterCARD is the cover" t={c1} y={140} />
      <Caption text="Lift it for this edition's offers" t={c2} y={104} />
      <Caption text="Redeem one, get a punch" t={c3} y={140} />
      <g transform={`translate(0 ${bob})`}>
        <ellipse
          cx={SIZE / 2}
          cy={hinge + H + 40}
          rx={W * 0.52}
          ry={20}
          fill={T.surfaceInverse}
          opacity={0.6}
        />
        <g
          transform={`translate(${X} ${hinge}) scale(${S})`}
          filter="url(#lift)"
        >
          <BookletPage redeemed={redeemed} frame={frame} />
        </g>
        {/* the card: thickness first, then its face */}
        <g
          transform={`translate(${SIZE / 2} ${hinge}) scale(${sx} ${cos}) translate(${-W / 2} 0)`}
        >
          <g transform={`scale(${S})`} filter="url(#lift)">
            <rect
              x={0}
              y={cos >= 0 ? 4 : -4}
              width={CARD_W}
              height={CARD_H}
              rx={22}
              fill={T.surfaceInverseRaised}
            />
            {cover}
            <rect width={CARD_W} height={CARD_H} rx={22} fill="url(#gloss)" />
          </g>
        </g>
      </g>
      <defs>
        <linearGradient id="gloss" x1={0} y1={0} x2={0.4} y2={1}>
          <stop offset={0} stopColor={T.inkInverse} stopOpacity={0.16} />
          <stop offset={0.35} stopColor={T.inkInverse} stopOpacity={0} />
          <stop offset={1} stopColor={T.inkInverse} stopOpacity={0.05} />
        </linearGradient>
      </defs>
      {punched && fadeBack > 0 && (
        <g
          transform={`translate(${X} ${hinge + bob}) scale(${S})`}
          opacity={fadeBack}
        >
          <rect
            x={punchX(4) - 2}
            y={PUNCH_Y - 2}
            width={PUNCH_SIZE + 4}
            height={PUNCH_SIZE + 4}
            fill={T.cardFace}
          />
          <House x={punchX(4)} y={PUNCH_Y} size={PUNCH_SIZE} state="empty" />
        </g>
      )}
      <g transform={`translate(${slotX} ${slotY + bob})`}>
        <Burst t={(frame - PRESS) / 22} milestone r={56} />
      </g>
      {toolOn && (
        <g
          transform={`translate(${slotX - 24 * k} ${toolY + bob}) scale(${k})`}
          filter="url(#lift)"
        >
          <PunchTool milestone />
        </g>
      )}
      <text
        x={SIZE / 2}
        y={hinge + H + 120}
        textAnchor="middle"
        fill={T.cardPunchMilestone}
        fontFamily={BODY}
        fontWeight={700}
        fontSize={32}
        opacity={c3}
      >
        Punch 5 of 10, milestone reached
      </text>
    </svg>
  );
}
