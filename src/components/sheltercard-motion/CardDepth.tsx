/**
 * The ShelterCARD as a 3D object (issue 610, motion set), in the spirit of the
 * ShelterPawtners dimensional mark (BrandDepth): the card is a thin slab with
 * an edge you can see, a light sheen crosses the face, and it sways or turns
 * all the way round to show the back. Decorative: the label names it, and
 * under prefers-reduced-motion it holds a still, slightly angled pose.
 */
import type { ShelterCardModel } from "../../lib/sheltercard-card";
import { ShelterCardBack, ShelterCardFront } from "../sheltercard/ShelterCard";
import { sampleCard } from "./demo";
import "./sheltercard-motion.css";

const EDGE_LAYERS = 6;

export function CardDepth({
  model = sampleCard(4),
  motion = "sway",
  className,
}: {
  model?: ShelterCardModel;
  /** sway: a gentle turntable; spin: a slow full turn that shows the back. */
  motion?: "sway" | "spin";
  className?: string;
}) {
  const cls = ["scmDepth", `scmDepth--${motion}`, className]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      className={cls}
      role="img"
      aria-label={`${model.petName}’s ShelterCARD`}
    >
      <div className="scmDepth__float">
        <div className="scmDepth__slab">
          {Array.from({ length: EDGE_LAYERS }, (_, i) => (
            <span
              key={i}
              className="scmDepth__edge"
              style={{ ["--z" as string]: i + 1 }}
              aria-hidden="true"
            />
          ))}
          <div
            className="scmDepth__face scmDepth__face--back"
            aria-hidden="true"
          >
            <div className="scFace">
              <ShelterCardBack model={model} />
            </div>
          </div>
          <div
            className="scmDepth__face scmDepth__face--front"
            aria-hidden="true"
          >
            <div className="scFace">
              <ShelterCardFront model={model} />
            </div>
            <span className="scmDepth__sheen" />
          </div>
        </div>
      </div>
      <span className="scmDepth__floor" aria-hidden="true" />
    </div>
  );
}
