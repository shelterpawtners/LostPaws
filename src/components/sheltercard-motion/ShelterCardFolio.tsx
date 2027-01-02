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
 *
 * Extras for a real pet's card (owner asks 2026-12-17): an offer can carry a
 * `fit` tag for a personalized match, the pet's photo develops onto the back
 * of the card when it is lifted, and `giveBack` shows a running give-back to
 * the shelter that ticks up with each redemption.
 */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  cardNumber,
  filledPunches,
  punchSummary,
  punchTrack,
  type ShelterCardModel,
} from "../../lib/sheltercard-card";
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
const TICK_MS = 900;

/** A running give-back to the shelter, in integer cents. */
export type FolioGiveBack = {
  /** "Sample give-back to Royal Oak Animal Shelter". */
  label: string;
  /** Cents already given when the card is shown. */
  startCents: number;
  /** Cents added by each redemption. */
  perRedeemCents: number;
};

const dollars = (cents: number) =>
  (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  });

/** Counts from the old total to the new one; jumps straight there if reduced. */
function useTicker(target: number, reduced: boolean) {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current;
    from.current = target;
    if (reduced || start === target) {
      setShown(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / TICK_MS);
      const eased = 1 - (1 - k) ** 3;
      setShown(Math.round(start + (target - start) * eased));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced]);
  return shown;
}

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
  card,
  note = "Sample offers. Terms vary by business.",
  tilt = false,
  label,
  giveBack,
  qr,
}: {
  petName?: string;
  redeemed?: number;
  offers?: FolioOffer[];
  /** Edition line on the booklet, for example "New offers this month". */
  edition?: string;
  defaultOpen?: boolean;
  /** A card to use instead of the sample (its punches follow `redeemed`). */
  card?: ShelterCardModel;
  /** The booklet's footnote. */
  note?: string;
  /**
   * Hold-it-in-your-hand mode: the closed card tilts toward the pointer, a
   * foil sheen follows it and the card arrives with a turn. Off under
   * prefers-reduced-motion.
   */
  tilt?: boolean;
  /** Accessible name of the whole object. */
  label?: string;
  /** Show a give-back to the shelter that grows with each redemption. */
  giveBack?: FolioGiveBack;
  /** A QR for the back of an example card, and what scanning it does. */
  qr?: { value: string; text: string };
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
  const tiltRef = useRef<HTMLDivElement>(null);
  const model: ShelterCardModel = card
    ? {
        ...card,
        redeemed,
        filled: filledPunches(redeemed),
        card: cardNumber(redeemed),
        punches: punchTrack(redeemed),
      }
    : sampleCard(redeemed, petName);
  const name = model.petName;
  const tilting = tilt && !reduced;
  const givenCents = giveBack
    ? giveBack.startCents + (redeemed - start) * giveBack.perRedeemCents
    : 0;
  const givenShown = useTicker(givenCents, reduced);

  const lean = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = tiltRef.current;
    if (!tilting || !el || e.pointerType === "touch") return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width; // 0..1
    const py = (e.clientY - r.top) / r.height;
    el.style.setProperty(
      "--ty",
      `${((px - 0.5) * (open ? 6 : 16)).toFixed(2)}deg`,
    );
    el.style.setProperty(
      "--tx",
      `${((0.5 - py) * (open ? 4 : 12)).toFixed(2)}deg`,
    );
    el.style.setProperty("--gx", `${(px * 100).toFixed(1)}%`);
    el.style.setProperty("--gy", `${(py * 100).toFixed(1)}%`);
  };
  const rest = () => {
    const el = tiltRef.current;
    if (!el) return;
    for (const v of ["--tx", "--ty", "--gx", "--gy"])
      el.style.removeProperty(v);
  };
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
      className={`scmFolio${open ? " is-open" : ""}${tilting ? " scmFolio--tilt" : ""}`}
      data-testid="sheltercard-folio"
      aria-label={label ?? `${name}’s ShelterCARD and offer booklet`}
    >
      <div
        className="scmFolio__stage"
        onPointerMove={tilting ? lean : undefined}
        onPointerLeave={tilting ? rest : undefined}
      >
        <div className="scmFolio__tilt" ref={tiltRef}>
          <div className="scmFolio__book">
            <span className="scmFolio__shadow" aria-hidden="true" />

            {/* The paper booklet under the card, bound along the top. */}
            <section
              className="scmBooklet"
              id={booklet}
              aria-label="Offer Rewards Book"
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
                      <div className="scmBooklet__head">
                        <span className="scmBooklet__name">
                          Shelter<span>CARD</span> offers
                        </span>
                        <span className="scmBooklet__edition">{edition}</span>
                      </div>
                      <ul className="scmOffers">
                        {list.map((o) => {
                          const done = used.includes(o.id);
                          return (
                            <li
                              key={o.id}
                              className={`scmOffer${done ? " is-used" : ""}`}
                            >
                              <span className="scmOffer__biz">
                                {o.business}
                              </span>
                              <strong className="scmOffer__reward">
                                {o.reward}
                              </strong>
                              <span className="scmOffer__meta">{o.detail}</span>
                              {o.fit && (
                                <span className="scmOffer__fit">
                                  <svg
                                    viewBox="0 0 24 24"
                                    aria-hidden="true"
                                    focusable="false"
                                  >
                                    <path d="M20 6 9 17l-5-5" />
                                  </svg>
                                  {o.fit}
                                </span>
                              )}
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
                        <span>{note}</span>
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
                {tilting && (
                  <span className="scmFolio__foil" aria-hidden="true" />
                )}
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
                  <ShelterCardBack
                    model={model}
                    qrValue={qr?.value}
                    qrText={qr?.text}
                  />
                </div>
                <span className="scmFolio__gloss" aria-hidden="true" />
              </div>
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
        {giveBack && (
          <span
            className={`scmFolio__give${givenShown !== givenCents ? " is-ticking" : ""}`}
          >
            {giveBack.label}:{" "}
            <strong className="scmFolio__giveAmount">
              {dollars(givenShown)}
            </strong>
          </span>
        )}
      </figcaption>
    </figure>
  );
}
