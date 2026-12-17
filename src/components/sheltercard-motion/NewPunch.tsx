/**
 * The punch moment on a real ShelterCARD (issue 610 motion set, placement 2):
 * the first time a Guardian opens the card after an offer was redeemed, the
 * punch tool presses the newest house on the front. It remembers the count it
 * last showed on this device, so it plays once per new punch. Under
 * prefers-reduced-motion nothing moves and only the text note shows.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { filledPunches } from "../../lib/sheltercard-card";
import { punchAnnouncement } from "./demo";
import { PunchBurst, PunchTool, useReducedMotion } from "./PunchMoment";
import "./sheltercard-motion.css";

const KEY = "sheltercard:last-punch:";

/** True once per new punch for this pet on this device. */
export function useNewPunch(petId: string, redeemed: number | undefined) {
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (redeemed === undefined || !petId) return;
    let last = 0;
    try {
      last = Number(window.localStorage.getItem(KEY + petId)) || 0;
      window.localStorage.setItem(KEY + petId, String(redeemed));
    } catch {
      return;
    }
    if (redeemed > last && redeemed > 0) setFresh(true);
  }, [petId, redeemed]);
  return fresh;
}

type Fx = { x: number; y: number; size: number };

export function NewPunch({
  redeemed,
  play,
  children,
}: {
  redeemed: number;
  /** Show the punch landing (from useNewPunch). */
  play: boolean;
  children: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  const wrap = useRef<HTMLDivElement>(null);
  const [fx, setFx] = useState<Fx | null>(null);
  const index = filledPunches(redeemed) - 1;
  const milestone = (index + 1) % 5 === 0;

  useLayoutEffect(() => {
    if (!play || reduced || index < 0) return;
    const t = window.setTimeout(() => {
      const root = wrap.current;
      const house = root?.querySelectorAll(".scFace--front .scPunch")[index];
      if (!root || !house) return;
      const a = root.getBoundingClientRect();
      const b = house.getBoundingClientRect();
      setFx({
        x: b.left - a.left + b.width / 2,
        y: b.top - a.top + b.height / 2,
        size: b.width,
      });
    }, 500);
    return () => window.clearTimeout(t);
  }, [play, reduced, index]);

  return (
    <div className="scmNewPunch" ref={wrap}>
      {children}
      {fx && (
        <span
          className="scmFx scmFx--placed"
          style={{ left: fx.x, top: fx.y, ["--s" as string]: `${fx.size}px` }}
        >
          <span className="scmTool">
            <PunchTool milestone={milestone} />
          </span>
          <PunchBurst milestone={milestone} />
        </span>
      )}
      {play && (
        <p className="scmNewPunch__note" role="status">
          {punchAnnouncement(redeemed).replace(
            "Offer redeemed. Punch ",
            "Newest punch: ",
          )}
        </p>
      )}
    </div>
  );
}
