import type { ComponentType } from "react";
import { CARD_BOOKLET_FRAMES, CardBooklet } from "./CardBooklet";
import { CARD_REVEAL_FRAMES, CardReveal } from "./CardReveal";
import { PUNCH_REDEEM_FRAMES, PunchRedeem } from "./PunchRedeem";
import type { SceneProps } from "./types";
import { WHY_FRAMES, WhyItMatters } from "./WhyItMatters";

export type SceneDef = {
  id: string;
  title: string;
  frames: number;
  Scene: ComponentType<SceneProps>;
  /** Frame used for the still poster. */
  poster: number;
};

export const SCENES: SceneDef[] = [
  {
    id: "sheltercard-reveal",
    title: "Card reveal",
    frames: CARD_REVEAL_FRAMES,
    Scene: CardReveal,
    poster: 86,
  },
  {
    id: "sheltercard-booklet",
    title: "Card and booklet",
    frames: CARD_BOOKLET_FRAMES,
    Scene: CardBooklet,
    poster: 80,
  },
  {
    id: "sheltercard-punch",
    title: "Punch on redeem",
    frames: PUNCH_REDEEM_FRAMES,
    Scene: PunchRedeem,
    poster: 72,
  },
  {
    id: "sheltercard-why",
    title: "Why it matters",
    frames: WHY_FRAMES,
    Scene: WhyItMatters,
    poster: 110,
  },
];
