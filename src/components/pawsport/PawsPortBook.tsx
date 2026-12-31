/**
 * pet profile book (issue 558, P2): the approved round 4 design (issue 398 comment
 * 7622504858) as production components. Cover C (logo medallion) for both
 * editions, the identity page inside the cover, then health, home, care,
 * Guardian, certification (Shelter Certified only), journey, offers, events
 * and a page that is always waiting. CSS 3D and SVG only.
 */
import {
  Bone,
  CalendarCheck,
  Check,
  HeartPulse,
  House,
  Lock,
  NotebookPen,
  PawPrint,
  PiggyBank,
  Plus,
  Route,
  ShieldCheck,
  Tag,
  UserRound,
  X,
} from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { encodeQr } from "../../lib/qr-code";
import type {
  EventStampData,
  OfferStampData,
  PetRecord,
} from "./pawsport-record";
import { CertifiedSeal } from "../sheltercard/CertifiedSeal";
import "./pawsport.css";

const base = import.meta.env.BASE_URL;
const MARK_MONO = `${base}brand/sp/sp-D-mark-currentcolor.svg`;
const MARK_COLOR = `${base}brand/sp/sp-A-mark-on-dark.svg`;

/** Where the certificate QR points: the public verify link for its code. */
export function verifyUrl(code: string) {
  const origin =
    typeof window === "undefined" ? "" : window.location.origin + base;
  return `${origin.replace(/\/$/, "")}/verify/${encodeURIComponent(code)}`;
}

export function useMedia(query: string) {
  const [match, setMatch] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia?.(query).matches === true,
  );
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return match;
}

/* ================= Marks ================= */

/** A generic dog and cat print for the pet profile. Not the logo. */
function PetPrintsEmblem({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`ppPrints ${className}`}
      viewBox="0 0 132 104"
      aria-hidden="true"
    >
      <path d="M44 56c-12.5 0-21 12.6-19 22 1.7 8 9.6 9.8 19 7.6 9.4 2.2 17.3.4 19-7.6 2-9.4-6.5-22-19-22Z" />
      <ellipse
        cx="22"
        cy="46"
        rx="7.2"
        ry="9.4"
        transform="rotate(-24 22 46)"
      />
      <ellipse cx="35" cy="31" rx="7.6" ry="10" transform="rotate(-8 35 31)" />
      <ellipse cx="53" cy="31" rx="7.6" ry="10" transform="rotate(8 53 31)" />
      <ellipse cx="66" cy="46" rx="7.2" ry="9.4" transform="rotate(24 66 46)" />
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
function MonoMark() {
  return (
    <span
      className="ppMonoMark"
      aria-hidden="true"
      style={{ "--pp-mark": `url("${MARK_MONO}")` } as CSSProperties}
    />
  );
}
function Chip() {
  return <span className="ppChip" aria-hidden="true" />;
}

/* ================= Covers (C: logo medallion) ================= */

function StandardCover() {
  return (
    <div className="ppCover is-standard">
      <div className="ppCoverBody">
        <span className="ppMedallion">
          <PetPrintsEmblem />
        </span>
        <span className="ppStdTitle">
          <span>Pet</span> Profile
        </span>
        <Chip />
      </div>
      <span className="ppCornerLogo">
        <MonoMark />
        ShelterPawtners
      </span>
    </div>
  );
}

function CertifiedCover() {
  return (
    <div className="ppCover is-certified">
      <div className="ppCoverBody">
        <span className="ppBigWords">
          <span>Shelter</span>
          <span>Certified</span>
        </span>
        <span className="ppMedallion">
          <img src={MARK_COLOR} alt="" />
        </span>
        <span className="ppCertTitle">Pet profile</span>
        <span className="ppIssuer">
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
    for (let x = 5; x <= w; x += 5)
      d += ` L${x} ${(y0 + amp * Math.sin(x * f + i * 0.5) + amp * 0.4 * Math.sin(x * f * 2.6 + i)).toFixed(1)}`;
  }
  return d;
}
const WAVES = wave(400, 570, 40, 4.5, 0.034);

function PageShell({
  r,
  num,
  title,
  icon,
  children,
  className = "",
}: {
  r: PetRecord;
  num?: number;
  title: string;
  icon: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`ppPage is-${r.edition} ${className}`}
      aria-label={title}
    >
      {r.edition === "certified" && (
        <svg
          className="ppGuilloche"
          viewBox="0 0 400 570"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d={WAVES} />
        </svg>
      )}
      <span className="ppWatermark" aria-hidden="true">
        {r.edition === "certified" ? <MonoMark /> : <PetPrintsEmblem />}
      </span>
      {r.passportNo && (
        <span className="ppPerf" aria-hidden="true">
          {r.passportNo}
        </span>
      )}
      <div className="ppPageHead">
        <h2 className="ppPageTitle">
          {icon}
          {title}
        </h2>
        {r.passportNo && (
          <span className="ppPageNo">
            <span className="ppSr">Profile number </span>No. {r.passportNo}
          </span>
        )}
      </div>
      <div className="ppPageBody">{children}</div>
      {num !== undefined && (
        <span className="ppFolio" aria-hidden="true">
          {num}
        </span>
      )}
    </section>
  );
}

/** A field that hides itself when the record has no value. */
function F({
  k,
  v,
  wide = false,
}: {
  k: string;
  v?: ReactNode;
  wide?: boolean;
}) {
  if (v === undefined || v === null || v === "") return null;
  return (
    <div className={`ppF ${wide ? "is-wide" : ""}`}>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}
function Empty({ children }: { children: ReactNode }) {
  return <p className="ppEmpty">{children}</p>;
}
function Private({ children }: { children: ReactNode }) {
  return (
    <p className="ppPrivate">
      <Lock aria-hidden="true" /> {children}
    </p>
  );
}
function Good({ yes, children }: { yes: boolean; children: ReactNode }) {
  return (
    <span className={`ppGood ${yes ? "is-yes" : "is-no"}`}>
      {yes ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}
      {children}
      <span className="ppSr">{yes ? ": yes" : ": no"}</span>
    </span>
  );
}
const yesNo = (v?: boolean) => (v === undefined ? undefined : v ? "Yes" : "No");
function Items({ label, items }: { label: string; items: string[] }) {
  if (!items.length) return null;
  const shown = items.slice(0, 3);
  return (
    <div className="ppBlock">
      <p className="ppLabel">{label}</p>
      <ul className="ppList">
        {shown.map((it, i) => (
          <li key={i}>{it}</li>
        ))}
        {items.length > shown.length && (
          <li className="ppNote">and {items.length - shown.length} more</li>
        )}
      </ul>
    </div>
  );
}

/* ================= Pages ================= */

/** Inside the front cover: the identity data page. */
function IdentityPage({ r, photo }: { r: PetRecord; photo?: string }) {
  const id = r.identity;
  const certified = r.edition === "certified";
  const mrz1 =
    `PP<SPW<${id.name.toUpperCase().replace(/[^A-Z0-9]+/g, "<")}<<${(id.species ?? "PET").toUpperCase()}<${certified ? "SHELTER<CERTIFIED" : "PET"}`
      .padEnd(44, "<")
      .slice(0, 44);
  const mrz2 =
    `${r.passportNo ?? "SP0000000"}<MI<${(r.issued ?? "").replace(/\D/g, "").slice(-6)}`
      .padEnd(44, "<")
      .slice(0, 44);
  return (
    <section className={`ppIdentity is-${r.edition}`} aria-label="Identity">
      <div className="ppIdHead">
        {certified ? (
          <img src={MARK_COLOR} alt="" className="ppIdLogo" />
        ) : (
          <PetPrintsEmblem className="ppIdPrints" />
        )}
        <div>
          <h2 className="ppIdEdition">
            {certified ? "ShelterCARD" : "Pet profile"}
          </h2>
          <p className="ppIdIssuer">
            Issued by ShelterPawtners{r.issued ? ` · ${r.issued}` : ""}
          </p>
        </div>
      </div>
      <div className="ppIdGrid">
        {photo ? (
          <img
            className="ppPhoto"
            src={photo}
            alt={`${id.name}${id.species ? `, a ${id.species.toLowerCase()}` : ""}`}
          />
        ) : (
          <span className="ppPhotoEmpty">
            <PetPrintsEmblem />
            <span>No photo yet</span>
          </span>
        )}
        <dl className="ppFields">
          <F k="Name" v={<span className="ppPetName">{id.name}</span>} />
          <F k="Species" v={id.species} />
          <F k="Breed" v={id.breed} />
          <F k="Sex" v={id.sex} />
          <F k="Born" v={id.born} />
          <F k="Weight" v={id.weight} />
        </dl>
      </div>
      <dl className="ppFields is-3">
        <F k="Coat" v={id.coat} />
        <F k="Eyes" v={id.eyes} />
        <F k="Microchip" v={id.microchip} />
        <F k="Profile No." v={r.passportNo} />
      </dl>
      <p className="ppMrz" aria-hidden="true">
        <span>{mrz1}</span>
        <span>{mrz2}</span>
      </p>
    </section>
  );
}

function HealthPage({ r, num }: { r: PetRecord; num: number }) {
  const h = r.health;
  const vaccines = h.due;
  const any =
    h.lastVisit ||
    vaccines.length ||
    h.allergies.length ||
    h.medications.length ||
    h.conditions.length;
  return (
    <PageShell
      r={r}
      num={num}
      title="Health"
      icon={<HeartPulse aria-hidden="true" />}
    >
      <Private>
        Private to {r.identity.name}’s Guardians. Entered by a Guardian.
      </Private>
      <dl className="ppFields is-2">
        <F k="Last visit" v={h.lastVisit} />
        <F k="Practice" v={h.practice} />
      </dl>
      {vaccines.length > 0 && (
        <div className="ppBlock">
          <p className="ppLabel">Due next</p>
          <table className="ppTable">
            <tbody>
              {vaccines.slice(0, 4).map((d) => (
                <tr key={d.name + d.due}>
                  <th scope="row">{d.name}</th>
                  <td>
                    {d.due}
                    {(d.dueSoon || d.overdue) && (
                      <span
                        className={`ppDue ${d.overdue ? "is-overdue" : ""}`}
                      >
                        {d.overdue ? "Overdue" : "Due soon"}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Items label="Allergies" items={h.allergies} />
      <Items label="Medications" items={h.medications} />
      <Items label="Conditions" items={h.conditions} />
      {!any && (
        <Empty>
          No visits, vaccinations, allergies or medications recorded yet.
        </Empty>
      )}
    </PageShell>
  );
}

function HomePage({ r, num }: { r: PetRecord; num: number }) {
  return (
    <PageShell r={r} num={num} title="Home" icon={<House aria-hidden="true" />}>
      <Private>Private. Your street address stays on your account.</Private>
      <dl className="ppFields is-2">
        <F k="Home area" v={r.home.area} wide />
        <F
          k="Emergency contact"
          v={r.home.emergencyOnFile ? "On file, private" : undefined}
          wide
        />
      </dl>
      {!r.home.area && !r.home.emergencyOnFile && (
        <Empty>No home area or emergency contact added yet.</Empty>
      )}
    </PageShell>
  );
}

function CarePage({ r, num }: { r: PetRecord; num: number }) {
  const c = r.care;
  const gw = c.goodWith;
  const hasGood =
    gw.dogs !== undefined || gw.cats !== undefined || gw.children !== undefined;
  const any =
    hasGood ||
    c.tricks ||
    c.feeding ||
    c.exercise ||
    c.fears ||
    c.notes ||
    c.houseTrained !== undefined ||
    c.crateTrained !== undefined;
  return (
    <PageShell r={r} num={num} title="Care" icon={<Bone aria-hidden="true" />}>
      {hasGood && (
        <div className="ppBlock">
          <p className="ppLabel">Good with</p>
          <p className="ppGoods">
            {gw.dogs !== undefined && <Good yes={gw.dogs}>Dogs</Good>}
            {gw.cats !== undefined && <Good yes={gw.cats}>Cats</Good>}
            {gw.children !== undefined && (
              <Good yes={gw.children}>Children</Good>
            )}
          </p>
        </div>
      )}
      <dl className="ppFields is-2">
        <F k="Known tricks" v={c.tricks} wide />
        <F k="Feeding" v={c.feeding} />
        <F k="Exercise" v={c.exercise} />
        <F k="House trained" v={yesNo(c.houseTrained)} />
        <F k="Crate trained" v={yesNo(c.crateTrained)} />
        <F k="Fears and triggers" v={c.fears} wide />
      </dl>
      {c.notes && (
        <div className="ppBlock ppCallout">
          <p className="ppLabel">For sitters and daycare</p>
          <p className="ppText">{c.notes}</p>
        </div>
      )}
      {!any && (
        <Empty>No routine, tricks or notes for sitters added yet.</Empty>
      )}
    </PageShell>
  );
}

function GuardianPage({ r, num }: { r: PetRecord; num: number }) {
  const g = r.guardian;
  return (
    <PageShell
      r={r}
      num={num}
      title="Guardian"
      icon={<UserRound aria-hidden="true" />}
    >
      {g ? (
        <dl className="ppFields is-2">
          <F k="You are" v={g.role} />
          <F k="Since" v={g.since} />
          <F
            k="Co-Guardians"
            v={g.coGuardians ? String(g.coGuardians) : undefined}
          />
          <F k="Contact by" v={g.contactBy} />
          <F k="Sharing" v={g.sharing} />
          <F k="Event invites" v={g.eventInvites} />
          <F k="Offer interests" v={g.interests} wide />
          <F k="If a new home is ever needed" v={g.ifRehomed} wide />
        </dl>
      ) : (
        <Empty>Guardian preferences show to the pet’s Guardians.</Empty>
      )}
      <p className="ppNote">
        These are your own choices for {r.identity.name}. Co-Guardians keep
        their own.
      </p>
    </PageShell>
  );
}

function Qr({ value }: { value: string }) {
  const modules = useMemo(() => {
    try {
      return encodeQr(value);
    } catch {
      return null;
    }
  }, [value]);
  if (!modules) return null;
  const n = modules.length;
  let d = "";
  modules.forEach((row, y) =>
    row.forEach((on, x) => {
      if (on) d += `M${x} ${y}h1v1h-1z`;
    }),
  );
  return (
    <svg
      className="ppQr"
      viewBox={`-2 -2 ${n + 4} ${n + 4}`}
      role="img"
      aria-label="QR code that opens the public certificate check"
    >
      <path d={d} />
    </svg>
  );
}

function CertificationPage({ r, num }: { r: PetRecord; num: number }) {
  const c = r.certification!;
  return (
    <PageShell
      r={r}
      num={num}
      title="Certified"
      icon={<ShieldCheck aria-hidden="true" />}
    >
      <div className="ppStampSlot">
        {/* The seal is for a verified adoption; anything else keeps the stamp. */}
        {r.edition === "certified" && !c.revoked ? (
          <CertifiedSeal className="ppSeal" />
        ) : (
          <ShelterCertifiedStamp
            issued={c.issued}
            code={c.code}
            revoked={c.revoked}
          />
        )}
      </div>
      <div className="ppCertRow">
        <dl className="ppFields">
          <F k="Shelter" v={c.shelter} />
          <F k="Issued" v={c.issued} />
          <F k="QR No." v={c.qrNo} />
          <F k="Certificate" v={c.code} />
        </dl>
        {!c.revoked && <Qr value={verifyUrl(c.code)} />}
      </div>
      <p className="ppNote">
        {c.revoked
          ? "This certificate was withdrawn. Certified offers are not available."
          : "Issued after the shelter confirmed this adoption. Unlocks offers only Certified Shelter Pets receive."}
      </p>
    </PageShell>
  );
}

function JourneyPage({ r, num }: { r: PetRecord; num: number }) {
  const steps = r.journey.slice(-5);
  return (
    <PageShell
      r={r}
      num={num}
      title="Journey"
      icon={<Route aria-hidden="true" />}
    >
      {steps.length ? (
        <ol className="ppJourney">
          {steps.map((j, i) => (
            <li key={i} className={`is-${j.kind}`}>
              <span className="ppJDot" aria-hidden="true">
                {j.kind === "verified" ? (
                  <ShieldCheck />
                ) : j.kind === "guardian" ? (
                  <PawPrint />
                ) : null}
              </span>
              {j.date && <p className="ppJDate">{j.date}</p>}
              <p className="ppJTitle">{j.title}</p>
              {j.source && <p className="ppJSource">{j.source}</p>}
            </li>
          ))}
        </ol>
      ) : (
        <Empty>
          {r.identity.name}’s story starts here. Adoption and Guardian changes
          appear as they happen.
        </Empty>
      )}
      <p className="ppLock">
        <Lock aria-hidden="true" />
        Only {r.identity.name}’s current Guardians can open this pet profile.
      </p>
    </PageShell>
  );
}

function OffersPage({ r, num }: { r: PetRecord; num: number }) {
  const shown = r.offers.slice(0, 2);
  const t = r.offerTally;
  return (
    <PageShell r={r} num={num} title="Offers" icon={<Tag aria-hidden="true" />}>
      {shown.length ? (
        <>
          <div className="ppOffers">
            {shown.map((o) => (
              <OfferStamp
                key={o.claimCode}
                o={o}
                href={`/pets/${r.petId}/offers/${o.claimCode}`}
              />
            ))}
          </div>
          <p className="ppTally">
            <PiggyBank aria-hidden="true" />
            {t.claimed} claimed · {t.redeemed} redeemed · {t.open} open
          </p>
          <p className="ppNote">
            Tap a stamp to open that claim.
            {r.offers.length > shown.length
              ? ` The ${shown.length} most recent of ${r.offers.length} are shown.`
              : ""}
          </p>
        </>
      ) : (
        <Empty>
          Claimed offers are stamped here. Find one in the Marketplace.
        </Empty>
      )}
    </PageShell>
  );
}

function EventsPage({ r, num }: { r: PetRecord; num: number }) {
  const shown = r.events.slice(0, 2);
  return (
    <PageShell
      r={r}
      num={num}
      title="Events"
      icon={<CalendarCheck aria-hidden="true" />}
    >
      {shown.length ? (
        <div className="ppEvents">
          {shown.map((e) => (
            <EventStamp key={e.eventId} e={e} href={`/events/${e.eventId}`} />
          ))}
        </div>
      ) : (
        <Empty>Events you RSVP to are stamped here.</Empty>
      )}
    </PageShell>
  );
}

function NextPage({ r, num }: { r: PetRecord; num: number }) {
  return (
    <PageShell
      r={r}
      num={num}
      title="Next page"
      icon={<Plus aria-hidden="true" />}
    >
      <div className="ppMore">
        <span className="ppMorePlus" aria-hidden="true">
          <Plus />
        </span>
        <p>
          New pages are added as {r.identity.name}’s story grows. A pet profile
          never runs out of pages.
        </p>
      </div>
    </PageShell>
  );
}

function NotesPage({ r, num }: { r: PetRecord; num: number }) {
  return (
    <PageShell
      r={r}
      num={num}
      title="Notes"
      icon={<NotebookPen aria-hidden="true" />}
      className="is-notes"
    >
      <span />
    </PageShell>
  );
}

/* ================= Stamps ================= */

function InkFilter({ id }: { id: string }) {
  return (
    <filter id={id} x="-6%" y="-6%" width="112%" height="112%">
      <feTurbulence
        type="fractalNoise"
        baseFrequency="0.85"
        numOctaves="2"
        seed="5"
        result="n"
      />
      <feDisplacementMap in="SourceGraphic" in2="n" scale="1.1" result="r" />
      <feTurbulence
        type="fractalNoise"
        baseFrequency="1.8"
        numOctaves="1"
        seed="12"
        result="s"
      />
      <feColorMatrix
        in="s"
        type="matrix"
        values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.8 2.55"
        result="m"
      />
      <feComposite in="r" in2="m" operator="in" />
    </filter>
  );
}

export function ShelterCertifiedStamp({
  issued,
  code,
  revoked = false,
}: {
  issued: string;
  code: string;
  revoked?: boolean;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const d = issued.toUpperCase().replace(/^(\d) /, "0$1 ");
  return (
    <span
      className={`ppCertStamp ${revoked ? "is-revoked" : ""}`}
      role="img"
      aria-label={`Certified Adopted Shelter Pet Seal, issued by ShelterPawtners on ${issued}, certificate ${code}${revoked ? ", withdrawn" : ""}`}
    >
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
          <circle
            cx="110"
            cy="110"
            r="104"
            fill="none"
            stroke="currentColor"
            strokeWidth="6"
          />
          <circle
            cx="110"
            cy="110"
            r="95"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <circle
            cx="110"
            cy="110"
            r="62"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <text className="ppCsArc" fontSize="20">
            <textPath href={`#t${id}`} startOffset="50%" textAnchor="middle">
              SHELTER CERTIFIED
            </textPath>
          </text>
          <text className="ppCsArc" fontSize="13">
            <textPath href={`#b${id}`} startOffset="50%" textAnchor="middle">
              SHELTERPAWTNERS
            </textPath>
          </text>
          <rect
            x="72"
            y="64"
            width="76"
            height="64"
            fill="currentColor"
            mask={`url(#m${id})`}
          />
          <text
            x="110"
            y="143"
            textAnchor="middle"
            className="ppCsDate"
            fontSize="13"
          >
            {d}
          </text>
          <text
            x="110"
            y="155"
            textAnchor="middle"
            className="ppCsCode"
            fontSize="10"
          >
            {code}
          </text>
          <circle cx="24" cy="110" r="3.5" fill="currentColor" />
          <circle cx="196" cy="110" r="3.5" fill="currentColor" />
        </g>
      </svg>
    </span>
  );
}

const STATE_WORD: Record<string, string> = {
  claimed: "Open",
  redeemed: "Redeemed",
  expired: "Expired",
};

function OfferStamp({ o, href }: { o: OfferStampData; href: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const shape =
    o.shape === "oval" ? (
      <>
        <ellipse
          cx="120"
          cy="80"
          rx="114"
          ry="74"
          fill="none"
          stroke="currentColor"
          strokeWidth="4.5"
        />
        <ellipse
          cx="120"
          cy="80"
          rx="106"
          ry="66"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
        />
      </>
    ) : o.shape === "oct" ? (
      <>
        <path
          d="M30 4H210L236 30V130L210 156H30L4 130V30Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="4.5"
        />
        <path
          d="M34 12H206L228 34V126L206 148H34L12 126V34Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
        />
      </>
    ) : (
      <>
        <rect
          x="4"
          y="4"
          width="232"
          height="152"
          rx="14"
          fill="none"
          stroke="currentColor"
          strokeWidth="4.5"
        />
        <rect
          x="12"
          y="12"
          width="216"
          height="136"
          rx="9"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
        />
      </>
    );
  const status = STATE_WORD[o.state] ?? "Under review";
  // The name repeats the stamp's printed words in order, then adds the state
  // (WCAG 2.5.3, label in name).
  const printed = [
    o.exclusive && "Certified exclusive",
    o.business,
    o.benefit,
    `Claimed ${o.claimed}`,
    o.expires
      ? `Use by ${o.expires}`
      : o.state === "redeemed"
        ? ""
        : "No end date",
    o.claimCode,
    o.redeemed && `Redeemed ${o.redeemed}`,
  ]
    .filter(Boolean)
    .join(" ");
  const label = `${printed}. ${status}.`;
  const cls = ["claimed", "redeemed", "expired"].includes(o.state)
    ? o.state
    : "other";
  const name = o.business.toUpperCase();
  return (
    <StampLink href={href} label={`Open claimed offer. ${label}`}>
      <span
        className={`ppOffer is-${cls}`}
        style={{ "--tilt": `${o.tilt}deg` } as CSSProperties}
      >
        <svg viewBox="0 0 240 160" aria-hidden="true">
          <defs>
            <InkFilter id={`o${id}`} />
          </defs>
          <g filter={`url(#o${id})`}>
            {shape}
            {o.exclusive && (
              <text
                x="120"
                y="30"
                textAnchor="middle"
                className="ppOsTiny"
                fontSize="9.5"
              >
                CERTIFIED EXCLUSIVE
              </text>
            )}{" "}
            <text
              x="120"
              y={o.exclusive ? 52 : 44}
              textAnchor="middle"
              className="ppOsName"
              fontSize={name.length > 22 ? 12 : 15}
              textLength={name.length > 26 ? 200 : undefined}
              lengthAdjust="spacingAndGlyphs"
            >
              {name}
            </text>{" "}
            <text
              x="120"
              y={o.exclusive ? 74 : 68}
              textAnchor="middle"
              className="ppOsBenefit"
              fontSize={o.benefit.length > 24 ? 13 : 16}
              textLength={o.benefit.length > 30 ? 200 : undefined}
              lengthAdjust="spacingAndGlyphs"
            >
              {o.benefit}
            </text>{" "}
            <text
              x="120"
              y="98"
              textAnchor="middle"
              className="ppOsLine"
              fontSize="10.5"
            >
              CLAIMED {o.claimed.toUpperCase()}
            </text>{" "}
            <text
              x="120"
              y="114"
              textAnchor="middle"
              className="ppOsLine"
              fontSize="10.5"
            >
              {o.expires
                ? `USE BY ${o.expires.toUpperCase()}`
                : o.state === "redeemed"
                  ? ""
                  : "NO END DATE"}
            </text>{" "}
            <text
              x="120"
              y="134"
              textAnchor="middle"
              className="ppOsCode"
              fontSize="12.5"
            >
              {o.claimCode}
            </text>{" "}
          </g>
          {o.redeemed && (
            <g
              filter={`url(#o${id})`}
              className="ppOsRedeemed"
              transform="translate(118 96) scale(0.6) rotate(-12 120 80)"
            >
              <rect
                x="38"
                y="62"
                width="164"
                height="34"
                rx="4"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
              />
              <text x="120" y="85" textAnchor="middle" fontSize="13">
                REDEEMED {o.redeemed.toUpperCase()}
              </text>{" "}
            </g>
          )}
        </svg>
      </span>
    </StampLink>
  );
}

/** An RSVP: a ticket with a tear-off stub, stamped GOING. */
function EventStamp({ e, href }: { e: EventStampData; href: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const mark = e.state === "going" ? "GOING" : "RSVP";
  const title = e.title.length > 26 ? e.title.slice(0, 25) + "…" : e.title;
  return (
    <StampLink
      href={href}
      label={`Open event: ${e.title}, ${e.when}${e.where ? `, ${e.where}` : ""}. ${e.state === "going" ? "You are going" : "You RSVPed"}.`}
    >
      <span
        className={`ppEvent is-${e.state}`}
        style={{ "--tilt": `${e.tilt}deg` } as CSSProperties}
      >
        <svg viewBox="0 0 260 120" aria-hidden="true">
          <defs>
            <InkFilter id={`e${id}`} />
          </defs>
          <g filter={`url(#e${id})`}>
            <path
              className="ppEvShape"
              d="M10 4H250a6 6 0 0 1 6 6V48a12 12 0 0 0 0 24V110a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6V72a12 12 0 0 0 0-24V10a6 6 0 0 1 6-6Z"
            />
            <line x1="196" y1="10" x2="196" y2="110" className="ppEvPerf" />
            <text x="18" y="26" className="ppEvTiny" fontSize="8.5">
              EVENT
            </text>
            <text x="18" y="48" className="ppEvTitle" fontSize="16">
              {title}
            </text>
            <text x="18" y="68" className="ppEvLine" fontSize="11">
              {e.when}
            </text>
            {e.where && (
              <text x="18" y="84" className="ppEvLine" fontSize="11">
                {e.where}
              </text>
            )}
            {e.host && (
              <text x="18" y="100" className="ppEvLine" fontSize="10">
                Hosted by {e.host}
              </text>
            )}
          </g>
          <g
            filter={`url(#e${id})`}
            className="ppEvMark"
            transform="translate(226 60) rotate(-84)"
          >
            <rect x="-48" y="-16" width="96" height="30" rx="4" />
            <text
              x="0"
              y="-2"
              textAnchor="middle"
              className="ppEvMarkTop"
              fontSize="11"
            >
              {mark}
            </text>
            <text
              x="0"
              y="9"
              textAnchor="middle"
              className="ppEvMarkDate"
              fontSize="8.5"
            >
              {(e.responded ?? "").toUpperCase()}
            </text>
          </g>
        </svg>
      </span>
    </StampLink>
  );
}

/** Every stamp opens its claim (or event) for this pet. */
function StampLink({
  href,
  label,
  children,
}: {
  href: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <Link className="ppStampLink" to={href} aria-label={label}>
      {children}
    </Link>
  );
}

/* ================= The book ================= */

type Leaf = { front: ReactNode; back: ReactNode };
export type Tab = { key: string; label: string; spread: number };

export function buildBook(r: PetRecord, photo?: string) {
  const seq = [
    { key: "health", label: "Health" },
    { key: "home", label: "Home" },
    { key: "care", label: "Care" },
    { key: "guardian", label: "Guardian" },
    ...(r.certification ? [{ key: "cert", label: "Certified" }] : []),
    { key: "journey", label: "Journey" },
    { key: "offers", label: "Offers" },
    { key: "events", label: "Events" },
    { key: "next", label: "More" },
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
        return <CertificationPage r={r} num={num} />;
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
  const pages = seq.map((s, i) => ({ ...s, node: render(s.key, i + 1) }));
  const leaves: Leaf[] = [
    {
      front: r.edition === "certified" ? <CertifiedCover /> : <StandardCover />,
      back: <IdentityPage r={r} photo={photo} />,
    },
  ];
  for (let i = 0; i + 1 < pages.length; i += 2)
    leaves.push({ front: pages[i].node, back: pages[i + 1].node });
  const basePage =
    pages.length % 2 === 1 ? (
      pages[pages.length - 1].node
    ) : (
      <NotesPage r={r} num={pages.length + 1} />
    );
  // Page k (0-based after identity) sits on spread floor((k + 1) / 2) + 1.
  const tabs: Tab[] = [
    { key: "identity", label: "Identity", spread: 1 },
    ...pages.map((p, k) => ({
      key: p.key,
      label: p.label,
      spread: Math.floor((k + 1) / 2) + 1,
    })),
  ];
  const certSpread = tabs.find((t) => t.key === "cert")?.spread;
  return { leaves, basePage, tabs, certSpread };
}

export function Book3D({
  edition,
  leaves,
  basePage,
  page,
  onOpen,
  pressing,
  zoom,
  onZoom,
}: {
  edition: PetRecord["edition"];
  leaves: Leaf[];
  basePage: ReactNode;
  page: number;
  onOpen: () => void;
  pressing: boolean;
  zoom: "L" | "R" | null;
  onZoom: (side: "L" | "R" | null) => void;
}) {
  const n = leaves.length;
  const phone = useMedia("(max-width: 639px)");
  const closeRef = useRef<HTMLButtonElement>(null);
  const left = page > 0 ? leaves[page - 1].back : null;
  const right = page > 0 ? (page < n ? leaves[page].front : basePage) : null;
  useEffect(() => {
    if (!zoom) return;
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onZoom(null);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [zoom, onZoom]);
  const tapZoom = (side: "L" | "R") => (e: ReactMouseEvent) => {
    if (!phone || page === 0 || (e.target as HTMLElement).closest("a, button"))
      return;
    e.stopPropagation();
    onZoom(side);
  };
  return (
    <div className="ppViewport">
      {zoom && (
        <div
          className="ppZoom"
          role="dialog"
          aria-modal="true"
          aria-label={
            zoom === "L" ? "Left page, enlarged" : "Right page, enlarged"
          }
          onClick={() => onZoom(null)}
        >
          <div
            className={`ppStage is-${edition} ppZoomBox`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`ppFace ${zoom === "L" ? "is-back" : "is-front"}`}>
              {zoom === "L" ? left : right}
            </div>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="ppZoomClose"
            onClick={() => onZoom(null)}
          >
            <X aria-hidden="true" /> Close
          </button>
        </div>
      )}
      <div
        className={`ppStage is-${edition} ${page > 0 ? "is-open" : ""} ${pressing ? "is-pressing" : ""}`}
        inert={zoom !== null}
      >
        <div className="ppBook" onClick={page === 0 ? onOpen : undefined}>
          <span className="ppFloorShadow" aria-hidden="true" />
          <span className="ppBackBoard" aria-hidden="true" />
          <span className="ppSpine" aria-hidden="true" />
          <span className="ppEdge is-fore" aria-hidden="true" />
          <span className="ppEdge is-foot" aria-hidden="true" />
          <span className="ppEdge is-head" aria-hidden="true" />
          <div
            className="ppLeaf is-base"
            inert={page !== n}
            aria-hidden={page !== n}
            onClick={tapZoom("R")}
            style={
              { "--lt": `translateZ(${-(n + 1) * 0.7}px)` } as CSSProperties
            }
          >
            {basePage}
          </div>
          {leaves.map((l, i) => {
            const turned = page > i;
            const z = turned
              ? `rotateY(${-(179.4 - i * 0.5)}deg) translateZ(${-(i + 1) * 0.7}px)`
              : `translateZ(${i === 0 ? 1.2 : -(i * 0.7)}px)`;
            const frontShown = !turned && page === i;
            const backShown = turned && page === i + 1;
            return (
              <div
                key={i}
                className={`ppLeaf ${i === 0 ? "is-cover" : ""}`}
                style={
                  {
                    "--lt": z,
                    zIndex: turned ? i + 1 : n - i + 1,
                  } as CSSProperties
                }
              >
                <div
                  className="ppFace is-front"
                  inert={!frontShown}
                  aria-hidden={!frontShown}
                  onClick={i > 0 ? tapZoom("R") : undefined}
                >
                  {l.front}
                </div>
                <div
                  className="ppFace is-back"
                  inert={!backShown}
                  aria-hidden={!backShown}
                  onClick={tapZoom("L")}
                >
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
