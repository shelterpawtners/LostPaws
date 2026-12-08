import { useEffect, useState } from "react";
import { BrandDepth } from "../design/ui";

const PLAYED_KEY = "sp-signature-reveal-played";
const REVEAL_MS = 4300;
const asset = (file: string) => `${import.meta.env.BASE_URL}brand/sp/${file}`;

function revealAlreadyPlayed() {
  try {
    return window.sessionStorage.getItem(PLAYED_KEY) === "1";
  } catch {
    // Storage blocked: skip the one-shot reveal rather than replay it on every visit.
    return true;
  }
}

function rememberReveal() {
  try {
    window.sessionStorage.setItem(PLAYED_KEY, "1");
  } catch {
    // Nothing to do; the reveal simply may not be remembered.
  }
}

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

/**
 * Home hero brand stage. The signature reveal (sp-anim-01) plays once per
 * session, then crossfades into the BrandDepth sway. Under reduced motion it
 * is the static on-dark mark. Decorative: the tagline beside it is real text,
 * and nothing here delays the page heading or content.
 */
export function HomeHeroMark() {
  const [reduced] = useState(prefersReducedMotion);
  const [phase, setPhase] = useState<"reveal" | "sway" | "static">(() =>
    reduced ? "static" : revealAlreadyPlayed() ? "sway" : "reveal",
  );

  const [revealedThisVisit] = useState(phase === "reveal");

  useEffect(() => {
    if (phase !== "reveal") return;
    rememberReveal();
    const timer = window.setTimeout(() => setPhase("sway"), REVEAL_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  return (
    <div className="spHeroMark" data-phase={phase} aria-hidden="true">
      {phase === "static" ? (
        <img
          className="spHeroMarkImage"
          src={asset("sp-A-mark-on-dark.svg")}
          width={1000}
          height={850}
          alt=""
        />
      ) : (
        <>
          {phase === "sway" && (
            <BrandDepth label="" className="spHeroMarkDepth" />
          )}
          {revealedThisVisit && (
            <img
              className="spHeroMarkImage spHeroMarkReveal"
              src={asset("sp-anim-01-signature-reveal.svg")}
              width={1000}
              height={850}
              alt=""
            />
          )}
        </>
      )}
    </div>
  );
}
