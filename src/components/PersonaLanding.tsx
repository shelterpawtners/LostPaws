import {
  ArrowRight,
  BadgeCheck,
  BadgePercent,
  BookHeart,
  ChevronDown,
  Music2,
  ScanLine,
  Store,
  Users,
  type LucideIcon,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { Button } from "../design/ui";
import {
  PlateGuardian,
  PlatePetBusiness,
  PlateRaveVendor,
  PlateShelter,
  SpotBowl,
  SpotHouseHeart,
  SpotLeash,
  SpotPaw,
} from "./illustrations";
import {
  allLandings,
  savingsExample,
  type BenefitIcon,
  type PersonaExample,
  type PersonaLanding as Landing,
  type PersonaPlate,
} from "../lib/persona-landings";
import "./persona-landing.css";

type IconComponent = ComponentType<{ className?: string }>;

const lucide =
  (Icon: LucideIcon): IconComponent =>
  ({ className }) => (
    <Icon className={className} strokeWidth={1.75} aria-hidden="true" />
  );

export const benefitIcons: Record<BenefitIcon, IconComponent> = {
  tag: lucide(BadgePercent),
  passport: lucide(BookHeart),
  bowl: SpotBowl,
  free: SpotHouseHeart,
  check: lucide(BadgeCheck),
  leash: SpotLeash,
  store: lucide(Store),
  heart: SpotHouseHeart,
  scan: lucide(ScanLine),
  music: lucide(Music2),
  users: lucide(Users),
};

export const plates: Record<
  PersonaPlate,
  ComponentType<{ className?: string; title?: string }>
> = {
  guardian: PlateGuardian,
  shelter: PlateShelter,
  petbiz: PlatePetBusiness,
  rave: PlateRaveVendor,
};

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const dollars = (cents: number) => money.format(cents / 100);

export const asset = (path: string) => `${import.meta.env.BASE_URL}${path}`;

/**
 * One audience's landing page, top to bottom: promise, benefits, a labelled
 * example, how to start, questions and a close. `afterExample` and
 * `afterSteps` let a page add sections in the story (the Guardian page shows
 * the example pet profile and the trust principles moved from the home page).
 */
export function PersonaLanding({
  landing,
  afterExample,
  afterSteps,
}: {
  landing: Landing;
  afterExample?: ReactNode;
  afterSteps?: ReactNode;
}) {
  const Plate = plates[landing.plate];
  const others = allLandings.filter((p) => p.slug !== landing.slug);
  return (
    <article className="pl" data-tone={landing.tone}>
      <section className="plHero" aria-labelledby="pl-title">
        <div className="sp-container plHeroGrid">
          <div className="plHeroCopy">
            <nav className="plCrumbs" aria-label="Breadcrumb">
              <Link to="/participate">All ways to participate</Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page">{landing.label}</span>
            </nav>
            <h1 id="pl-title">{landing.title}</h1>
            <p className="plLead">{landing.lead}</p>
            <div className="plActions">
              <Button to={landing.primary.to}>
                {landing.primary.label} <ArrowRight aria-hidden="true" />
              </Button>
              {landing.secondary.to.startsWith("#") ? (
                <Button href={landing.secondary.to} variant="secondary">
                  {landing.secondary.label}
                </Button>
              ) : (
                <Button to={landing.secondary.to} variant="secondary">
                  {landing.secondary.label}
                </Button>
              )}
            </div>
          </div>
          {landing.photo ? (
            <figure className="plHeroMedia">
              <img
                className="plPhoto"
                src={asset(landing.photo.src)}
                alt={landing.photo.alt}
                width={1600}
                height={1067}
                fetchPriority="high"
              />
              <div className="plPlateStamp" aria-hidden="true">
                <Plate className="plPlate" />
              </div>
            </figure>
          ) : (
            <div className="plHeroMedia plHeroPlate" aria-hidden="true">
              <Plate className="plPlate" />
            </div>
          )}
        </div>
      </section>

      <section className="plSection plBenefits" aria-labelledby="pl-benefits">
        <div className="sp-container plSplit">
          <h2 id="pl-benefits" className="plH2">
            {landing.benefitsTitle}
          </h2>
          <ul className="plBenefitList">
            {landing.benefits.map((benefit) => {
              const Icon = benefitIcons[benefit.icon];
              return (
                <li key={benefit.title}>
                  <span className="plBenefitIcon">
                    <Icon className="plIcon" />
                  </span>
                  <div>
                    <h3>{benefit.title}</h3>
                    <p>{benefit.body}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section
        id="persona-example"
        className="plSection plExampleBand"
        aria-labelledby="pl-example"
      >
        <div className="sp-container plExampleGrid">
          <div className="plExampleIntro">
            <h2 id="pl-example" className="plH2">
              {landing.example.title}
            </h2>
            <p className="plSectionLead">{landing.example.lead}</p>
            {landing.example.kind === "savings" && (
              <Link className="spTextLink" to={landing.example.link.to}>
                {landing.example.link.label} <ArrowRight aria-hidden="true" />
              </Link>
            )}
          </div>
          <ExampleBody example={landing.example} notice={landing.notice} />
        </div>
      </section>

      {afterExample}

      <section className="plSection" aria-labelledby="pl-steps">
        <div className="sp-container">
          <h2 id="pl-steps" className="plH2">
            {landing.stepsTitle}
          </h2>
          <ol className="plSteps">
            {landing.steps.map((step, index) => (
              <li key={step.title}>
                <span className="plStepNumber" aria-hidden="true">
                  {index + 1}
                </span>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {afterSteps}

      <section className="plSection plFaq" aria-labelledby="pl-faq">
        <div className="sp-container plSplit">
          <h2 id="pl-faq" className="plH2">
            Questions, answered
          </h2>
          <div className="plFaqList">
            {landing.faq.map((item) => (
              <details key={item.q}>
                <summary>
                  {item.q}
                  <ChevronDown aria-hidden="true" />
                </summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="plClosing" aria-labelledby="pl-closing">
        <div className="sp-container plClosingGrid">
          <SpotPaw className="plClosingPaw" />
          <div>
            <h2 id="pl-closing">{landing.closing.title}</h2>
            <p>{landing.closing.body}</p>
          </div>
          <Button to={landing.primary.to}>
            {landing.primary.label} <ArrowRight aria-hidden="true" />
          </Button>
        </div>
        <nav
          className="sp-container plOthers"
          aria-label="Other ways to participate"
        >
          <span>Not you?</span>
          {others.map((other) => (
            <Link key={other.slug} to={`/participate/${other.slug}`}>
              {other.label}
            </Link>
          ))}
          <Link to="/participate">More ways to participate</Link>
        </nav>
      </section>
    </article>
  );
}

/** Adds data-inview once the element scrolls into view, so the bars grow where they can be seen. */
function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.4 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, inView] as const;
}

function ExampleBody({
  example,
  notice,
}: {
  example: PersonaExample;
  notice?: string;
}) {
  const [receiptRef, inView] = useInView<HTMLElement>();
  const noticeLine = notice && <p className="plNotice">{notice}</p>;
  if (example.kind === "savings") {
    const result = savingsExample(example);
    const everydayShare = Math.round(
      (result.everydayCents / result.certifiedCents) * 100,
    );
    return (
      <figure
        className="plReceipt"
        ref={receiptRef}
        data-anim={inView ? "in" : "pending"}
      >
        <dl className="plReceiptRows">
          <div>
            <dt>Monthly pet spending</dt>
            <dd>{dollars(example.monthlySpendCents)}</dd>
          </div>
          <div>
            <dt>Spending where you use an offer</dt>
            <dd>{dollars(result.usedCents)}</dd>
          </div>
        </dl>
        <div className="plCompare">
          <div className="plCompareRow">
            <span className="plCompareLabel">
              Everyday offer, {example.everydayPercent}% off
            </span>
            <span
              className="plBar"
              style={{ inlineSize: `${everydayShare}%` }}
            />
            <strong>{dollars(result.everydayCents)} a month</strong>
          </div>
          <div className="plCompareRow" data-certified="true">
            <span className="plCompareLabel">
              Certified Shelter Pet offer, {example.certifiedPercent}% off
            </span>
            <span className="plBar" style={{ inlineSize: "100%" }} />
            <strong>{dollars(result.certifiedCents)} a month</strong>
          </div>
        </div>
        <p className="plReceiptTotal">
          In this example, a year adds up to{" "}
          <strong>{dollars(result.certifiedYearCents)}</strong> with the
          certified offer, compared with {dollars(result.everydayYearCents)}{" "}
          with the everyday one.
        </p>
        <figcaption>{example.note}</figcaption>
        {noticeLine}
      </figure>
    );
  }
  if (example.kind === "timeline") {
    return (
      <figure className="plTimelineFigure">
        <ol className="plTimeline">
          {example.moments.map((moment) => (
            <li key={moment.what}>
              <span className="plTimelineWho">{moment.who}</span>
              <p>{moment.what}</p>
            </li>
          ))}
        </ol>
        <figcaption>{example.note}</figcaption>
        {noticeLine}
      </figure>
    );
  }
  return (
    <figure className="plOffer">
      <div className="plOfferTicket">
        <p className="plOfferBusiness">{example.business}</p>
        <p className="plOfferService">{example.service}</p>
        <ul>
          <li>
            <span className="plOfferPill">Everyday</span>
            {example.everyday}
          </li>
          <li data-certified="true">
            <span className="plOfferPill">Certified</span>
            {example.certified}
          </li>
        </ul>
        <p className="plOfferTerms">{example.terms}</p>
      </div>
      <figcaption>{example.note}</figcaption>
      {noticeLine}
    </figure>
  );
}
