/**
 * The ShelterCARD on the home page (issue 610 motion set, placement 1): the
 * turning 3D card in the hero, and the punch loop just below it. Its own chunk,
 * so the entry bundle every visitor downloads stays within budget.
 */
import { CardDepth, MotionLoop, sampleCard } from "../sheltercard-motion";

export function HomeHeroCard() {
  return (
    <div className="hhHeroCard">
      <CardDepth model={sampleCard(4)} motion="spin" />
      <p className="hhHeroCardNote">Sample card</p>
    </div>
  );
}

export function HomePunchLoop() {
  return <MotionLoop name="punch" className="hhPunchLoop" />;
}

export default HomeHeroCard;
