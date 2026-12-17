/**
 * The punch moment (issue 610, motion set): when a ShelterCARD offer is redeemed, a
 * hole punch drops onto the next house on the card, the house fills (teal, or
 * violet on every fifth as a milestone) and a small ring of sparks goes out.
 * Under prefers-reduced-motion the house fills at once and only the text
 * changes. The count is always in text, so colour never carries it alone.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  filledPunches,
  PUNCHES_PER_CARD,
  punchTrack,
} from "../../lib/sheltercard-card";
import { nextPunch, punchAnnouncement } from "./demo";
import "./sheltercard-motion.css";

/** The house from our mark, closed so it can be filled (same path as the card). */
export const HOUSE =
  "M3 11.2 L6.6 8.2 V4.4 H9.3 V5.9 L12 3.6 L21 11.2 V20.4 Q21 22 19.4 22 H4.6 Q3 22 3 20.4 Z";

const REDUCE = "(prefers-reduced-motion: reduce)";

export function useReducedMotion() {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(REDUCE);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(REDUCE).matches,
    () => true,
  );
}

/** The hole punch: handle, spring post and a house-shaped die. Decorative. */
export function PunchTool({ milestone = false }: { milestone?: boolean }) {
  return (
    <svg
      className={`scmTool__art${milestone ? " is-milestone" : ""}`}
      viewBox="0 0 48 72"
      aria-hidden="true"
      focusable="false"
    >
      <rect
        className="scmTool__handle"
        x="4"
        y="2"
        width="40"
        height="14"
        rx="7"
      />
      <rect className="scmTool__post" x="20" y="16" width="8" height="22" />
      <path className="scmTool__spring" d="M17 22h14M17 27h14M17 32h14" />
      <rect
        className="scmTool__head"
        x="8"
        y="38"
        width="32"
        height="16"
        rx="4"
      />
      <g transform="translate(12 46) scale(1)">
        <path className="scmTool__die" d={HOUSE} />
      </g>
    </svg>
  );
}

/** Ring and sparks that go out from a punch. Restart it with a new `key`. */
export function PunchBurst({ milestone = false }: { milestone?: boolean }) {
  return (
    <span
      className={`scmBurst${milestone ? " is-milestone" : ""}`}
      aria-hidden="true"
    >
      <span className="scmBurst__ring" />
      {Array.from({ length: 8 }, (_, i) => (
        <span
          key={i}
          className="scmBurst__spark"
          style={{ ["--a" as string]: `${i * 45}deg` }}
        />
      ))}
    </span>
  );
}

export function PunchMoment({
  redeemed: start = 4,
  autoplay = false,
  reveal = false,
  className,
}: {
  /** Offers redeemed so far; the strip shows the current card. */
  redeemed?: number;
  /** Loop the punches from empty to full (marketing use). */
  autoplay?: boolean;
  /**
   * A real card: show the newest punch landing once, with no button. The
   * strip starts one punch back and ends on `redeemed`.
   */
  reveal?: boolean;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const [redeemed, setRedeemed] = useState(
    reveal ? Math.max(0, start - 1) : start,
  );
  const [run, setRun] = useState<{
    id: number;
    index: number;
    milestone: boolean;
  } | null>(null);
  const [message, setMessage] = useState("");
  const [paused, setPaused] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const punch = () => {
    const next = nextPunch(redeemed);
    setRedeemed((n) => n + 1);
    // A looping demo stays quiet; a real redemption is announced.
    if (!autoplay) setMessage(punchAnnouncement(redeemed + 1));
    if (!reduced)
      setRun({ id: Date.now(), index: next.index, milestone: next.milestone });
  };

  useEffect(() => {
    if (!reveal || start < 1) return;
    const t = window.setTimeout(punch, reduced ? 0 : 700);
    return () => window.clearTimeout(t);
    // Once per mount: the newest punch lands one time.
  }, []);

  useEffect(() => {
    if (!autoplay || paused || reduced) return;
    const full = filledPunches(redeemed) === PUNCHES_PER_CARD;
    timer.current = window.setTimeout(
      () => {
        if (full) {
          setRedeemed(0);
          setRun(null);
          setMessage("");
        } else punch();
      },
      full ? 2600 : redeemed === 0 ? 900 : 1500,
    );
    return () => window.clearTimeout(timer.current);
  }, [autoplay, paused, reduced, redeemed]);

  const track = punchTrack(redeemed);
  const filled = filledPunches(redeemed);
  const cls = ["scmPunch", className].filter(Boolean).join(" ");
  return (
    <div className={cls} data-testid="punch-moment">
      <div
        className="scmPunch__strip"
        role="img"
        aria-label={`${filled} of ${PUNCHES_PER_CARD} punches. Every fifth punch is a milestone.`}
      >
        {track.map((state, i) => {
          const fresh = run && run.index === i ? run : null;
          return (
            <span key={i} className={`scmPunch__slot${fresh ? " is-new" : ""}`}>
              <svg
                className={`scmHouse scmHouse--${state}`}
                viewBox="0 0 24 24"
                aria-hidden="true"
                focusable="false"
              >
                <path d={HOUSE} />
              </svg>
              {fresh && (
                <span key={fresh.id} className="scmFx">
                  <span className="scmTool">
                    <PunchTool milestone={fresh.milestone} />
                  </span>
                  <PunchBurst milestone={fresh.milestone} />
                </span>
              )}
            </span>
          );
        })}
      </div>
      <div className="scmPunch__row">
        <p className="scmPunch__count">
          <strong>{filled}</strong> of {PUNCHES_PER_CARD} punches
        </p>
        {reveal ? null : autoplay ? (
          !reduced && (
            <button
              type="button"
              className="scmButton scmButton--quiet"
              aria-pressed={paused}
              onClick={() => setPaused((p) => !p)}
            >
              {paused ? "Play" : "Pause"}
            </button>
          )
        ) : (
          <button type="button" className="scmButton" onClick={punch}>
            Redeem a sample offer
          </button>
        )}
      </div>
      <p className="scmPunch__msg" aria-live="polite">
        {message}
      </p>
    </div>
  );
}
