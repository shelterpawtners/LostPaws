import { useState } from "react";
import {
  adoptionSavings,
  horizons,
  type Horizon,
} from "../lib/adoption-savings";
import { ActionButton } from "./ActionButton";
import { FieldHelp } from "./FieldHelp";
import "./adoption-savings.css";

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const format = (cents: number) => money.format(cents / 100);

const fields = [
  { name: "food", label: "Food and supplies per month ($)", max: 100000 },
  { name: "services", label: "Pet services per month ($)", max: 100000 },
  { name: "other", label: "Other eligible care per month ($)", max: 100000 },
  {
    name: "utilization",
    label: "Eligible spending where you use an offer (%)",
    max: 100,
  },
  { name: "standard", label: "Standard offer discount (%)", max: 100 },
  {
    name: "certified",
    label: "Certified adopter offer discount (%)",
    max: 100,
  },
  {
    name: "giving",
    label: "Optional direct shelter giving per month ($)",
    max: 100000,
  },
] as const;

type FieldName = (typeof fields)[number]["name"];
type Values = Record<FieldName, string>;

const blank: Values = {
  food: "",
  services: "",
  other: "",
  utilization: "",
  standard: "",
  certified: "",
  giving: "",
};

const example: Values = {
  food: "60",
  services: "40",
  other: "0",
  utilization: "50",
  standard: "10",
  certified: "20",
  giving: "0",
};

const horizonLabels: Record<Horizon, string> = {
  1: "1 month",
  12: "1 year",
  180: "15 years",
};
const cents = (value: string) => Math.round(Number(value) * 100);

export function AdoptionSavingsCalculator() {
  const [values, setValues] = useState(blank);
  const [months, setMonths] = useState<Horizon>(1);
  const [results, setResults] = useState<ReturnType<
    typeof adoptionSavings
  > | null>(null);

  return (
    <div className="shell adoptionSavings">
      <div className="adoptionSavingsIntro">
        <h1>Adoption savings calculator</h1>
        <p className="lead">
          Try your own budget and discount assumptions. Participating businesses
          provide the savings through their offers. A shelter can confirm your
          adoption for offers that require it. Offer availability and terms
          vary.
        </p>
      </div>
      <div className="adoptionSavingsLayout">
        <form
          aria-labelledby="adoption-assumptions"
          onSubmit={(event) => {
            event.preventDefault();
            setResults(
              adoptionSavings({
                monthlyEligibleCents: [
                  cents(values.food),
                  cents(values.services),
                  cents(values.other),
                ],
                utilizationPercent: Number(values.utilization),
                standardPercent: Number(values.standard),
                certifiedPercent: Number(values.certified),
                monthlyGivingCents: cents(values.giving),
                months,
              }),
            );
          }}
        >
          <h2 id="adoption-assumptions">Your assumptions</h2>
          <p>Enter only spending you think could qualify for an offer.</p>
          <FieldHelp field="offer use">
            If you expect to use an offer on half that spending, enter 50%. Low
            assumes half your offer use. High assumes 1.5 times your offer use,
            up to 100%. Prices and offer terms are held constant over the
            selected period.
          </FieldHelp>
          <div className="adoptionSavingsFields">
            {fields.map(({ name, label, max }) => (
              <label key={name}>
                {label}
                <input
                  type="number"
                  min="0"
                  max={max}
                  step="0.01"
                  inputMode="decimal"
                  required={
                    name === "utilization" ||
                    name === "standard" ||
                    name === "certified"
                  }
                  value={values[name]}
                  onChange={(event) => {
                    setValues({ ...values, [name]: event.target.value });
                    setResults(null);
                  }}
                />
              </label>
            ))}
            <label>
              Estimate period
              <select
                value={months}
                onChange={(event) => {
                  setMonths(Number(event.target.value) as Horizon);
                  setResults(null);
                }}
              >
                {horizons.map((horizon) => (
                  <option key={horizon} value={horizon}>
                    {horizonLabels[horizon]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="actions">
            <ActionButton type="submit">Calculate estimates</ActionButton>
            <ActionButton
              onClick={() => {
                setValues(example);
                setMonths(1);
                setResults(null);
              }}
            >
              Use the worked example
            </ActionButton>
          </div>
        </form>
        <section aria-labelledby="adoption-results">
          <h2 id="adoption-results">Illustrative potential savings</h2>
          <p role="status">
            {results
              ? `Estimates calculated for ${horizonLabels[months]}.`
              : "Calculate to see estimates for your assumptions."}
          </p>
          {results &&
            results.map((result) => (
              <div className="adoptionScenario" key={result.scenario}>
                <h3>
                  {result.scenario === "base"
                    ? "Base scenario"
                    : result.scenario === "low"
                      ? "Low offer use"
                      : "High offer use"}
                </h3>
                <dl>
                  <dt>Standard offers</dt>
                  <dd>{format(result.standardCents)}</dd>
                  <dt>Certified adopter offers</dt>
                  <dd>{format(result.certifiedCents)}</dd>
                  <dt>Difference with certified offers</dt>
                  <dd>{format(result.differenceCents)}</dd>
                  <dt>Optional direct shelter giving</dt>
                  <dd>{format(result.givingCents)}</dd>
                  <dt>Net outlay with standard offers</dt>
                  <dd>{format(result.standardOutlayCents)}</dd>
                  <dt>Net outlay with certified offers</dt>
                  <dd>{format(result.certifiedOutlayCents)}</dd>
                </dl>
              </div>
            ))}
          {results && (
            <p>
              Net outlay is the eligible spending you entered, minus the
              estimated offer savings, plus any optional giving.
            </p>
          )}
          <div className="adoptionWorkedExample">
            <h3>Worked example</h3>
            <p>
              If you spend $60 on food and supplies and $40 on services,
              applying offers to half of that $100 means the discount applies to
              $50. With a 10% standard offer or a 20% certified adopter offer,
              the business would provide $5 or $10, respectively, in monthly
              illustrative potential savings.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
