import { ArrowRight, Check } from "lucide-react";
import { Link } from "react-router-dom";
import type { AccountType } from "../domain";
import {
  findPersonaLanding,
  landingSlugForAccount,
} from "../lib/persona-landings";
import "./signup-value.css";

/** What this account gets, repeated beside the form so it is never blank. */
export function SignupValue({ kind }: { kind: AccountType }) {
  const landing = findPersonaLanding(landingSlugForAccount[kind]);
  if (!landing) return null;
  return (
    <div className="signupValue">
      <p className="signupValueTitle">What you get</p>
      <ul>
        {landing.teaser.points.map((point) => (
          <li key={point}>
            <Check aria-hidden="true" />
            {point}
          </li>
        ))}
      </ul>
      <Link to={`/participate/${landing.slug}`}>
        See the details <ArrowRight aria-hidden="true" />
      </Link>
    </div>
  );
}
