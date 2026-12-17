/**
 * ShelterCARD + offer booklet as one object (issue 610, motion set). The
 * ShelterCARD is the hard plastic front cover, landscape. Lift it and it
 * flips up over the top, like a top-bound booklet; the back of the card
 * (QR and details) then faces you above the paper offer pages. The pages flip
 * up the same way. Redeeming an offer closes the cover and punches the card.
 *
 * The booklet carries an edition line ("New offers this week") because its
 * offers are refreshed on a cycle still being tested; pass `edition` to set
 * the wording. Under prefers-reduced-motion the cover and pages change with
 * no movement and the punch fills with no tool.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { punchSummary } from "../../lib/sheltercard-card";
import { ShelterCardBack, ShelterCardFront } from "../sheltercard/ShelterCard";
import {
  nextPunch,
  punchAnnouncement,
  sampleCard,
  SAMPLE_EDITION,
  SAMPLE_OFFERS,
  type FolioOffer,
} from "./demo";
import { PunchBurst, PunchTool, useReducedMotion } from "./PunchMoment";
import "./sheltercard-motion.css";

type Fx = {
  id: number;
  x: number;
  y: number;
  size: number;
  milestone: boolean;
};

const PER_PAGE = 2;
const CLOSE_MS = 950;

function chunk<T>(list: T[], size: number) {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export function ShelterCardFolio({
  petName = "Biscuit",
  redeemed: start = 4,
  offers = SAMPLE_OFFERS,
  edition = SAMPLE_EDITION,
  defaultOpen = false,
}: {
  petName?: string;
  redeemed?: number;
  offers?: FolioOffer[];
  /** Edition line on the booklet, for example "New offers this month". */
  edition?: string;
  defaultOpen?: boolean;
}) {
  const reduced = useReducedMotion();
  const id = useId();
  const [open, setOpen] = useState(defaultOpen);
  const [page, setPage] = useState(0);
  const [redeemed, setRedeemed] = useState(start);
  const [used, setUsed] = useState<string[]>([]);
  const [fx, setFx] = useState<Fx | null>(null);
  const [message, setMessage] = useState("");
  const frontRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const pendingIndex = useRef<number | null>(null);
  const timer = useRef<number[]>([]);
  const model = sampleCard(redeemed, petName);
  const pages = chunk(offers, PER_PAGE);

  useEffect(() => () => timer.current.forEach(clearTimeout), []);

  const redeem = (offer: FolioOffer) => {
    const count = redeemed + 1;
    const next = nextPunch(redeemed);
    setUsed((u) => [...u, offer.id]);
    setMessage(`${offer.business}: ${punchAnnouncement(count)}`);
    // Close the cover, then punch the card on its front.
    setOpen(false);
    toggleRef.current?.focus();
    timer.current.push(
      window.setTimeout(
        () => {
          pendingIndex.current = reduced ? null : next.index;
          setRedeemed(count);
        },
        reduced ? 0 : CLOSE_MS,
      ),
    );
  };

  // Place the punch over the house it fills, measured on the card front.
  useLayoutEffect(() => {
    const index = pendingIndex.current;
    pendingIndex.current = null;
    const front = frontRef.current;
    if (index === null || !front) return;
    const house = front.querySelectorAll(".scPunch")[index];
    if (!house) return;
    const a = front.getBoundingClientRect();
    const b = house.getBoundingClientRect();
    const k = front.offsetWidth / a.width; // undo the book's tilt scale
    setFx({
      id: Date.now(),
      x: (b.left - a.left + b.width / 2) * k,
      y: (b.top - a.top + b.height / 2) * k,
      size: b.width * k,
      milestone: (index + 1) % 5 === 0,
    });
  }, [redeemed]);

  const booklet = `${id}-booklet`;
  return (
    <figure
      className={`scmFolio${open ? " is-open" : ""}`}
      data-testid="sheltercard-folio"
      aria-label={`${petName}’s ShelterCARD and offer booklet`}
    >
      <div className="scmFolio__stage">
        <div className="scmFolio__book">
          <span className="scmFolio__shadow" aria-hidden="true" />

          {/* The paper booklet under the card, bound along the top. */}
          <section
            className="scmBooklet"
            id={booklet}
            aria-label="ShelterCARD offer booklet"
            aria-roledescription="booklet"
            inert={!open}
          >
            <span className="scmBooklet__stack" aria-hidden="true" />
            {pages.map((list, i) => {
              const turned = i < page;
              return (
                <div
                  key={i}
                  className={`scmBooklet__page${turned ? " is-turned" : ""}`}
                  style={{ zIndex: turned ? i + 1 : pages.length - i }}
                  inert={i !== page}
                  aria-hidden={i !== page}
                >
                  <div className="scmBooklet__side">
                    <header className="scmBooklet__head">
                      <span className="scmBooklet__name">
                        Shelter<span>CARD</span> offers
                      </span>
                      <span className="scmBooklet__edition">{edition}</span>
                    </header>
                    <ul className="scmOffers">
                      {list.map((o) => {
                        const done = used.includes(o.id);
                        return (
                          <li
                            key={o.id}
                            className={`scmOffer${done ? " is-used" : ""}`}
                          >
                            <span className="scmOffer__biz">{o.business}</span>
                            <strong className="scmOffer__reward">
                              {o.reward}
                            </strong>
                            <span className="scmOffer__meta">{o.detail}</span>
                            <button
                              type="button"
                              className="scmButton scmOffer__cta"
                              disabled={done}
                              onClick={() => redeem(o)}
                            >
                              {done ? "Redeemed" : "Redeem"}
                              <span className="scmSr">
                                {" "}
                                {o.reward} at {o.business}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                    <p className="scmBooklet__foot">
                      <span>
                        Page {i + 1} of {pages.length}
                      </span>
                      <span>Sample offers. Terms vary by business.</span>
                    </p>
                  </div>
                  <div className="scmBooklet__side scmBooklet__side--back" />
                </div>
              );
            })}
          </section>

          {/* The cover is the card: front outside, back inside. */}
          <div className="scmFolio__cover">
            {[1, 2, 3].map((z) => (
              <span
                key={z}
                className="scmFolio__slab"
                style={{ ["--z" as string]: z }}
                aria-hidden="true"
              />
            ))}
            <div
              className="scmFolio__face scmFolio__face--front"
              inert={open}
              onClick={() => setOpen(true)}
            >
              <div className="scFace" ref={frontRef}>
                <ShelterCardFront model={model} />
              </div>
              <span className="scmFolio__gloss" aria-hidden="true" />
              {fx && (
                <span
                  key={fx.id}
                  className="scmFx scmFx--placed"
                  style={{
                    left: fx.x,
                    top: fx.y,
                    ["--s" as string]: `${fx.size}px`,
                  }}
                >
                  <span className="scmTool">
                    <PunchTool milestone={fx.milestone} />
                  </span>
                  <PunchBurst milestone={fx.milestone} />
                </span>
              )}
            </div>
            <div
              className="scmFolio__face scmFolio__face--back"
              aria-hidden={!open}
              inert={!open}
            >
              <div className="scFace">
                <ShelterCardBack model={model} />
              </div>
              <span className="scmFolio__gloss" aria-hidden="true" />
            </div>
          </div>
        </div>
      </div>
      <figcaption className="scmFolio__bar">
        <button
          ref={toggleRef}
          type="button"
          className="scmButton"
          aria-expanded={open}
          aria-controls={booklet}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? "Close the card" : "Lift the card to see offers"}
        </button>
        {open && pages.length > 1 && (
          <span className="scmFolio__pager">
            <button
              type="button"
              className="scmButton scmButton--quiet"
              disabled={page === 0}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous page
            </button>
            <button
              type="button"
              className="scmButton scmButton--quiet"
              disabled={page === pages.length - 1}
              onClick={() => setPage((p) => p + 1)}
            >
              Next page
            </button>
          </span>
        )}
        <span className="scmFolio__msg" aria-live="polite">
          {message || punchSummary(model)}
        </span>
      </figcaption>
    </figure>
  );
}
