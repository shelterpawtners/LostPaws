/**
 * The ShelterCARD on the home page (issue 610 motion set): the turning 3D card
 * in the hero, and the loop of the card opening its book of offers in "How it
 * works". Its own chunk, so the entry bundle every visitor downloads stays
 * within budget.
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

export function HomeBookletLoop() {
  return <MotionLoop name="booklet" className="hhLoop" />;
}

export default HomeHeroCard;
