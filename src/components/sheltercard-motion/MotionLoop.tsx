/**
 * A ShelterCARD video loop on a page (issue 610, motion set). The loops live in
 * public/brand/sheltercard/motion as WebM and MP4 with a WebP poster. The video
 * only downloads and plays while it is on screen, so pages stay fast, and it has
 * a Pause button because it moves for more than five seconds. Under
 * prefers-reduced-motion it is the still poster and never plays. The GIFs in
 * the same folder are for email only and never load on a page.
 */
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "./PunchMoment";
import "./sheltercard-motion.css";

export type LoopName = "reveal" | "booklet" | "punch" | "why";

/** What each loop shows, for its text alternative. */
export const LOOP_LABELS: Record<LoopName, string> = {
  reveal:
    "A ShelterCARD turns into view, light crosses it and four house punches fill.",
  booklet:
    "The ShelterCARD lifts up like a cover over a paper booklet of sample offers. One offer is redeemed, the card closes and takes a punch.",
  punch:
    "A hole punch presses the fifth house on a ShelterCARD, which turns violet as a milestone.",
  why: "Adopted a shelter pet? Your ShelterCARD unlocks exclusive offers from participating local businesses, and every redeemed offer earns a punch. Offers and terms vary by business.",
};

export function loopSrc(name: LoopName, kind: "webm" | "mp4" | "poster") {
  const base = `${import.meta.env.BASE_URL}brand/sheltercard/motion/sheltercard-${name}`;
  return kind === "poster" ? `${base}-poster.webp` : `${base}.${kind}`;
}

export function MotionLoop({
  name,
  caption,
  className,
}: {
  name: LoopName;
  /** Shown under the loop. Leave out for a loop with nothing to say. */
  caption?: React.ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const video = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const el = video.current;
    if (!el || reduced || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [reduced]);

  useEffect(() => {
    const el = video.current;
    if (!el || reduced) return;
    if (visible && !paused) {
      // Only a blocked autoplay should show the loop as paused. A play() that
      // a scroll interrupts (AbortError) resumes on its own next time.
      void el.play().catch((err: unknown) => {
        if ((err as { name?: string } | null)?.name === "NotAllowedError")
          setPaused(true);
      });
    } else el.pause();
  }, [visible, paused, reduced]);

  const cls = ["scmLoop", className].filter(Boolean).join(" ");
  return (
    <figure className={cls}>
      <div className="scmLoop__frame">
        {reduced ? (
          <img
            className="scmLoop__media"
            src={loopSrc(name, "poster")}
            alt={LOOP_LABELS[name]}
            width={1080}
            height={1080}
            loading="lazy"
            decoding="async"
          />
        ) : (
          <>
            <video
              ref={video}
              className="scmLoop__media"
              muted
              loop
              playsInline
              preload="none"
              poster={loopSrc(name, "poster")}
              aria-label={LOOP_LABELS[name]}
              width={1080}
              height={1080}
            >
              <source src={loopSrc(name, "webm")} type="video/webm" />
              <source src={loopSrc(name, "mp4")} type="video/mp4" />
            </video>
            <button
              type="button"
              className="scmButton scmButton--quiet scmLoop__toggle"
              aria-pressed={paused}
              onClick={() => setPaused((p) => !p)}
            >
              {paused ? "Play" : "Pause"}
            </button>
          </>
        )}
      </div>
      {caption && (
        <figcaption className="scmLoop__caption">{caption}</figcaption>
      )}
    </figure>
  );
}
