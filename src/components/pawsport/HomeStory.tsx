/**
 * Home page PawsPort story (issue 558, P5), ported from the approved round 4
 * prototype (branch prototype/pawsport-r4, reference only):
 *
 * - HomePawsPortBanner: the Pet PawsPort lands, opens and walks through its
 *   pages. Pausable; a static open book under reduced motion.
 * - HomeNetworkStory: "The next big thing in your local pet community", a
 *   step-by-step carousel of a pet's life with the network around it.
 *
 * Every feature is labelled Today or Planned. No savings totals or
 * percentages (OD-003). Lazy-loaded from HomePage so the entry bundle stays
 * within budget.
 */
import {
  BellRing,
  Bone,
  Building2,
  CalendarCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  HeartPulse,
  House,
  Lock,
  MapPin,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Route,
  Share2,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Store,
  Tag,
  UserRound,
  Users,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type TouchEvent,
} from "react";
import { Link } from "react-router-dom";
import { Button } from "../../design/ui";
import { PlateHomePath, PlateShelter } from "../illustrations";
import {
  Book3D,
  ShelterCertifiedStamp,
  buildBook,
  useMedia,
} from "./PawsPortBook";
import { SAMPLE_PAWSPORT } from "./home-story-sample";
import "./home-pawsport.css";

const base = import.meta.env.BASE_URL;
const MARK_COLOR = `${base}brand/sp/sp-A-mark-on-dark.svg`;
const IMG = (f: string) => `${base}images/placeholder/${f}`;

type Status = "Today" | "Planned";

function StatusChip({ status }: { status: Status }) {
  return <span className={`hpChip is-${status.toLowerCase()}`}>{status}</span>;
}

const useReducedMotion = () => useMedia("(prefers-reduced-motion: reduce)");

/* ================= Banner: the PawsPort lands and opens ================= */

/** Spreads follow buildBook for a certified record (cover, then pairs). */
const STEPS: { spread: number; status: Status; text: string; hold: number }[] =
  [
    {
      spread: 0,
      status: "Today",
      text: "One Pet PawsPort for your pet’s whole life.",
      hold: 1700,
    },
    {
      spread: 1,
      status: "Today",
      text: "Who they are, then their health and vet details.",
      hold: 2500,
    },
    {
      spread: 2,
      status: "Today",
      text: "Home, contacts and the daily care they need.",
      hold: 2500,
    },
    {
      spread: 3,
      status: "Today",
      text: "The Certified Shelter Pet Stamp, issued only after a verified shelter adoption.",
      hold: 3000,
    },
    {
      spread: 4,
      status: "Today",
      text: "Their journey, and each offer claimed, stamped with a date and a unique code.",
      hold: 2700,
    },
    {
      spread: 5,
      status: "Planned",
      text: "Event invites from local partners, stamped in when you accept.",
      hold: 0,
    },
  ];
const STATIC_STEP = 3;

export function HomePawsPortBanner() {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const [step, setStep] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const book = useMemo(() => buildBook(SAMPLE_PAWSPORT), []);

  // Start once the banner is on screen. Reduced motion: a static open book.
  useEffect(() => {
    if (reduced) {
      setPlaying(false);
      setStep(STATIC_STEP);
      return;
    }
    // Watch the book itself: on phones it sits below the headline.
    const el = ref.current?.querySelector(".hpBannerFigure");
    if (!el || typeof IntersectionObserver === "undefined") {
      setPlaying(true);
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        setPlaying(true);
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [reduced]);

  useEffect(() => {
    if (!playing) return;
    if (step >= STEPS.length - 1) {
      setPlaying(false);
      return;
    }
    const wait = step < 0 ? 300 : STEPS[step].hold;
    const t = window.setTimeout(() => setStep((s) => s + 1), wait);
    return () => window.clearTimeout(t);
  }, [playing, step]);

  const done = step >= STEPS.length - 1 && !playing;
  const toggle = () => {
    if (playing) setPlaying(false);
    else {
      if (done) setStep(-1);
      setPlaying(true);
    }
  };
  const jump = (i: number) => {
    setPlaying(false);
    setStep(i);
  };
  const shown = STEPS[Math.max(step, 0)];

  return (
    <section
      ref={ref}
      className={`hpBanner sp-inverse ${step < 0 ? "is-airborne" : "is-landed"}`}
      aria-labelledby="hp-banner-title"
    >
      <div className="sp-container hpBannerLayout">
        <div className="hpBannerCopy">
          <h2 id="hp-banner-title" className="hpBannerTitle">
            Adopting saves a shelter pet. Their PawsPort unlocks the savings.
          </h2>
          <p className="hpBannerLead">
            When a shelter or rescue confirms the adoption, your pet earns the
            Certified Shelter Pet Stamp. It unlocks adoption-exclusive offers
            from participating local businesses, on each offer’s terms.
          </p>
        </div>
        <figure className="hpBannerFigure">
          <div className="pp hpBannerBook" aria-hidden="true" inert>
            <Book3D
              edition={SAMPLE_PAWSPORT.edition}
              leaves={book.leaves}
              basePage={book.basePage}
              page={step < 0 ? 0 : shown.spread}
              onOpen={() => undefined}
              pressing={false}
              zoom={null}
              onZoom={() => undefined}
            />
          </div>
          <figcaption className="hpFigNote">
            Example PawsPort. Names, codes and details are examples.
          </figcaption>
        </figure>
        <div className="hpBannerSteps">
          <ol className="hpSteps" aria-label="Inside the Pet PawsPort">
            {STEPS.map((st, i) => (
              <li key={st.spread}>
                <button
                  type="button"
                  className={`hpStep ${reduced ? "" : i === step ? "is-active" : i < step ? "is-done" : ""}`}
                  aria-current={!reduced && i === step ? "step" : undefined}
                  onClick={() => jump(i)}
                >
                  <span className="hpStepDot" aria-hidden="true" />
                  <span className="hpStepText">{st.text}</span>
                  {st.status === "Planned" && <StatusChip status="Planned" />}
                </button>
              </li>
            ))}
          </ol>
          <div className="hpBannerActions">
            {!reduced && (
              <button type="button" className="hpGhostBtn" onClick={toggle}>
                {playing ? (
                  <>
                    <Pause aria-hidden="true" /> Pause
                  </>
                ) : done ? (
                  <>
                    <RotateCcw aria-hidden="true" /> Replay
                  </>
                ) : (
                  <>
                    <Play aria-hidden="true" /> Play
                  </>
                )}
              </button>
            )}
            <Link className="hpTextLink" to="/passport">
              Learn about the Pet PawsPort
              <ChevronRight aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ================= The network story ================= */

type Who = { who: string; text: string };
type Chapter = {
  key: string;
  status?: Status;
  title: string;
  line: string;
  scene: {
    photo?: string;
    pos?: string;
    plate?: "shelter" | "vet" | "map" | "path" | "finale";
    hue?: "teal" | "indigo" | "blue" | "violet";
  };
  artifact: ReactNode;
  node?: string;
  icon: ReactNode;
  value: Who[];
};

const CHAPTERS: Chapter[] = [
  {
    key: "intake",
    status: "Planned",
    title: "A pet arrives at a local shelter.",
    line: "The shelter starts their PawsPort on day one, so nothing anyone learns about them is lost.",
    scene: { plate: "shelter", hue: "teal" },
    artifact: (
      <div className="hpCard">
        <p className="hpCardHead">
          <Plus aria-hidden="true" /> PawsPort started, day 1
        </p>
        <ul className="hpChecks">
          <li>
            <Check aria-hidden="true" /> Intake notes
          </li>
          <li>
            <Check aria-hidden="true" /> First vet check
          </li>
          <li>
            <Check aria-hidden="true" /> Microchip scanned
          </li>
        </ul>
      </div>
    ),
    node: "shelter",
    icon: <Building2 aria-hidden="true" />,
    value: [
      { who: "Pet", text: "An identity that is never lost" },
      { who: "Shelter", text: "Intake notes and first vet care, saved" },
      { who: "Adopters", text: "The real story, before they meet" },
    ],
  },
  {
    key: "adopt",
    status: "Today",
    title: "Adopted, and verified.",
    line: "The shelter confirms the adoption, and ShelterPawtners issues the Certified Shelter Pet Stamp.",
    scene: { photo: IMG("shelter-hero.webp"), pos: "52% 62%" },
    artifact: (
      <div className="hpArtStamp">
        <ShelterCertifiedStamp issued="8 Nov 2026" code="SC-EXAMPLE-01" />
      </div>
    ),
    node: "guardian",
    icon: <ShieldCheck aria-hidden="true" />,
    value: [
      { who: "Guardian", text: "Adoption-exclusive offers, unlocked" },
      { who: "Shelter", text: "Every confirmed adoption on record" },
      { who: "Community", text: "Adopting becomes the rewarding choice" },
    ],
  },
  {
    key: "home",
    status: "Today",
    title: "Home, with one record for everything.",
    line: "Identity, health, care and contacts live in one PawsPort, private to the Guardian.",
    scene: { photo: IMG("guardian-hero.webp"), pos: "58% 40%" },
    artifact: (
      <div className="hpCard">
        <p className="hpCardHead">
          <Bone aria-hidden="true" /> Care page
        </p>
        <p className="hpCardRow">
          <span>Good with dogs</span>
          <Check aria-hidden="true" />
        </p>
        <p className="hpCardRow">
          <span>Feeding</span>
          <strong>2 cups, twice a day</strong>
        </p>
        <p className="hpCardFine">
          <Lock aria-hidden="true" /> Private to the Guardian
        </p>
      </div>
    ),
    node: "sitters",
    icon: <House aria-hidden="true" />,
    value: [
      { who: "Guardian", text: "Health, care and contacts in one place" },
      { who: "Pet", text: "One record from shelter to home" },
      {
        who: "Sitters and daycare",
        text: "Planned: see only what they need",
      },
    ],
  },
  {
    key: "offers",
    status: "Today",
    title: "Local businesses reward the adoption.",
    line: "Each claimed offer is stamped into the PawsPort with the date, the expiry and a unique code.",
    scene: { photo: IMG("petbiz-hero.webp"), pos: "58% 45%" },
    artifact: (
      <div className="hpCard">
        <p className="hpCardHead">
          <Tag aria-hidden="true" /> Offer claimed
        </p>
        <p className="hpCardRow">
          <span>Business</span>
          <strong>Example Pet Supply</strong>
        </p>
        <p className="hpCardRow">
          <span>Claimed</span>
          <strong>20 Nov 2026</strong>
        </p>
        <p className="hpCardRow">
          <span>Code</span>
          <strong>SPX-EXAMPLE</strong>
        </p>
        <p className="hpCardFine">
          <Check aria-hidden="true" /> Stamped in Biscuit’s PawsPort
        </p>
      </div>
    ),
    node: "business",
    icon: <Store aria-hidden="true" />,
    value: [
      { who: "Guardian", text: "Offers only Certified Shelter Pets get" },
      { who: "Business", text: "New customers who just adopted" },
      { who: "Shelter", text: "Neighbors who reward adoption" },
    ],
  },
  {
    key: "events",
    status: "Planned",
    title: "Invites that bring neighbors together.",
    line: "Accept a partner’s event invite and it is stamped into the PawsPort.",
    scene: { photo: IMG("rave-hero.webp"), pos: "48% 40%" },
    artifact: (
      <div className="hpCard">
        <p className="hpCardHead">
          <CalendarCheck aria-hidden="true" /> Invite accepted
        </p>
        <p className="hpCardText">Example Adoption Day, Saturday 10 a.m.</p>
        <p className="hpCardFine">
          <MapPin aria-hidden="true" /> Example Community Park
        </p>
      </div>
    ),
    node: "events",
    icon: <CalendarCheck aria-hidden="true" />,
    value: [
      { who: "Partners", text: "Fuller events with the right people" },
      { who: "Guardian", text: "Invites that fit their pet" },
      { who: "Shelters", text: "More adoptions at every event" },
    ],
  },
  {
    key: "vet",
    status: "Planned",
    title: "Every vet visit adds to the story.",
    line: "Records arrive from vet partners, and AI for Good turns them into timely reminders.",
    scene: { plate: "vet", hue: "indigo" },
    artifact: (
      <div className="hpCard">
        <p className="hpCardHead">
          <HeartPulse aria-hidden="true" /> From Example Animal Hospital
        </p>
        <p className="hpCardRow">
          <span>Rabies</span>
          <strong>Valid to 12 Mar 2028</strong>
        </p>
        <p className="hpAi">
          <Sparkles aria-hidden="true" /> “Bordetella is due in 3 weeks. Book
          now?”
        </p>
      </div>
    ),
    node: "vet",
    icon: <Stethoscope aria-hidden="true" />,
    value: [
      { who: "Pet", text: "A complete health history" },
      { who: "Guardian", text: "A reminder before a vaccine lapses" },
      { who: "Vets", text: "Fewer missing records" },
    ],
  },
  {
    key: "lost",
    status: "Planned",
    title: "If they are ever lost, they get home faster.",
    line: "A shelter or vet scans the PawsPort code and reaches the Guardian privately.",
    scene: { plate: "map", hue: "blue" },
    artifact: (
      <div className="hpCard is-alert">
        <p className="hpCardHead">
          <BellRing aria-hidden="true" /> Biscuit was found
        </p>
        <p className="hpCardText">
          Scanned at Example Animal Hospital. Her Guardian was told privately.
        </p>
        <p className="hpCardFine">
          <Lock aria-hidden="true" /> No name or phone number shared
        </p>
      </div>
    ),
    node: "finders",
    icon: <MapPin aria-hidden="true" />,
    value: [
      { who: "Finder", text: "No phone number needed" },
      { who: "Guardian", text: "Contact details stay private" },
      { who: "Vet or shelter", text: "Health history at hand" },
    ],
  },
  {
    key: "rehome",
    status: "Planned",
    title: "If a new home is needed, the story continues.",
    line: "The full history passes to the next Guardian through the shelter. No pet starts over.",
    scene: { plate: "path", hue: "violet" },
    artifact: (
      <div className="hpCard">
        <p className="hpCardHead">
          <Route aria-hidden="true" /> Guardianship transfer
        </p>
        <div className="hpTransfer" aria-hidden="true">
          <span className="hpAvatar">G1</span>
          <span className="hpTransferLine" />
          <span className="hpAvatar is-shelter">
            <Building2 />
          </span>
          <span className="hpTransferLine" />
          <span className="hpAvatar is-next">G2</span>
        </div>
        <p className="hpCardText">
          Health, care and journey passed to the next Guardian.
        </p>
      </div>
    ),
    node: "next",
    icon: <Route aria-hidden="true" />,
    value: [
      { who: "Pet", text: "Never starts over" },
      { who: "Next Guardian", text: "The whole story on day one" },
      { who: "Shelter", text: "Faster, safer rehoming" },
    ],
  },
  {
    key: "spread",
    title: "Help us spread the word.",
    line: "Every Stamp is a shelter pet who found a home. The more neighbors who join, the more pets get certified.",
    scene: { plate: "finale" },
    artifact: null,
    icon: <Share2 aria-hidden="true" />,
    value: [
      { who: "You", text: "Share ShelterPawtners with a friend" },
      { who: "Your shelter", text: "Invite them to confirm adoptions" },
      { who: "Local businesses", text: "Invite them to reward adopters" },
    ],
  },
];

const NODES: {
  key: string;
  label: string;
  icon: ReactNode;
  x: number;
  y: number;
}[] = [
  { key: "shelter", label: "Shelter", icon: <Building2 />, x: 50, y: 6 },
  { key: "guardian", label: "Guardian", icon: <UserRound />, x: 83, y: 19 },
  { key: "sitters", label: "Sitters", icon: <Bone />, x: 94, y: 50 },
  { key: "business", label: "Businesses", icon: <Store />, x: 83, y: 81 },
  { key: "events", label: "Events", icon: <CalendarCheck />, x: 50, y: 94 },
  { key: "vet", label: "Vets", icon: <Stethoscope />, x: 17, y: 81 },
  { key: "finders", label: "Finders", icon: <MapPin />, x: 6, y: 50 },
  { key: "next", label: "Next home", icon: <Route />, x: 17, y: 19 },
];

function NetworkGraph({
  lit,
  all = false,
}: {
  lit: Set<string>;
  all?: boolean;
}) {
  const on = (k: string) => all || lit.has(k);
  return (
    <div className={`hpNet ${all ? "is-all" : ""}`} aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        {NODES.map((n) => (
          <line
            key={n.key}
            x1="50"
            y1="50"
            x2={n.x}
            y2={n.y}
            className={on(n.key) ? "is-lit" : ""}
          />
        ))}
        {NODES.map((n, i) => {
          const m = NODES[(i + 1) % NODES.length];
          return (
            <line
              key={`r${n.key}`}
              x1={n.x}
              y1={n.y}
              x2={m.x}
              y2={m.y}
              className={`is-ring ${on(n.key) && on(m.key) ? "is-lit" : ""}`}
            />
          );
        })}
      </svg>
      <span className="hpNetCore" style={{ left: "50%", top: "50%" }}>
        <span className="hpNetBook">
          <img src={MARK_COLOR} alt="" />
        </span>
        <span className="hpNetLabel">PawsPort</span>
      </span>
      {NODES.map((n) => (
        <span
          key={n.key}
          className={`hpNetNode ${on(n.key) ? "is-lit" : ""}`}
          style={{ left: `${n.x}%`, top: `${n.y}%` }}
        >
          <span className="hpNetDot">{n.icon}</span>
          <span className="hpNetLabel">{n.label}</span>
        </span>
      ))}
    </div>
  );
}

function SceneArt({ c }: { c: Chapter }) {
  if (c.scene.photo)
    return (
      <img
        className="hpSceneImg"
        src={c.scene.photo}
        alt=""
        loading="lazy"
        decoding="async"
        style={{ objectPosition: c.scene.pos }}
      />
    );
  const p = c.scene.plate;
  return (
    <div className={`hpScenePlate is-${c.scene.hue ?? "violet"} is-${p}`}>
      {p === "shelter" && <PlateShelter className="hpPlateArt" />}
      {p === "path" && <PlateHomePath className="hpPlateArt is-wide" />}
      {p === "vet" && (
        <span className="hpIconArt">
          <Stethoscope />
          <HeartPulse className="is-small" />
        </span>
      )}
      {p === "map" && (
        <span className="hpMapArt">
          <svg viewBox="0 0 200 160">
            <path d="M10 30 70 14l60 16 60-16v116l-60 16-60-16-60 16Z" />
            <path d="M70 14v116M130 30v116" />
            <path
              className="hpMapRoute"
              d="M28 120c20-30 40-10 58-36s44-6 56-28 30-14 36-20"
            />
          </svg>
          <MapPin className="hpMapPin" />
        </span>
      )}
    </div>
  );
}

export function HomeNetworkStory() {
  const [at, setAt] = useState(0);
  // Entrance motion only after the visitor moves: the first step is fully
  // visible on load (and readable by any check that scans the page then).
  const [moved, setMoved] = useState(false);
  const [shared, setShared] = useState("");
  const startX = useRef<number | null>(null);
  const last = CHAPTERS.length - 1;
  const go = (i: number) => {
    setMoved(true);
    setAt(Math.max(0, Math.min(last, i)));
  };
  const c = CHAPTERS[at];
  const finale = c.key === "spread";
  const lit = new Set(
    CHAPTERS.slice(0, at + 1)
      .map((x) => x.node)
      .filter((x): x is string => Boolean(x)),
  );

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") go(at + 1);
    else if (e.key === "ArrowLeft") go(at - 1);
    else return;
    e.preventDefault();
  };
  // Horizontal swipe on the scene; vertical scrolling stays with the page.
  const onTouchStart = (e: TouchEvent) => {
    startX.current = e.touches[0].clientX;
  };
  const onTouchEnd = (e: TouchEvent) => {
    if (startX.current === null) return;
    const dx = e.changedTouches[0].clientX - startX.current;
    startX.current = null;
    if (Math.abs(dx) > 50) go(at + (dx < 0 ? 1 : -1));
  };
  const share = async () => {
    const url = window.location.origin + base;
    const data = {
      title: "ShelterPawtners",
      text: "Shelter adoption, rewarded. Every Certified Shelter Pet gets a Pet PawsPort.",
      url,
    };
    try {
      if (navigator.share) {
        await navigator.share(data);
      } else {
        await navigator.clipboard.writeText(url);
        setShared("Link copied. Paste it anywhere to share.");
      }
    } catch {
      /* the person closed the share sheet */
    }
  };

  return (
    <section className="hpNetwork" aria-labelledby="hp-network-title">
      <div className="sp-container">
        <div className="hpNetworkHead">
          <h2 id="hp-network-title" className="hvH2">
            The next big thing in your local pet community
          </h2>
          <p className="hvLead">
            Follow one pet’s life. Each step adds to one record, and the network
            around the pet grows. Every feature is marked{" "}
            <StatusChip status="Today" /> or <StatusChip status="Planned" />.
          </p>
        </div>

        <div
          className={`hpStory ${moved ? "is-moved" : ""}`}
          role="region"
          aria-roledescription="carousel"
          aria-label="A pet’s life with a PawsPort"
          onKeyDown={onKey}
        >
          <div
            className="hpStage"
            aria-hidden="true"
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
          >
            <div className="hpRail">
              {CHAPTERS.map((x, i) => (
                <span
                  key={x.key}
                  className={`hpRailDot ${i <= at ? "is-on" : ""}`}
                />
              ))}
              <span
                className="hpRailBook"
                style={{ "--i": at, "--n": last } as CSSProperties}
              />
            </div>
            <div className="hpScenes">
              {CHAPTERS.map((x, i) => (
                <div
                  key={x.key}
                  className={`hpScene ${i === at ? "is-on" : ""}`}
                >
                  <SceneArt c={x} />
                </div>
              ))}
              {c.artifact && (
                <div key={c.key} className="hpArtSlot">
                  <div className="hpArt">{c.artifact}</div>
                </div>
              )}
              {finale && (
                <div className="hpFinaleNet">
                  <NetworkGraph lit={lit} all />
                </div>
              )}
            </div>
          </div>

          <div className="hpChapters">
            <div aria-live="polite">
              {CHAPTERS.map((x, i) => (
                <div
                  key={x.key}
                  role="group"
                  aria-roledescription="slide"
                  aria-label={`${i + 1} of ${CHAPTERS.length}`}
                  className={`hpChapter ${i === at ? "is-on" : ""}`}
                  hidden={i !== at}
                  inert={i !== at}
                >
                  <p className="hpChMeta">
                    <span className="hpChIcon">{x.icon}</span>
                    <span className="hpChNum">
                      {i < last ? `Step ${i + 1}` : "Your turn"}
                    </span>
                    {x.status && <StatusChip status={x.status} />}
                  </p>
                  <h3 className="hpChTitle">{x.title}</h3>
                  <p className="hpChLine">{x.line}</p>
                  <ul className="hpChValue">
                    {x.value.map((v) => (
                      <li key={v.who}>
                        <strong>{v.who}</strong> {v.text}
                      </li>
                    ))}
                  </ul>
                  {x.key === "spread" && (
                    <>
                      <div className="hpCtas">
                        <Button onClick={share}>
                          <Share2 aria-hidden="true" /> Share ShelterPawtners
                        </Button>
                        <Button
                          to="/participate/shelters-and-rescues"
                          variant="secondary"
                        >
                          <Building2 aria-hidden="true" /> Invite your shelter
                        </Button>
                        <Button
                          to="/participate/pet-businesses"
                          variant="secondary"
                        >
                          <Store aria-hidden="true" /> Invite a local business
                        </Button>
                      </div>
                      <p className="hpShared" role="status">
                        {shared}
                      </p>
                    </>
                  )}
                </div>
              ))}
            </div>
            <div className="hpNav">
              <button
                type="button"
                className="hpNavBtn"
                onClick={() => go(at - 1)}
                disabled={at === 0}
                aria-label="Previous step"
              >
                <ChevronLeft aria-hidden="true" />
              </button>
              <span className="hpNavDots">
                {CHAPTERS.map((x, i) => (
                  <button
                    key={x.key}
                    type="button"
                    className={`hpNavDot ${i === at ? "is-on" : ""}`}
                    aria-label={`Go to step ${i + 1}`}
                    aria-current={i === at ? "step" : undefined}
                    onClick={() => go(i)}
                  />
                ))}
              </span>
              <button
                type="button"
                className="hpNavBtn is-next"
                onClick={() => go(at + 1)}
                disabled={at === last}
                aria-label="Next step"
              >
                <ChevronRight aria-hidden="true" />
              </button>
            </div>
          </div>

          <aside className="hpSide" aria-label="Who gains at this step">
            <div key={c.key} className="hpSideValue">
              <p className="hpSideHead">Who gains at this step</p>
              <ul>
                {c.value.map((v, i) => (
                  <li
                    key={v.who}
                    style={{ "--d": `${i * 90}ms` } as CSSProperties}
                  >
                    <span className="hpSideWho">{v.who}</span>
                    <span>{v.text}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="hpSideNet">
              <p className="hpSideHead">The network grows</p>
              <NetworkGraph lit={lit} all={finale} />
              <p className="hpSideCount">
                <Users aria-hidden="true" /> {finale ? NODES.length : lit.size}{" "}
                of {NODES.length} connections around one pet
              </p>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
