/**
 * The ShelterCARD on the home page (issue 610 motion set): Ruby's Royal Oak
 * edition card in the hero, as the cover of her Book of offers (lift it to see
 * the offers), and the loop of the card opening its book in "How it works".
 * Its own chunk, so the entry bundle every visitor downloads stays within
 * budget.
 */
import { MotionLoop, RubyExampleCard } from "../sheltercard-motion";

export function HomeHeroCard() {
  return <RubyExampleCard className="hhHeroCard" tone="light" />;
}

export function HomeBookletLoop() {
  return <MotionLoop name="booklet" className="hhLoop" />;
}

export default HomeHeroCard;
