import { createRoot } from "react-dom/client";
import {
  CardDepth,
  PunchMoment,
  ShelterCardFolio,
  sampleCard,
} from "../../../src/components/sheltercard-motion";
import "./showcase.css";

const mount = (id: string, node: React.ReactNode) => {
  const el = document.getElementById(id);
  if (el) createRoot(el).render(node);
};

mount("live-depth-sway", <CardDepth model={sampleCard(4)} motion="sway" />);
mount("live-depth-spin", <CardDepth model={sampleCard(7)} motion="spin" />);
mount("live-folio", <ShelterCardFolio redeemed={4} />);
mount("live-punch", <PunchMoment redeemed={3} />);
mount("live-punch-loop", <PunchMoment redeemed={0} autoplay />);

const LOOPS = [
  [
    "sheltercard-reveal",
    "Card reveal",
    "The card turns in, light runs across it and four punches land. 4 s.",
  ],
  [
    "sheltercard-booklet",
    "Card lifts, booklet inside",
    "The card flips up over this edition's offers, one is redeemed, the card closes and takes its punch. 7 s.",
  ],
  [
    "sheltercard-punch",
    "Punch on redeem",
    "The punch tool lands on the fifth house, a violet milestone. 5 s.",
  ],
  [
    "sheltercard-why",
    "Why it matters",
    "Adopted a shelter pet? The card unlocks exclusive offers from participating businesses, and every redemption is a punch. 7 s.",
  ],
] as const;

const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const base = "brand/sheltercard/motion/";
mount(
  "loop-grid",
  <>
    {LOOPS.map(([id, title, text]) => (
      <figure className="loop" key={id}>
        <video
          autoPlay={!still}
          controls={still}
          muted
          loop
          playsInline
          preload="metadata"
          poster={`${base}${id}-poster.webp`}
          aria-label={title}
        >
          <source src={`${base}${id}.webm`} type="video/webm" />
          <source src={`${base}${id}.mp4`} type="video/mp4" />
        </video>
        <figcaption>
          <h3>{title}</h3>
          <p>{text}</p>
          <p className="files">
            <a href={`${base}${id}.mp4`}>MP4</a> ·{" "}
            <a href={`${base}${id}.webm`}>WebM</a> ·{" "}
            <a href={`${base}${id}-540.webp`}>Animated WebP</a> ·{" "}
            <a href={`${base}${id}-480.gif`}>GIF</a> ·{" "}
            <a href={`${base}${id}-poster.webp`}>Poster</a>
          </p>
        </figcaption>
      </figure>
    ))}
  </>,
);
