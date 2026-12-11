/**
 * LOCAL EXPLORATION ONLY (#556, #398). PawsPort concepts, round 3.
 * Every page renders from one standard PetRecord, so the same template works
 * for a full record and a sparse one (blank fields are hidden).
 * Two editions: the lavender-grey Pet PawsPort (every pet) and the navy
 * Shelter Certified PawsPort (Certified Shelter Pets only).
 * CSS 3D + SVG only: works on iPhone, Android and desktop.
 */
import {
  ArrowRight,
  BellRing,
  Bone,
  Building2,
  CalendarCheck,
  Check,
  HeartPulse,
  House,
  Lock,
  MapPin,
  NotebookPen,
  PawPrint,
  PiggyBank,
  Plus,
  RefreshCw,
  Route,
  Share2,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Store,
  Tag,
  UserRound,
  Users,
  X,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { PlateHomePath, PlateShelter } from "./illustrations";
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import "./pawsport-v2.css";
import "./pawsport-story.css";

const base = import.meta.env.BASE_URL;
const MARK_MONO = `${base}brand/sp/sp-D-mark-currentcolor.svg`;
const MARK_COLOR = `${base}brand/sp/sp-A-mark-on-dark.svg`;
const PHOTO = `${base}images/placeholder/guardian-hero.webp`;

type Edition = "standard" | "certified";
type CoverStyle = "frame" | "spine" | "medallion";

/* ================= The standard PetRecord ================= */

type Offer = {
  business: string;
  benefit: string;
  claimed: string;
  expires?: string;
  code: string;
  redeemed?: string;
  shape: "rect" | "oval" | "oct";
  exclusive?: boolean;
  tilt: number;
};
type EventInvite = {
  title: string;
  when: string;
  where: string;
  host: string;
  code: string;
  state: "invited" | "accepted" | "attended";
  acceptBy?: string;
  accepted?: string;
  attended?: string;
  tilt: number;
};
type JourneyStep = { date: string; title: string; detail: string; source: string; kind: "shelter" | "vet" | "verified" | "guardian" };
type PetRecord = {
  edition: Edition;
  passportNo: string;
  issued: string;
  identity: { name: string; species: string; breed?: string; sex?: string; born?: string; weight?: string; coat?: string; eyes?: string; microchip?: string; photo?: string };
  health: { vet?: string; lastVisit?: string; spayed?: string; vaccines: { name: string; validTo: string; dueSoon?: boolean }[]; allergies?: string; medications?: string; conditions?: string };
  home: { address?: string; guardianContact?: string; emergencyContact?: string };
  care: { goodWith: { dogs?: boolean; cats?: boolean; children?: boolean }; tricks?: string; feeding?: string; exercise?: string; houseTrained?: string; crateTrained?: string; fears?: string; notes?: string };
  guardian: { name?: string; since?: string; coGuardian?: string; contactBy?: string; healthSharedWith?: string; interests?: string; eventInvites?: string; ifRehomed?: string };
  certification?: { issued: string; code: string; shelter: string };
  journey: JourneyStep[];
  offers: Offer[];
  events: EventInvite[];
};

const BISCUIT: PetRecord = {
  edition: "certified",
  passportNo: "SP0001847",
  issued: "8 Nov 2026",
  identity: { name: "Biscuit", species: "Dog", breed: "Weimaraner mix", sex: "Female, spayed", born: "14 Mar 2019", weight: "58 lb", coat: "Silver grey, short", eyes: "Amber", microchip: "•••• 4821", photo: PHOTO },
  health: {
    vet: "Example Animal Hospital",
    lastVisit: "2 Oct 2026",
    spayed: "Yes",
    vaccines: [
      { name: "Rabies", validTo: "12 Mar 2028" },
      { name: "DHPP", validTo: "4 Jun 2027" },
      { name: "Bordetella", validTo: "4 Jan 2027", dueSoon: true },
    ],
    allergies: "Chicken",
    medications: "Fish oil, daily",
    conditions: "Mild hip stiffness",
  },
  home: { address: "123 Example St, Royal Oak, MI", guardianContact: "Hidden. Reached through ShelterPawtners", emergencyContact: "Backup contact on file (private)" },
  care: {
    goodWith: { dogs: true, cats: false, children: true },
    tricks: "Sit, shake, wait at doors, leave it",
    feeding: "2 cups, 7am and 6pm",
    exercise: "3 walks a day",
    houseTrained: "Yes",
    crateTrained: "Yes",
    fears: "Thunder and fireworks",
    notes: "Nervous at drop-off for a few minutes; settles with a treat. Pulls on the lead near squirrels.",
  },
  guardian: {
    name: "Jamie R. (private)",
    since: "8 Nov 2026",
    contactBy: "ShelterPawtners messages",
    healthSharedWith: "Example Animal Hospital, Example Doggy Daycare",
    interests: "Grooming, daycare, food",
    eventInvites: "Yes, near Royal Oak",
    ifRehomed: "Pass her full history to the next Guardian",
  },
  certification: { issued: "8 Nov 2026", code: "SC-4F7A-21Q", shelter: "Example County Animal Shelter" },
  journey: [
    { date: "2 Sep 2026", title: "Shelter intake", detail: "Found as a stray in Royal Oak. Shelter record started.", source: "Example County Animal Shelter", kind: "shelter" },
    { date: "4 Sep 2026", title: "Shelter vet care", detail: "Vaccinated, microchipped and spayed.", source: "Shelter veterinarian", kind: "vet" },
    { date: "8 Nov 2026", title: "Adoption confirmed", detail: "The shelter confirmed the adoption. Shelter Certified Stamp issued.", source: "Shelter and ShelterPawtners", kind: "verified" },
    { date: "8 Nov 2026", title: "Guardianship began", detail: "PawsPort locked to her new Guardian.", source: "ShelterPawtners", kind: "guardian" },
  ],
  offers: [
    { business: "Example Grooming Co.", benefit: "20% off first groom", claimed: "12 Nov 2026", code: "SPX-7KQ4-92", redeemed: "19 Nov 2026", shape: "rect", tilt: -4 },
    { business: "Example Pet Supply", benefit: "Free bag of treats", claimed: "3 Dec 2026", expires: "31 Jan 2027", code: "SPX-M2D8-41", shape: "oval", tilt: 4, exclusive: true },
  ],
  events: [
    { title: "Royal Oak Adoption Day", when: "Sat 13 Dec 2026, 10am", where: "Royal Oak Farmers Market", host: "Example Pet Supply", code: "EVT-4KD2-19", state: "accepted", accepted: "10 Dec 2026", tilt: -3 },
    { title: "Winter Pet Food Drive", when: "Sun 4 Jan 2027, 1pm", where: "Example Doggy Daycare", host: "Example Doggy Daycare", code: "EVT-9PX6-03", state: "invited", acceptBy: "2 Jan 2027", tilt: 3 },
  ],
};

const PEPPER: PetRecord = {
  edition: "standard",
  passportNo: "SP0002210",
  issued: "3 Dec 2026",
  identity: { name: "Pepper", species: "Cat", breed: "Domestic shorthair", born: "About 2022" },
  health: { vaccines: [{ name: "FVRCP", validTo: "1 Oct 2027" }] },
  home: {},
  care: { goodWith: { cats: true }, notes: "Hides under the bed with visitors." },
  guardian: { since: "3 Dec 2026", interests: "Food, toys" },
  journey: [{ date: "3 Dec 2026", title: "PawsPort created", detail: "Added by her Guardian. Not a shelter adoption, so no Stamp.", source: "Guardian", kind: "guardian" }],
  offers: [{ business: "Example Pet Supply", benefit: "10% off cat food", claimed: "5 Dec 2026", expires: "5 Feb 2027", code: "SPX-C3N7-22", shape: "rect", tilt: -3 }],
  events: [{ title: "Royal Oak Adoption Day", when: "Sat 13 Dec 2026, 10am", where: "Royal Oak Farmers Market", host: "Example Pet Supply", code: "EVT-4KD2-77", state: "invited", acceptBy: "12 Dec 2026", tilt: 2 }],
};

/* ================= Hooks ================= */

function useMedia(q: string) {
  const [m, setM] = useState(() => typeof window !== "undefined" && window.matchMedia?.(q).matches === true);
  useEffect(() => {
    const mq = window.matchMedia?.(q);
    const on = () => setM(mq.matches);
    mq?.addEventListener("change", on);
    return () => mq?.removeEventListener("change", on);
  }, [q]);
  return m;
}
const usePhone = () => useMedia("(max-width: 639px)");
const useReducedMotion = () => useMedia("(prefers-reduced-motion: reduce)");

/* ================= Marks ================= */

/** Generic dog + cat print for the Pet PawsPort. Not our logo. */
export function PetPrintsEmblem({ className = "" }: { className?: string }) {
  return (
    <svg className={`v2Prints ${className}`} viewBox="0 0 132 104" aria-hidden="true">
      <g>
        <path d="M44 56c-12.5 0-21 12.6-19 22 1.7 8 9.6 9.8 19 7.6 9.4 2.2 17.3.4 19-7.6 2-9.4-6.5-22-19-22Z" />
        <ellipse cx="22" cy="46" rx="7.2" ry="9.4" transform="rotate(-24 22 46)" />
        <ellipse cx="35" cy="31" rx="7.6" ry="10" transform="rotate(-8 35 31)" />
        <ellipse cx="53" cy="31" rx="7.6" ry="10" transform="rotate(8 53 31)" />
        <ellipse cx="66" cy="46" rx="7.2" ry="9.4" transform="rotate(24 66 46)" />
      </g>
      <g transform="translate(96 40)">
        <path d="M0 4c-9 0-15.5 8.4-13.6 14.4 1.3 4.2 5.7 4.4 8.4 6 1.8 1.4 3.5 1.9 5.2 1.9s3.4-.5 5.2-1.9c2.7-1.6 7.1-1.8 8.4-6C15.5 12.4 9 4 0 4Z" />
        <ellipse cx="-14.5" cy="-7" rx="4.6" ry="5.6" />
        <ellipse cx="-5.6" cy="-14.5" rx="4.6" ry="5.8" />
        <ellipse cx="5.6" cy="-14.5" rx="4.6" ry="5.8" />
        <ellipse cx="14.5" cy="-7" rx="4.6" ry="5.6" />
      </g>
    </svg>
  );
}
function MonoMark({ className = "" }: { className?: string }) {
  return <span className={`v2MonoMark ${className}`} aria-hidden="true" />;
}
function Chip() {
  return <span className="v2Chip" aria-hidden="true" />;
}

/* ================= Covers ================= */

function StandardCover({ style }: { style: CoverStyle }) {
  return (
    <div className={`v2Cover is-standard is-${style}`}>
      {style === "spine" && <span className="v2SpineBand" aria-hidden="true" />}
      {style === "frame" && <span className="v2Frame" aria-hidden="true" />}
      <div className="v2CoverBody">
        {style === "medallion" ? (
          <span className="v2Medallion">
            <PetPrintsEmblem />
          </span>
        ) : (
          <PetPrintsEmblem className="v2CoverPrints" />
        )}
        <span className="v2StdTitle">
          <span>Pet</span> PawsPort
        </span>
        <Chip />
      </div>
      <span className="v2CornerLogo">
        <MonoMark />
        ShelterPawtners
      </span>
    </div>
  );
}

function CertifiedCover({ style }: { style: CoverStyle }) {
  return (
    <div className={`v2Cover is-certified is-${style}`}>
      {style === "spine" && <span className="v2SpineBand" aria-hidden="true" />}
      {style === "frame" && <span className="v2Frame" aria-hidden="true" />}
      <div className="v2CoverBody">
        {style !== "spine" && (
          <span className="v2BigWords">
            <span>Shelter</span>
            <span>Certified</span>
          </span>
        )}
        {style === "medallion" ? (
          <span className="v2Medallion">
            <img src={MARK_COLOR} alt="" />
          </span>
        ) : (
          <img className="v2CoverLogo" src={MARK_COLOR} alt="" />
        )}
        <span className="v2CertTitle">PawsPort</span>
        {style === "spine" && (
          <span className="v2BigWords is-bottom">
            <span>Shelter</span>
            <span>Certified</span>
          </span>
        )}
        <span className="v2Issuer">
          <Chip /> ShelterPawtners
        </span>
      </div>
    </div>
  );
}

/* ================= Page template ================= */

function wave(w: number, h: number, lines: number, amp: number, f: number) {
  let d = "";
  for (let i = 0; i < lines; i++) {
    const y0 = (h * (i + 0.5)) / lines;
    d += `M0 ${y0.toFixed(1)}`;
    for (let x = 5; x <= w; x += 5) d += ` L${x} ${(y0 + amp * Math.sin(x * f + i * 0.5) + amp * 0.4 * Math.sin(x * f * 2.6 + i)).toFixed(1)}`;
  }
  return d;
}
const WAVES = wave(400, 570, 40, 4.5, 0.034);

function PageShell({ r, num, title, icon, children, className = "" }: { r: PetRecord; num?: number; title: string; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`v2Page is-${r.edition} ${className}`}>
      <svg className="v2Guilloche" viewBox="0 0 400 570" preserveAspectRatio="none" aria-hidden="true">
        <path d={WAVES} />
      </svg>
      <span className="v2Watermark" aria-hidden="true">
        {r.edition === "certified" ? <MonoMark /> : <PetPrintsEmblem />}
      </span>
      <span className="v2Perf" aria-hidden="true">
        {r.passportNo}
      </span>
      <div className="v2PageHead">
        <span className="v2PageTitle">
          {icon}
          {title}
        </span>
        <span className="v2PageNo">No. {r.passportNo}</span>
      </div>
      <div className="v2PageBody">{children}</div>
      {num !== undefined && <span className="v2Folio">{num}</span>}
      <span className="v2ExampleTag">Example</span>
    </div>
  );
}

/** A field that hides itself when the record has no value. */
function F({ k, v, wide = false }: { k: string; v?: ReactNode; wide?: boolean }) {
  if (v === undefined || v === null || v === "") return null;
  return (
    <div className={`v2F ${wide ? "is-wide" : ""}`}>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}
function Empty({ children = "Nothing added yet." }: { children?: ReactNode }) {
  return <p className="v2Empty">{children}</p>;
}
function Private({ children }: { children: ReactNode }) {
  return (
    <p className="v2Private">
      <Lock aria-hidden="true" /> {children}
    </p>
  );
}
/** Small value and technology signals along the foot of a page. */
function Signals({ items }: { items: { icon: ReactNode; text: string; planned?: boolean }[] }) {
  return (
    <p className="v2Signals">
      {items.map((it) => (
        <span key={it.text} className={`v2Signal ${it.planned ? "is-planned" : ""}`}>
          {it.icon}
          {it.text}
          {it.planned && <em>Planned</em>}
        </span>
      ))}
    </p>
  );
}
function Good({ yes, children }: { yes: boolean; children: ReactNode }) {
  return (
    <span className={`v2Good ${yes ? "is-yes" : "is-no"}`}>
      {yes ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}
      {children}
      <span className="v2Sr">{yes ? " yes" : " no"}</span>
    </span>
  );
}

/* ================= Pages ================= */

/** Inside front cover: the identity data page, like a real passport. */
function IdentityPage({ r }: { r: PetRecord }) {
  const id = r.identity;
  const mrz1 = `PP<SPW<${id.name.toUpperCase()}<<${id.species.toUpperCase()}<${r.edition === "certified" ? "SHELTER<CERTIFIED" : "PET"}`.padEnd(44, "<").slice(0, 44);
  const mrz2 = `${r.passportNo}<MI<${r.issued.replace(/\D/g, "").slice(-6)}<<<<<<<<<<<<<<<<<<<<<<<<<<<<04`.slice(0, 44);
  return (
    <div className={`v2Identity is-${r.edition}`}>
      <div className="v2IdHead">
        {r.edition === "certified" ? <img src={MARK_COLOR} alt="" className="v2IdLogo" /> : <PetPrintsEmblem className="v2IdPrints" />}
        <div>
          <p className="v2IdEdition">{r.edition === "certified" ? "Shelter Certified PawsPort" : "Pet PawsPort"}</p>
          <p className="v2IdIssuer">Issued by ShelterPawtners · {r.issued}</p>
        </div>
      </div>
      <div className="v2IdGrid">
        {id.photo ? (
          <img className="v2Photo" src={id.photo} alt={`${id.name}, a ${id.species.toLowerCase()}`} />
        ) : (
          <span className="v2PhotoEmpty">
            <PetPrintsEmblem />
            <span>Add a photo</span>
          </span>
        )}
        <dl className="v2Fields">
          <F k="Name" v={<span className="v2PetName">{id.name}</span>} />
          <F k="Species" v={id.species} />
          <F k="Breed" v={id.breed} />
          <F k="Sex" v={id.sex} />
          <F k="Born" v={id.born} />
          <F k="Weight" v={id.weight} />
        </dl>
      </div>
      <dl className="v2Fields is-3">
        <F k="Coat" v={id.coat} />
        <F k="Eyes" v={id.eyes} />
        <F k="Microchip" v={id.microchip} />
        <F k="PawsPort No." v={r.passportNo} />
      </dl>
      <p className="v2Mrz" aria-hidden="true">
        <span>{mrz1}</span>
        <span>{mrz2}</span>
      </p>
      <span className="v2ExampleTag">Example</span>
    </div>
  );
}

function HealthPage({ r, num }: { r: PetRecord; num: number }) {
  const h = r.health;
  return (
    <PageShell r={r} num={num} title="Health and vet" icon={<HeartPulse aria-hidden="true" />}>
      <Private>Private. Shared only with the businesses you choose.</Private>
      <dl className="v2Fields is-2">
        <F k="Veterinarian" v={h.vet} wide />
        <F k="Last visit" v={h.lastVisit} />
        <F k="Spayed or neutered" v={h.spayed} />
      </dl>
      {h.vaccines.length > 0 && (
        <div className="v2Block">
          <p className="v2Label">Vaccinations</p>
          <table className="v2Table">
            <tbody>
              {h.vaccines.map((v) => (
                <tr key={v.name}>
                  <th scope="row">{v.name}</th>
                  <td>
                    Valid to {v.validTo} {v.dueSoon && <span className="v2Due">Due soon</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <dl className="v2Fields is-2">
        <F k="Allergies" v={h.allergies} />
        <F k="Medications" v={h.medications} />
        <F k="Conditions" v={h.conditions} wide />
      </dl>
      {!h.vet && !h.allergies && !h.medications && <Empty>Add a vet, allergies or medications when you have them.</Empty>}
      <Signals items={[{ icon: <RefreshCw aria-hidden="true" />, text: "Vet sync", planned: true }, { icon: <Sparkles aria-hidden="true" />, text: "AI for Good reminders", planned: true }]} />
    </PageShell>
  );
}

/** A finder code: an illustration of a scannable PawsPort code, not a real one. */
function FinderCode({ seed }: { seed: string }) {
  const n = 21;
  let s = [...seed].reduce((a, c) => a + c.charCodeAt(0), 7);
  const rand = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const cells: ReactNode[] = [];
  const finder = (x: number, y: number) => x < 7 && y < 7 ? true : x >= n - 7 && y < 7 ? true : x < 7 && y >= n - 7;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (finder(x, y)) continue;
      if (rand() > 0.52) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />);
    }
  const F7 = ({ x, y }: { x: number; y: number }) => (
    <g transform={`translate(${x} ${y})`}>
      <rect width="7" height="7" />
      <rect x="1" y="1" width="5" height="5" fill="#fff" />
      <rect x="2" y="2" width="3" height="3" />
    </g>
  );
  return (
    <svg className="v2Qr" viewBox="-1 -1 23 23" aria-hidden="true">
      <rect x="-1" y="-1" width="23" height="23" fill="#fff" />
      {cells}
      <F7 x={0} y={0} />
      <F7 x={14} y={0} />
      <F7 x={0} y={14} />
    </svg>
  );
}

function HomePage({ r, num }: { r: PetRecord; num: number }) {
  const h = r.home;
  const any = h.address || h.guardianContact || h.emergencyContact;
  return (
    <PageShell r={r} num={num} title="Home and contact" icon={<House aria-hidden="true" />}>
      <Private>Private. You decide who sees each line.</Private>
      {any ? (
        <dl className="v2Fields is-2">
          <F k="Home address" v={h.address} wide />
          <F k="Guardian contact" v={h.guardianContact} wide />
          <F k="Emergency contact" v={h.emergencyContact} wide />
        </dl>
      ) : (
        <Empty>No address or contact added. Finders can still reach the Guardian through the code below.</Empty>
      )}
      <div className="v2Found">
        <FinderCode seed={r.passportNo} />
        <div>
          <p className="v2Label">If {r.identity.name} is found</p>
          <p className="v2Text">Scan this code to reach the Guardian through ShelterPawtners. Their name and phone number stay private.</p>
          <span className="v2Planned">Planned</span>
        </div>
      </div>
    </PageShell>
  );
}

function CarePage({ r, num }: { r: PetRecord; num: number }) {
  const c = r.care;
  const gw = c.goodWith;
  const hasGood = gw.dogs !== undefined || gw.cats !== undefined || gw.children !== undefined;
  return (
    <PageShell r={r} num={num} title="Care and daily routine" icon={<Bone aria-hidden="true" />}>
      {hasGood && (
        <div className="v2Block">
          <p className="v2Label">Good with</p>
          <p className="v2Goods">
            {gw.dogs !== undefined && <Good yes={gw.dogs}>Dogs</Good>}
            {gw.cats !== undefined && <Good yes={gw.cats}>Cats</Good>}
            {gw.children !== undefined && <Good yes={gw.children}>Children</Good>}
          </p>
        </div>
      )}
      <dl className="v2Fields is-2">
        <F k="Known tricks" v={c.tricks} wide />
        <F k="Feeding" v={c.feeding} />
        <F k="Exercise" v={c.exercise} />
        <F k="House trained" v={c.houseTrained} />
        <F k="Crate trained" v={c.crateTrained} />
        <F k="Fears and triggers" v={c.fears} wide />
      </dl>
      {c.notes && (
        <div className="v2Block v2Callout">
          <p className="v2Label">For daycare, boarding and sitters</p>
          <p className="v2Text">{c.notes}</p>
        </div>
      )}
      <Signals items={[{ icon: <Users aria-hidden="true" />, text: "Share with a sitter in one tap" }]} />
    </PageShell>
  );
}

function GuardianPage({ r, num }: { r: PetRecord; num: number }) {
  const g = r.guardian;
  return (
    <PageShell r={r} num={num} title="Guardian and preferences" icon={<UserRound aria-hidden="true" />}>
      <dl className="v2Fields is-2">
        <F k="Guardian" v={g.name} />
        <F k="Guardian since" v={g.since} />
        <F k="Co-Guardian" v={g.coGuardian} />
        <F k="Contact by" v={g.contactBy} />
        <F k="Health page shared with" v={g.healthSharedWith} wide />
        <F k="Offer interests" v={g.interests} />
        <F k="Event invites" v={g.eventInvites} />
        <F k="If a new home is ever needed" v={g.ifRehomed} wide />
      </dl>
      {!g.name && !g.contactBy && <Empty>The Guardian can add preferences for offers, events and sharing.</Empty>}
      <Signals items={[{ icon: <Lock aria-hidden="true" />, text: "You control every share" }]} />
      <div className="v2Sign">
        <svg viewBox="0 0 160 40" aria-hidden="true">
          <path d="M6 28c10-14 18-20 22-14s-6 16 2 12 14-18 20-14-4 14 4 12 10-10 16-8 2 8 8 6 12-6 20-4 16 2 26-2" />
        </svg>
        <span>Guardian signature</span>
      </div>
    </PageShell>
  );
}

function CertificationPage({ r, num, press = false }: { r: PetRecord; num: number; press?: boolean }) {
  const c = r.certification!;
  return (
    <PageShell r={r} num={num} title="Shelter certification" icon={<ShieldCheck aria-hidden="true" />} className="is-cert">
      <div className={`v2StampSlot ${press ? "v2Press" : ""}`}>
        <ShelterCertifiedStamp issued={c.issued} code={c.code} />
      </div>
      <dl className="v2Fields is-2 v2CertFacts">
        <F k="Issued" v={c.issued} />
        <F k="Code" v={c.code} />
        <F k="Shelter" v={c.shelter} wide />
      </dl>
      <p className="v2Note">Issued only after the shelter confirmed this adoption. Unlocks offers only Certified Shelter Pets receive.</p>
    </PageShell>
  );
}

function JourneyPage({ r, num }: { r: PetRecord; num: number }) {
  return (
    <PageShell r={r} num={num} title="Pet journey" icon={<Route aria-hidden="true" />}>
      <ol className="v2Journey">
        {r.journey.map((j, i) => (
          <li key={i} className={`is-${j.kind}`}>
            <span className="v2JDot" aria-hidden="true">
              {j.kind === "verified" ? <ShieldCheck /> : j.kind === "guardian" ? <PawPrint /> : null}
            </span>
            <p className="v2JDate">{j.date}</p>
            <p className="v2JTitle">{j.title}</p>
            <p className="v2JText">{j.detail}</p>
            <p className="v2JSource">Source: {j.source}</p>
          </li>
        ))}
      </ol>
      <p className="v2Lock">
        <Lock aria-hidden="true" />
        Guardianship is locked to the current Guardian. If {r.identity.name} ever needs a new home, this history moves to the next Guardian too.
      </p>
    </PageShell>
  );
}

function OffersPage({ r, num }: { r: PetRecord; num: number }) {
  return (
    <PageShell r={r} num={num} title="Offers" icon={<Tag aria-hidden="true" />}>
      <div className="v2Offers">
        {r.offers.map((o) => (
          <OfferStamp key={o.code} o={o} href={`/pets/${r.passportNo}/offers/${o.code}`} />
        ))}
      </div>
      <p className="v2Tally">
        <PiggyBank aria-hidden="true" />
        {r.offers.length} claimed · {r.offers.filter((o) => o.redeemed).length} redeemed · {r.offers.filter((o) => !o.redeemed).length} active
      </p>
      <p className="v2Note">Tap a stamp to open that claim and its code. Savings are recorded when the business confirms.</p>
    </PageShell>
  );
}

function EventsPage({ r, num }: { r: PetRecord; num: number }) {
  const [events, setEvents] = useState(r.events);
  return (
    <PageShell r={r} num={num} title="Event invites" icon={<CalendarCheck aria-hidden="true" />}>
      <div className="v2Events">
        {events.map((e, i) => (
          <div key={e.code} className="v2EventWrap">
            <EventStamp e={e} href={`/pets/${r.passportNo}/events/${e.code}`} />
            {e.state === "invited" && (
              <button
                type="button"
                className="v2Accept"
                onClick={(ev) => {
                  ev.stopPropagation();
                  setEvents((list) => list.map((x, j) => (j === i ? { ...x, state: "accepted", accepted: "11 Dec 2026" } : x)));
                }}
              >
                Accept invite
              </button>
            )}
          </div>
        ))}
      </div>
      <p className="v2Note">Accepted invites are stamped with the date and a code. Partners see who is coming, not who you are.</p>
    </PageShell>
  );
}

function NextPage({ r, num }: { r: PetRecord; num: number }) {
  return (
    <PageShell r={r} num={num} title="Next page" icon={<Plus aria-hidden="true" />}>
      <div className="v2More">
        <span className="v2MorePlus">
          <Plus aria-hidden="true" />
        </span>
        <p>New pages are added automatically as {r.identity.name}’s story grows. A PawsPort never runs out of pages.</p>
      </div>
    </PageShell>
  );
}

function NotesPage({ r, num }: { r: PetRecord; num: number }) {
  return (
    <PageShell r={r} num={num} title="Notes" icon={<NotebookPen aria-hidden="true" />} className="is-notes">
      <Empty>No notes yet.</Empty>
    </PageShell>
  );
}

/* ================= Stamps ================= */

function InkFilter({ id }: { id: string }) {
  return (
    <filter id={id} x="-6%" y="-6%" width="112%" height="112%">
      <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="5" result="n" />
      <feDisplacementMap in="SourceGraphic" in2="n" scale="1.1" result="r" />
      <feTurbulence type="fractalNoise" baseFrequency="1.8" numOctaves="1" seed="12" result="s" />
      <feColorMatrix in="s" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.8 2.55" result="m" />
      <feComposite in="r" in2="m" operator="in" />
    </filter>
  );
}

export function ShelterCertifiedStamp({ issued, code, className = "" }: { issued: string; code: string; className?: string }) {
  const id = useId().replace(/:/g, "");
  const d = issued.toUpperCase().replace(/^(\d) /, "0$1 ");
  return (
    <span className={`v2CertStamp ${className}`} role="img" aria-label={`Shelter Certified Stamp, issued by ShelterPawtners on ${issued}, code ${code}`}>
      <svg viewBox="0 0 220 220" aria-hidden="true">
        <defs>
          <InkFilter id={`i${id}`} />
          <path id={`t${id}`} d="M 32 110 A 78 78 0 0 1 188 110" />
          <path id={`b${id}`} d="M 24 110 A 86 86 0 0 0 196 110" />
          <mask id={`m${id}`} style={{ maskType: "alpha" } as CSSProperties}>
            <image href={MARK_MONO} x="72" y="64" width="76" height="64" />
          </mask>
        </defs>
        <g filter={`url(#i${id})`}>
          <circle cx="110" cy="110" r="104" fill="none" stroke="currentColor" strokeWidth="6" />
          <circle cx="110" cy="110" r="95" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <circle cx="110" cy="110" r="62" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <text className="v2CsArc">
            <textPath href={`#t${id}`} startOffset="50%" textAnchor="middle">
              SHELTER CERTIFIED
            </textPath>
          </text>
          <text className="v2CsArc is-small">
            <textPath href={`#b${id}`} startOffset="50%" textAnchor="middle">
              SHELTERPAWTNERS
            </textPath>
          </text>
          <rect x="72" y="64" width="76" height="64" fill="currentColor" mask={`url(#m${id})`} />
          <text x="110" y="143" textAnchor="middle" className="v2CsDate">
            {d}
          </text>
          <text x="110" y="155" textAnchor="middle" className="v2CsCode">
            {code}
          </text>
          <circle cx="24" cy="110" r="3.5" fill="currentColor" />
          <circle cx="196" cy="110" r="3.5" fill="currentColor" />
        </g>
      </svg>
    </span>
  );
}

function OfferStamp({ o, href }: { o: Offer; href?: string }) {
  const id = useId().replace(/:/g, "");
  const shape =
    o.shape === "oval" ? (
      <>
        <ellipse cx="120" cy="80" rx="114" ry="74" fill="none" stroke="currentColor" strokeWidth="4.5" />
        <ellipse cx="120" cy="80" rx="106" ry="66" fill="none" stroke="currentColor" strokeWidth="1.4" />
      </>
    ) : o.shape === "oct" ? (
      <>
        <path d="M30 4H210L236 30V130L210 156H30L4 130V30Z" fill="none" stroke="currentColor" strokeWidth="4.5" />
        <path d="M34 12H206L228 34V126L206 148H34L12 126V34Z" fill="none" stroke="currentColor" strokeWidth="1.4" />
      </>
    ) : (
      <>
        <rect x="4" y="4" width="232" height="152" rx="14" fill="none" stroke="currentColor" strokeWidth="4.5" />
        <rect x="12" y="12" width="216" height="136" rx="9" fill="none" stroke="currentColor" strokeWidth="1.4" />
      </>
    );
  const label = `${o.business}: ${o.benefit}. Claimed ${o.claimed}. ${o.expires ? `Expires ${o.expires}.` : "No expiry date."} Code ${o.code}.${o.redeemed ? ` Redeemed ${o.redeemed}.` : ""}`;
  return (
    <StampLink href={href} label={`Open claimed offer. ${label}`}>
    <span className={`v2Offer ${o.redeemed ? "is-redeemed" : "is-claimed"}`} style={{ "--tilt": `${o.tilt}deg` } as CSSProperties} role={href ? undefined : "img"} aria-label={href ? undefined : label}>
      <svg viewBox="0 0 240 160" aria-hidden="true">
        <defs>
          <InkFilter id={`o${id}`} />
        </defs>
        <g filter={`url(#o${id})`}>
          {shape}
          {o.exclusive && (
            <text x="120" y="30" textAnchor="middle" className="v2OsTiny">
              ★ CERTIFIED EXCLUSIVE ★
            </text>
          )}
          <text x="120" y={o.exclusive ? 52 : 44} textAnchor="middle" className="v2OsName">
            {o.business.toUpperCase()}
          </text>
          <text x="120" y={o.exclusive ? 74 : 68} textAnchor="middle" className="v2OsBenefit">
            {o.benefit}
          </text>
          <text x="120" y="98" textAnchor="middle" className="v2OsLine">
            CLAIMED {o.claimed.toUpperCase()}
          </text>
          <text x="120" y="114" textAnchor="middle" className="v2OsLine">
            {o.expires ? `EXPIRES ${o.expires.toUpperCase()}` : "NO EXPIRY DATE"}
          </text>
          <text x="120" y="134" textAnchor="middle" className="v2OsCode">
            {o.code}
          </text>
        </g>
        {o.redeemed && (
          <g filter={`url(#o${id})`} className="v2OsRedeemed" transform="translate(118 96) scale(0.6) rotate(-12 120 80)">
            <rect x="38" y="62" width="164" height="34" rx="4" fill="none" stroke="currentColor" strokeWidth="3" />
            <text x="120" y="85" textAnchor="middle">
              REDEEMED {o.redeemed.toUpperCase()}
            </text>
          </g>
        )}
      </svg>
    </span>
    </StampLink>
  );
}

/** Event invite: a ticket with a tear-off stub, stamped when accepted. */
function EventStamp({ e, href }: { e: EventInvite; href?: string }) {
  const id = useId().replace(/:/g, "");
  const status = e.state === "invited" ? `Accept by ${e.acceptBy}` : e.state === "accepted" ? `Accepted ${e.accepted}` : `Attended ${e.attended}`;
  return (
    <StampLink href={href} label={`Open event invite: ${e.title}, ${e.when}. ${status}. Code ${e.code}.`}>
    <span className={`v2Event is-${e.state}`} style={{ "--tilt": `${e.tilt}deg` } as CSSProperties} role={href ? undefined : "img"} aria-label={href ? undefined : `Event invite: ${e.title}, ${e.when}, ${e.where}, hosted by ${e.host}. ${status}. Code ${e.code}.`}>
      <svg viewBox="0 0 260 120" aria-hidden="true">
        <defs>
          <InkFilter id={`e${id}`} />
        </defs>
        <g filter={e.state === "invited" ? undefined : `url(#e${id})`}>
          <path
            className="v2EvShape"
            d="M10 4H250a6 6 0 0 1 6 6V48a12 12 0 0 0 0 24V110a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6V72a12 12 0 0 0 0-24V10a6 6 0 0 1 6-6Z"
          />
          <line x1="196" y1="10" x2="196" y2="110" className="v2EvPerf" />
          <text x="18" y="24" className="v2EvTiny">EVENT INVITE</text>
          <text x="18" y="44" className="v2EvTitle">{e.title}</text>
          <text x="18" y="62" className="v2EvLine">{e.when}</text>
          <text x="18" y="77" className="v2EvLine">{e.where}</text>
          <text x="18" y="92" className="v2EvLine is-host">Hosted by {e.host}</text>
          <text x="18" y="109" className="v2EvCode">{e.code}</text>
          {e.state === "invited" && (
            <text x="226" y="62" textAnchor="middle" className="v2EvStub" transform="rotate(-90 226 62)">
              INVITED
            </text>
          )}
        </g>
        {e.state !== "invited" && (
          <g filter={`url(#e${id})`} className="v2EvMark" transform="translate(226 60) rotate(-84)">
            <rect x="-52" y="-16" width="104" height="30" rx="4" />
            <text x="0" y="-2" textAnchor="middle" className="v2EvMarkTop">
              {e.state === "accepted" ? "ACCEPTED" : "ATTENDED"}
            </text>
            <text x="0" y="9" textAnchor="middle" className="v2EvMarkDate">
              {(e.state === "accepted" ? e.accepted : e.attended)?.toUpperCase()}
            </text>
          </g>
        )}
      </svg>
    </span>
    </StampLink>
  );
}

/** Every stamp links to its claim (or invite) for this pet and code. */
function StampLink({ href, label, children }: { href?: string; label: string; children: ReactNode }) {
  if (!href) return <>{children}</>;
  return (
    <a
      className="v2StampLink"
      href={href}
      aria-label={label}
      onClick={(ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        window.dispatchEvent(new CustomEvent("pp-demo-link", { detail: href }));
      }}
    >
      {children}
    </a>
  );
}

/* ================= The book ================= */

type Leaf = { front: ReactNode; back: ReactNode };
type Sect = { key: string; label: string; node: ReactNode };

function sectionsFor(r: PetRecord, style: CoverStyle, press = false) {
  const seq: Omit<Sect, "node">[] = [
    { key: "health", label: "Health" },
    { key: "home", label: "Home" },
    { key: "care", label: "Care" },
    { key: "guardian", label: "Guardian" },
    ...(r.certification ? [{ key: "cert", label: "Certified" }] : []),
    { key: "journey", label: "Journey" },
    { key: "offers", label: "Offers" },
    { key: "events", label: "Events" },
    { key: "next", label: "More pages" },
  ];
  const render = (key: string, num: number): ReactNode => {
    switch (key) {
      case "health":
        return <HealthPage r={r} num={num} />;
      case "home":
        return <HomePage r={r} num={num} />;
      case "care":
        return <CarePage r={r} num={num} />;
      case "guardian":
        return <GuardianPage r={r} num={num} />;
      case "cert":
        return <CertificationPage r={r} num={num} press={press} />;
      case "journey":
        return <JourneyPage r={r} num={num} />;
      case "offers":
        return <OffersPage r={r} num={num} />;
      case "events":
        return <EventsPage r={r} num={num} />;
      default:
        return <NextPage r={r} num={num} />;
    }
  };
  const pages: Sect[] = seq.map((s, i) => ({ ...s, node: render(s.key, i + 1) }));
  const leaves: Leaf[] = [{ front: r.edition === "certified" ? <CertifiedCover style={style} /> : <StandardCover style={style} />, back: <IdentityPage r={r} /> }];
  for (let i = 0; i + 1 < pages.length; i += 2) leaves.push({ front: pages[i].node, back: pages[i + 1].node });
  const basePage = pages.length % 2 === 1 ? pages[pages.length - 1].node : <NotesPage r={r} num={pages.length + 1} />;
  // where each section sits: page k -> spread floor((k+1)/2)+1, odd k on the left
  const tabs = [{ key: "identity", label: "Identity", spread: 1, side: "L" as const }, ...pages.map((p, k) => ({ key: p.key, label: p.label, spread: Math.floor((k + 1) / 2) + 1, side: (k % 2 === 1 ? "L" : "R") as "L" | "R" }))];
  return { leaves, basePage, tabs };
}

function Book3D({
  edition,
  leaves,
  basePage,
  page,
  onClick,
  size = "md",
  focus = "C",
  className = "",
}: {
  edition: Edition;
  leaves: Leaf[];
  basePage: ReactNode;
  page: number;
  onClick?: () => void;
  size?: "sm" | "md" | "lg";
  focus?: "L" | "R" | "C";
  className?: string;
}) {
  const n = leaves.length;
  const phone = usePhone();
  const [zoom, setZoom] = useState<{ node: ReactNode; side: "front" | "back" } | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!zoom) return;
    closeRef.current?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setZoom(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoom]);
  // Phones: tapping an open page shows it full width. Links and buttons on the page still work.
  const zoomTo = (node: ReactNode, side: "front" | "back") => (e: ReactMouseEvent) => {
    if (!phone || page === 0 || (e.target as HTMLElement).closest("a, button")) return;
    e.stopPropagation();
    setZoom({ node, side });
  };
  return (
    <div className={`v2Viewport is-focus-${page > 0 ? focus : "C"}`}>
      {zoom && (
        <div className="v2Zoom" role="dialog" aria-modal="true" aria-label="Page, full width" onClick={() => setZoom(null)}>
          <div className={`v2Stage is-${edition} v2ZoomBox`} onClick={(e) => e.stopPropagation()}>
            <div className={`v2Face is-${zoom.side}`}>{zoom.node}</div>
          </div>
          <button ref={closeRef} type="button" className="v2ZoomClose" onClick={() => setZoom(null)}>
            <X aria-hidden="true" /> Close
          </button>
        </div>
      )}
      <div className={`v2Stage is-${size} is-${edition} ${page > 0 ? "is-open" : ""} ${className}`} data-page={page}>
        <div className="v2Book" onClick={onClick}>
          <span className="v2FloorShadow" aria-hidden="true" />
          <span className="v2BackBoard" aria-hidden="true" />
          <span className="v2Spine" aria-hidden="true" />
          <span className="v2Edge is-fore" aria-hidden="true" />
          <span className="v2Edge is-foot" aria-hidden="true" />
          <span className="v2Edge is-head" aria-hidden="true" />
          <div className="v2Leaf is-base" inert={page !== n} onClick={zoomTo(basePage, "front")} style={{ "--lt": `translateZ(${-(n + 1) * 0.7}px)` } as CSSProperties}>
            {basePage}
          </div>
          {leaves.map((l, i) => {
            const turned = page > i;
            const z = turned ? `rotateY(${-(179.4 - i * 0.5)}deg) translateZ(${-(i + 1) * 0.7}px)` : `translateZ(${i === 0 ? 1.2 : -(i * 0.7)}px)`;
            return (
              <div key={i} className={`v2Leaf ${i === 0 ? "is-cover" : ""} ${turned ? "is-turned" : ""}`} style={{ "--lt": z, zIndex: turned ? i + 1 : n - i + 1 } as CSSProperties}>
                <div className="v2Face is-front" inert={turned || page !== i} onClick={i > 0 ? zoomTo(l.front, "front") : undefined}>
                  {l.front}
                </div>
                <div className="v2Face is-back" inert={!turned || page !== i + 1} onClick={zoomTo(l.back, "back")}>
                  {l.back}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ================= Sections ================= */

const STYLES: { id: CoverStyle; name: string; why: string }[] = [
  { id: "medallion", name: "C · Logo medallion (chosen)", why: "Our logo alone in a gradient ring. SHELTER CERTIFIED in big letters at the top." },
  { id: "frame", name: "A · Gradient frame", why: "Our gradient frames the navy cover like a security border. SHELTER CERTIFIED across the top, our logo large in the centre. The Pet PawsPort gets a quiet silver hairline." },
];

function CoverPair({ style }: { style: CoverStyle }) {
  const [s, setS] = useState(0);
  const [c, setC] = useState(0);
  const std = sectionsFor(PEPPER, style);
  const cert = sectionsFor(BISCUIT, style);
  return (
    <div className="v2Pair">
      <figure>
        <Book3D edition="standard" size="sm" leaves={std.leaves} basePage={std.basePage} page={s} onClick={() => setS(s ? 0 : 1)} />
        <figcaption>
          <strong>Pet PawsPort</strong> for every pet
        </figcaption>
        <button type="button" className="v2Btn" aria-pressed={s > 0} onClick={() => setS(s ? 0 : 1)}>
          {s ? "Close" : "Open"} Pet PawsPort
        </button>
      </figure>
      <figure>
        <Book3D edition="certified" size="sm" leaves={cert.leaves} basePage={cert.basePage} page={c} onClick={() => setC(c ? 0 : 1)} />
        <figcaption>
          <strong>Shelter Certified PawsPort</strong> for Certified Shelter Pets only
        </figcaption>
        <button type="button" className="v2Btn" aria-pressed={c > 0} onClick={() => setC(c ? 0 : 1)}>
          {c ? "Close" : "Open"} Shelter Certified PawsPort
        </button>
      </figure>
    </div>
  );
}

function WorkingBook() {
  const [pet, setPet] = useState<"biscuit" | "pepper">("biscuit");
  const [page, setPage] = useState(0);
  const [active, setActive] = useState("identity");
  const phone = usePhone();
  const r = pet === "biscuit" ? BISCUIT : PEPPER;
  const data = sectionsFor(r, "medallion");
  const tab = data.tabs.find((t) => t.key === active);
  return (
    <div className="v2Working">
      <div className="v2Toggle" role="group" aria-label="Example pet record">
        <button type="button" aria-pressed={pet === "biscuit"} onClick={() => { setPet("biscuit"); setPage(0); setActive("identity"); }}>
          Biscuit · full record, Certified
        </button>
        <button type="button" aria-pressed={pet === "pepper"} onClick={() => { setPet("pepper"); setPage(0); setActive("identity"); }}>
          Pepper · few details, Pet PawsPort
        </button>
      </div>
      <Book3D edition={r.edition} size="lg" leaves={data.leaves} basePage={data.basePage} page={page} focus={phone ? tab?.side ?? "R" : "C"} onClick={() => page === 0 && (setPage(1), setActive("identity"))} />
      <div className="v2Tabs" role="group" aria-label="Pages">
        <button type="button" className="v2Tab" aria-pressed={page === 0} onClick={() => setPage(0)}>
          Cover
        </button>
        {data.tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            className="v2Tab"
            aria-pressed={page === t.spread && (phone ? active === t.key : true)}
            onClick={() => {
              setPage(t.spread);
              setActive(t.key);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function StampMoment() {
  const ref = useRef<HTMLDivElement>(null);
  const [pressed, setPressed] = useState(false);
  const phone = usePhone();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setPressed(true), { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const leaves: Leaf[] = [{ front: <CertifiedCover style="medallion" />, back: <IdentityPage r={BISCUIT} /> }];
  return (
    <div ref={ref} className={`v2Moment ${pressed ? "is-pressed" : ""}`}>
      <Book3D edition="certified" size="lg" className="is-desk" leaves={leaves} basePage={<CertificationPage r={BISCUIT} num={5} press />} page={1} focus={phone ? "R" : "C"} />
      <button type="button" className="v2Btn" onClick={() => { setPressed(false); requestAnimationFrame(() => requestAnimationFrame(() => setPressed(true))); }}>
        Press the Stamp again
      </button>
    </div>
  );
}

const STEPS = [
  { spread: 0, side: "R" as const, text: "This is the Shelter Certified PawsPort." },
  { spread: 1, side: "L" as const, text: "Who they are, then their health and vet details, first." },
  { spread: 2, side: "R" as const, text: "Home, contact and the daily care a sitter or daycare needs." },
  { spread: 3, side: "R" as const, text: "The Shelter Certified Stamp, issued only after a verified shelter adoption." },
  { spread: 4, side: "L" as const, text: "Their journey, kept with the pet through every Guardian and shelter." },
  { spread: 5, side: "L" as const, text: "Offers and event invites, each stamped with a date and a unique code." },
];

function LandingBanner() {
  const reduced = useReducedMotion();
  const phone = usePhone();
  const ref = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(-1);
  const [run, setRun] = useState(0);
  const timers = useRef<number[]>([]);
  useEffect(() => {
    if (reduced) {
      setStep(3);
      return;
    }
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        const at = [250, 1900, 4300, 6700, 9600, 12200];
        timers.current = at.map((t, i) => window.setTimeout(() => setStep(i), t));
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      timers.current.forEach(clearTimeout);
    };
  }, [reduced, run]);
  const s = STEPS[Math.max(step, 0)];
  const data = sectionsFor(BISCUIT, "medallion", true);
  return (
    <div ref={ref} className={`v2Banner ${step < 0 ? "is-airborne" : "is-landed"}`}>
      <div className="v2BannerCopy">
        <h3>One PawsPort for life. One Stamp that only shelter pets earn.</h3>
        <ol className="v2Steps">
          {STEPS.map((st, i) => (
            <li key={i} className={i === step ? "is-active" : i < step ? "is-done" : ""}>
              {st.text}
            </li>
          ))}
        </ol>
        <button type="button" className="v2Btn is-inverse" onClick={() => { timers.current.forEach(clearTimeout); setStep(-1); setRun((x) => x + 1); }}>
          Replay
        </button>
      </div>
      <div className="v2BannerBook">
        <Book3D edition="certified" size="lg" leaves={data.leaves} basePage={data.basePage} page={step < 0 ? 0 : s.spread} focus={phone ? s.side : "C"} />
      </div>
    </div>
  );
}

/* ================= The scroll story ================= */

type Who = { who: string; text: string };
type Chapter = {
  key: string;
  status: "Today" | "Planned" | "";
  title: string;
  line: string;
  scene: { photo?: string; pos?: string; plate?: "shelter" | "vet" | "map" | "path" | "finale"; hue?: string };
  artifact: "record" | "stamp" | "care" | "offer" | "event" | "vaccine" | "found" | "transfer" | "finale";
  node?: string;
  icon: ReactNode;
  value: Who[];
};

const IMG = (f: string) => `${base}images/placeholder/${f}`;

const CHAPTERS: Chapter[] = [
  {
    key: "intake",
    status: "Planned",
    title: "A pet arrives at a local shelter.",
    line: "The shelter starts their PawsPort on day one, so nothing anyone learns about them is lost.",
    scene: { plate: "shelter", hue: "teal" },
    artifact: "record",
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
    line: "The shelter confirms the adoption. ShelterPawtners presses the Shelter Certified Stamp.",
    scene: { photo: IMG("shelter-hero.webp"), pos: "52% 62%" },
    artifact: "stamp",
    node: "guardian",
    icon: <ShieldCheck aria-hidden="true" />,
    value: [
      { who: "Guardian", text: "Exclusive rewards, unlocked" },
      { who: "Shelter", text: "Every adoption verified and counted" },
      { who: "Community", text: "Adopting becomes the rewarding choice" },
    ],
  },
  {
    key: "home",
    status: "Today",
    title: "Home, with one record for everything.",
    line: "Health, care, contacts and routines live in one PawsPort, private until the Guardian shares.",
    scene: { photo: IMG("guardian-hero.webp"), pos: "58% 40%" },
    artifact: "care",
    node: "sitters",
    icon: <House aria-hidden="true" />,
    value: [
      { who: "Guardian", text: "Health, care and contacts in one place" },
      { who: "Sitters and daycare", text: "What they need to know, nothing more" },
      { who: "Pet", text: "The same care, whoever is caring" },
    ],
  },
  {
    key: "offers",
    status: "Today",
    title: "Local businesses reward the adoption.",
    line: "Each offer is stamped with the date, the expiry and a unique code, and opens the claim in one tap.",
    scene: { photo: IMG("petbiz-hero.webp"), pos: "58% 45%" },
    artifact: "offer",
    node: "business",
    icon: <Store aria-hidden="true" />,
    value: [
      { who: "Guardian", text: "Savings only Certified Shelter Pets get" },
      { who: "Business", text: "New customers who just adopted" },
      { who: "Shelter", text: "Neighbours who reward adoption" },
    ],
  },
  {
    key: "events",
    status: "Planned",
    title: "Invites that bring neighbours together.",
    line: "Accept a partner’s event invite and it is stamped into the PawsPort.",
    scene: { photo: IMG("rave-hero.webp"), pos: "48% 40%" },
    artifact: "event",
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
    line: "Records arrive from vet partners. AI for Good turns them into timely reminders.",
    scene: { plate: "vet", hue: "indigo" },
    artifact: "vaccine",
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
    artifact: "found",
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
    artifact: "transfer",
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
    status: "",
    title: "Help us spread the word.",
    line: "Every Stamp is a shelter pet who found a home. The more neighbours who join, the more pets get Shelter Certified.",
    scene: { plate: "finale" },
    artifact: "finale",
    icon: <Share2 aria-hidden="true" />,
    value: [
      { who: "You", text: "Share ShelterPawtners with a friend" },
      { who: "Your shelter", text: "Invite them to certify adoptions" },
      { who: "Local businesses", text: "Invite them to reward adopters" },
    ],
  },
];

const NODES: { key: string; label: string; icon: ReactNode; x: number; y: number }[] = [
  { key: "shelter", label: "Shelter", icon: <Building2 />, x: 50, y: 6 },
  { key: "guardian", label: "Guardian", icon: <UserRound />, x: 83, y: 19 },
  { key: "sitters", label: "Sitters", icon: <Bone />, x: 94, y: 50 },
  { key: "business", label: "Businesses", icon: <Store />, x: 83, y: 81 },
  { key: "events", label: "Events", icon: <CalendarCheck />, x: 50, y: 94 },
  { key: "vet", label: "Vets", icon: <Stethoscope />, x: 17, y: 81 },
  { key: "finders", label: "Finders", icon: <MapPin />, x: 6, y: 50 },
  { key: "next", label: "Next home", icon: <Route />, x: 17, y: 19 },
];

function NetworkGraph({ lit, all = false }: { lit: Set<string>; all?: boolean }) {
  const ring = NODES;
  return (
    <div className={`v2Net ${all ? "is-all" : ""}`}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {ring.map((n) => (
          <line key={n.key} x1="50" y1="50" x2={n.x} y2={n.y} className={lit.has(n.key) || all ? "is-lit" : ""} />
        ))}
        {ring.map((n, i) => {
          const m = ring[(i + 1) % ring.length];
          return <line key={`r${n.key}`} x1={n.x} y1={n.y} x2={m.x} y2={m.y} className={`is-ring ${(lit.has(n.key) && lit.has(m.key)) || all ? "is-lit" : ""}`} />;
        })}
      </svg>
      <span className={`v2NetCore ${lit.size === NODES.length || all ? "is-next" : ""}`} style={{ left: "50%", top: "50%" }}>
        <span className="v2NetBook" aria-hidden="true">
          <img src={MARK_COLOR} alt="" />
        </span>
        <span className="v2NetLabel">PawsPort</span>
      </span>
      {ring.map((n) => (
        <span key={n.key} className={`v2NetNode ${lit.has(n.key) || all ? "is-lit" : ""}`} style={{ left: `${n.x}%`, top: `${n.y}%` }}>
          <span className="v2NetDot">{n.icon}</span>
          <span className="v2NetLabel">{n.label}</span>
        </span>
      ))}
    </div>
  );
}

function SceneArt({ c }: { c: Chapter }) {
  if (c.scene.photo) return <img className="v2SceneImg" src={c.scene.photo} alt="" style={{ objectPosition: c.scene.pos }} />;
  const p = c.scene.plate;
  return (
    <div className={`v2ScenePlate is-${c.scene.hue ?? "violet"} is-${p}`}>
      {p === "shelter" && <PlateShelter className="v2PlateArt" />}
      {p === "path" && <PlateHomePath className="v2PlateArt is-wide" />}
      {p === "vet" && (
        <span className="v2IconArt">
          <Stethoscope />
          <HeartPulse className="is-small" />
        </span>
      )}
      {p === "map" && (
        <span className="v2MapArt" aria-hidden="true">
          <svg viewBox="0 0 200 160">
            <path d="M10 30 70 14l60 16 60-16v116l-60 16-60-16-60 16Z" />
            <path d="M70 14v116M130 30v116" />
            <path className="v2MapRoute" d="M28 120c20-30 40-10 58-36s44-6 56-28 30-14 36-20" />
          </svg>
          <MapPin className="v2MapPin" />
        </span>
      )}
      {p === "finale" && <img className="v2FinaleMark" src={MARK_COLOR} alt="" />}
    </div>
  );
}

function Artifact({ c }: { c: Chapter }) {
  switch (c.artifact) {
    case "record":
      return (
        <div className="v2Art v2Card">
          <p className="v2CardHead">
            <Plus aria-hidden="true" /> PawsPort started · Day 1
          </p>
          <ul className="v2Checks">
            <li><Check aria-hidden="true" /> Intake notes</li>
            <li><Check aria-hidden="true" /> First vet check</li>
            <li><Check aria-hidden="true" /> Microchip scanned</li>
          </ul>
        </div>
      );
    case "stamp":
      return (
        <div className="v2Art v2ArtStamp">
          <ShelterCertifiedStamp issued="8 Nov 2026" code="SC-4F7A-21Q" />
        </div>
      );
    case "care":
      return (
        <div className="v2Art v2Card">
          <p className="v2CardHead">
            <Bone aria-hidden="true" /> Care page
          </p>
          <p className="v2CardRow"><span>Good with dogs</span><Check aria-hidden="true" /></p>
          <p className="v2CardRow"><span>Feeding</span><strong>2 cups, twice a day</strong></p>
          <p className="v2Share">
            <span className="v2Switch" aria-hidden="true" /> Shared with Example Doggy Daycare
          </p>
        </div>
      );
    case "offer":
      return (
        <div className="v2Art v2ArtOffer">
          <OfferStamp o={BISCUIT.offers[0]} />
          <p className="v2Pill"><PiggyBank aria-hidden="true" /> Saving recorded on Biscuit’s PawsPort</p>
        </div>
      );
    case "event":
      return (
        <div className="v2Art v2ArtEvent">
          <EventStamp e={BISCUIT.events[0]} />
        </div>
      );
    case "vaccine":
      return (
        <div className="v2Art v2Card">
          <p className="v2CardHead">
            <HeartPulse aria-hidden="true" /> From Example Animal Hospital
          </p>
          <p className="v2CardRow"><span>Rabies</span><strong>Valid to 12 Mar 2028</strong></p>
          <p className="v2Ai">
            <Sparkles aria-hidden="true" /> AI for Good: “Bordetella is due in 3 weeks. Book now?”
          </p>
        </div>
      );
    case "found":
      return (
        <div className="v2Art v2Card is-alert">
          <p className="v2CardHead">
            <BellRing aria-hidden="true" /> Biscuit was found
          </p>
          <p className="v2CardText">Scanned at Example Animal Hospital. Her Guardian was notified privately.</p>
          <p className="v2CardFine"><Lock aria-hidden="true" /> No name or phone number shared</p>
        </div>
      );
    case "transfer":
      return (
        <div className="v2Art v2Card">
          <p className="v2CardHead">
            <Route aria-hidden="true" /> Guardianship transfer
          </p>
          <div className="v2Transfer" aria-hidden="true">
            <span className="v2Avatar">G1</span>
            <span className="v2TransferLine" />
            <span className="v2Avatar is-shelter"><Building2 /></span>
            <span className="v2TransferLine" />
            <span className="v2Avatar is-next">G2</span>
          </div>
          <p className="v2CardText">Health, care and journey passed to the next Guardian.</p>
        </div>
      );
    default:
      return null;
  }
}

function StoryScroll() {
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const atRef = useRef(0);
  const last = CHAPTERS.length - 1;
  const go = (i: number) => {
    const n = Math.max(0, Math.min(last, i));
    atRef.current = n;
    setAt(n);
  };
  useEffect(() => {
    // Carousel: one step at a time. While the story fills the screen, a scroll
    // or vertical swipe moves to the next or previous step instead of the page.
    // Past the last step (or before the first) the page scrolls as normal.
    const el = box.current;
    if (!el) return;
    let lockUntil = 0;
    let startX = 0;
    let startY = 0;
    let moved = false;
    const inView = () => {
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      return r.top < vh * 0.4 && r.bottom > vh * 0.6;
    };
    const step = (dir: 1 | -1) => {
      const i = atRef.current;
      if ((dir > 0 && i >= last) || (dir < 0 && i <= 0)) return false;
      if (Date.now() < lockUntil) return true;
      lockUntil = Date.now() + 650;
      go(i + dir);
      return true;
    };
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 4 || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !inView()) return;
      if (step(e.deltaY > 0 ? 1 : -1)) e.preventDefault();
    };
    const onStart = (e: TouchEvent) => {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      moved = false;
    };
    const onMove = (e: TouchEvent) => {
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (Math.abs(dx) > Math.abs(dy)) {
        if (Math.abs(dx) > 12) e.preventDefault();
        if (!moved && Math.abs(dx) > 50) moved = step(dx < 0 ? 1 : -1) || true;
        return;
      }
      if (!inView()) return;
      const dir = dy < 0 ? 1 : -1;
      const i = atRef.current;
      if ((dir > 0 && i >= last) || (dir < 0 && i <= 0)) return;
      e.preventDefault();
      if (!moved && Math.abs(dy) > 40) moved = step(dir) || true;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
    };
  }, [last]);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") go(at + 1);
    else if (e.key === "ArrowLeft") go(at - 1);
    else return;
    e.preventDefault();
  };
  const c = CHAPTERS[at];
  const lit = new Set(CHAPTERS.slice(0, at + 1).map((x) => x.node).filter(Boolean) as string[]);
  const finale = c.key === "spread";
  const share = async () => {
    const data = { title: "ShelterPawtners", text: "Shelter adoption, rewarded. Every Shelter Certified pet gets a PawsPort.", url: window.location.origin };
    try {
      if (navigator.share) await navigator.share(data);
      else await navigator.clipboard.writeText(data.url);
    } catch {
      /* the person closed the share sheet */
    }
  };
  return (
    <div className="v2Story" ref={box} role="region" aria-roledescription="carousel" aria-label="A pet's life with a PawsPort" onKeyDown={onKey}>
      <div className="v2StoryStage" aria-hidden="true">
        <div className="v2Rail">
          {CHAPTERS.map((x, i) => (
            <span key={x.key} className={`v2RailDot ${i <= at ? "is-on" : ""}`} />
          ))}
          <span className="v2RailBook" style={{ "--i": at, "--n": CHAPTERS.length - 1 } as CSSProperties} />
        </div>
        <div className="v2Scenes">
          {CHAPTERS.map((x, i) => (
            <div key={x.key} className={`v2Scene ${i === at ? "is-on" : ""}`}>
              <SceneArt c={x} />
            </div>
          ))}
          <div key={c.key} className="v2ArtSlot">
            <Artifact c={c} />
          </div>
          {finale && (
            <div className="v2FinaleNet">
              <NetworkGraph lit={lit} all />
            </div>
          )}
        </div>
      </div>

      <ol className="v2Chapters">
        {CHAPTERS.map((x, i) => (
          <li key={x.key} hidden={i !== at} aria-roledescription="slide" aria-label={`${i + 1} of ${CHAPTERS.length}`} className={`v2Chapter ${i === at ? "is-on" : ""}`}>
            <p className="v2ChMeta">
              <span className="v2ChIcon">{x.icon}</span>
              <span className="v2ChNum">{i + 1 < CHAPTERS.length ? `Step ${i + 1}` : "Your turn"}</span>
              {x.status && <span className={`v2StStatus is-${x.status.toLowerCase()}`}>{x.status}</span>}
            </p>
            <h3 className="v2ChTitle">{x.title}</h3>
            <p className="v2ChLine">{x.line}</p>
            <ul className="v2ChValue">
              {x.value.map((v) => (
                <li key={v.who}>
                  <strong>{v.who}</strong> {v.text}
                </li>
              ))}
            </ul>
            {x.key === "spread" && (
              <div className="v2Ctas">
                <button type="button" className="v2Cta is-primary" onClick={share}>
                  <Share2 aria-hidden="true" /> Share ShelterPawtners
                </button>
                <a className="v2Cta" href="/participate/shelters-and-rescues">
                  <Building2 aria-hidden="true" /> Invite your shelter
                </a>
                <a className="v2Cta" href="/participate/pet-businesses">
                  <Store aria-hidden="true" /> Invite a local business
                </a>
              </div>
            )}
          </li>
        ))}
        <li className="v2Nav">
          <button type="button" className="v2NavBtn" onClick={() => go(at - 1)} disabled={at === 0} aria-label="Previous step">
            <ChevronLeft aria-hidden="true" />
          </button>
          <span className="v2NavDots">
            {CHAPTERS.map((x, i) => (
              <button key={x.key} type="button" className={`v2NavDot ${i === at ? "is-on" : ""}`} aria-label={`Go to step ${i + 1}`} aria-current={i === at ? "step" : undefined} onClick={() => go(i)} />
            ))}
          </span>
          <button type="button" className="v2NavBtn is-next" onClick={() => go(at + 1)} disabled={at === last} aria-label="Next step">
            <ChevronRight aria-hidden="true" />
          </button>
        </li>
      </ol>

      <aside className="v2Side" aria-label="Value at this step">
        <div key={c.key} className="v2SideValue">
          <p className="v2SideHead">Value at this step</p>
          <ul>
            {c.value.map((v, i) => (
              <li key={v.who} style={{ "--d": `${i * 90}ms` } as CSSProperties}>
                <span className="v2SideWho">{v.who}</span>
                <span>{v.text}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="v2SideNet">
          <p className="v2SideHead">The network grows</p>
          <NetworkGraph lit={lit} all={finale} />
          <p className="v2SideCount">
            <Users aria-hidden="true" /> {finale ? NODES.length : lit.size} of {NODES.length} connections around one pet
          </p>
        </div>
      </aside>
    </div>
  );
}

/** Demo only: links show where they will go in the build. */
function DemoLinkToast() {
  const [href, setHref] = useState<string | null>(null);
  useEffect(() => {
    let t = 0;
    const on = (e: Event) => {
      setHref((e as CustomEvent<string>).detail);
      clearTimeout(t);
      t = window.setTimeout(() => setHref(null), 3200);
    };
    window.addEventListener("pp-demo-link", on);
    return () => window.removeEventListener("pp-demo-link", on);
  }, []);
  return (
    <div className={`v2Toast ${href ? "is-on" : ""}`} role="status" aria-live="polite">
      {href && (
        <>
          <ArrowRight aria-hidden="true" /> In the build this opens <code>{href}</code>
        </>
      )}
    </div>
  );
}

/* ================= Page ================= */

export function PawsPortV2() {
  return (
    <div className="v2Gallery">
      <DemoLinkToast />
      <div className="v2Intro sp-container">
        <h1>PawsPort, round 4</h1>
        <p>Local exploration only, not live. Every page now renders from one standard pet record, so a full record and a sparse one use the same template. Names, codes and details are examples.</p>
      </div>

      <section className="v2Section is-dark" aria-labelledby="v2-banner">
        <div className="sp-container">
          <h2 id="v2-banner" className="v2H2">Animated banner: the PawsPort lands and opens</h2>
          <LandingBanner />
        </div>
      </section>

      <section className="v2Section" aria-labelledby="v2-network">
        <div className="sp-container">
          <h2 id="v2-network" className="v2H2">The next big thing in your local pet community</h2>
          <p className="v2Why">Swipe, scroll or use the arrows to move through a pet’s life. Each step adds to one record, and the network around the pet grows. Planned capabilities are labelled plainly.</p>
          <StoryScroll />
        </div>
      </section>

      <section className="v2Section" aria-labelledby="v2-working">
        <div className="sp-container">
          <h2 id="v2-working" className="v2H2">The working PawsPort</h2>
          <p className="v2Why">Identity inside the cover, then health, home and contact, care, Guardian preferences, the Shelter Certified Stamp, the pet’s journey, offers, event invites and a page that is always waiting. Switch to Pepper to see a sparse record: empty fields are hidden, not shown blank.</p>
          <WorkingBook />
        </div>
      </section>

      {STYLES.map((st) => (
        <section key={st.id} className="v2Section" aria-labelledby={`v2-${st.id}`}>
          <div className="sp-container">
            <h2 id={`v2-${st.id}`} className="v2H2">Covers {st.name}</h2>
            <p className="v2Why">{st.why}</p>
            <CoverPair style={st.id} />
          </div>
        </section>
      ))}

      <section className="v2Section" aria-labelledby="v2-moment">
        <div className="sp-container">
          <h2 id="v2-moment" className="v2H2">The Stamp Moment</h2>
          <p className="v2Why">When the shelter confirms the adoption, the Stamp drops and presses into the PawsPort.</p>
          <StampMoment />
        </div>
      </section>
    </div>
  );
}
