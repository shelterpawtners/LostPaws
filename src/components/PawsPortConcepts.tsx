/**
 * LOCAL EXPLORATION ONLY (#556, #398). Eight PawsPort book concepts.
 * CSS 3D transforms and SVG filters only: works in Safari, Chrome, Firefox
 * and Android. No new dependencies. Reduced motion: books open instantly.
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import "./pawsport-concepts.css";

const base = import.meta.env.BASE_URL;
const MARK = `${base}brand/sp/sp-D-mark-currentcolor.svg`;
const PHOTO = `${base}images/placeholder/guardian-hero.webp`;

/* ---------- Shared pieces ---------- */

function wavePath(w: number, h: number, lines: number, amp: number, freq: number) {
  let d = "";
  for (let i = 0; i < lines; i++) {
    const y0 = (h * (i + 0.5)) / lines;
    d += `M0 ${y0.toFixed(1)}`;
    for (let x = 4; x <= w; x += 4) {
      const y = y0 + amp * Math.sin(x * freq + i * 0.55) + amp * 0.45 * Math.sin(x * freq * 2.7 + i * 1.3);
      d += ` L${x} ${y.toFixed(1)}`;
    }
  }
  return d;
}
function rosettePath(R: number, r: number, k: number, turns: number) {
  let d = "";
  for (let t = 0; t <= Math.PI * 2 * turns; t += 0.03) {
    const x = (R - r) * Math.cos(t) + k * Math.cos(((R - r) / r) * t);
    const y = (R - r) * Math.sin(t) - k * Math.sin(((R - r) / r) * t);
    d += `${d ? "L" : "M"}${(x + 120).toFixed(1)} ${(y + 120).toFixed(1)}`;
  }
  return d;
}
const WAVES = wavePath(400, 560, 34, 5, 0.035);
const ROSETTE = rosettePath(96, 26, 44, 13);

/** Security-print background, the material every real passport page has. */
function Guilloche({ rosette = false }: { rosette?: boolean }) {
  return (
    <svg className="pcGuilloche" viewBox="0 0 400 560" preserveAspectRatio="none" aria-hidden="true">
      <path d={WAVES} />
      {rosette && <path d={ROSETTE} transform="translate(80 160)" className="pcRosette" />}
    </svg>
  );
}

function Mark({ className = "" }: { className?: string }) {
  return <span className={`pcMark ${className}`} aria-hidden="true" />;
}

/** The Shelter Certified Stamp. Ink edges and wear come from SVG filters. */
export function CertifiedStamp({ className = "", foil = false }: { className?: string; foil?: boolean }) {
  const id = useId().replace(/:/g, "");
  return (
    <span className={`pcStamp ${foil ? "is-foil" : ""} ${className}`} role="img" aria-label="Shelter Certified Stamp, issued by ShelterPawtners">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <defs>
          <filter id={`ink${id}`} x="-8%" y="-8%" width="116%" height="116%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="2.6" result="rough" />
            <feTurbulence type="fractalNoise" baseFrequency="1.9" numOctaves="1" seed="11" result="s" />
            <feColorMatrix in="s" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3.4 2.35" result="m" />
            <feComposite in="rough" in2="m" operator="in" />
          </filter>
          <path id={`top${id}`} d="M 30 100 A 70 70 0 0 1 170 100" />
          <path id={`bot${id}`} d="M 38 100 A 62 62 0 0 0 162 100" />
          <mask id={`mk${id}`} style={{ maskType: "alpha" } as CSSProperties}>
            <image href={MARK} x="68" y="70" width="64" height="54" />
          </mask>
        </defs>
        <g filter={foil ? undefined : `url(#ink${id})`}>
          <circle cx="100" cy="100" r="94" className="pcStampRing" />
          <circle cx="100" cy="100" r="86" className="pcStampThin" />
          <circle cx="100" cy="100" r="50" className="pcStampThin" />
          <text className="pcStampText">
            <textPath href={`#top${id}`} startOffset="50%" textAnchor="middle">SHELTER CERTIFIED</textPath>
          </text>
          <text className="pcStampText is-small">
            <textPath href={`#bot${id}`} startOffset="50%" textAnchor="middle">ISSUED BY SHELTERPAWTNERS</textPath>
          </text>
          <rect x="68" y="70" width="64" height="54" fill="currentColor" mask={`url(#mk${id})`} />
          <text x="100" y="140" textAnchor="middle" className="pcStampDate">VERIFIED ADOPTION</text>
          <circle cx="22" cy="100" r="3" fill="currentColor" />
          <circle cx="178" cy="100" r="3" fill="currentColor" />
        </g>
      </svg>
    </span>
  );
}

function EmptySeal() {
  return (
    <span className="pcEmptySeal">
      <span>Reserved for Certified Shelter Pets</span>
    </span>
  );
}

function Photo({ className = "" }: { className?: string }) {
  return <img className={`pcPhoto ${className}`} src={PHOTO} alt="Biscuit, an adopted dog, looking up at her Guardian" />;
}

function Fields({ compact = false }: { compact?: boolean }) {
  const rows: [string, string][] = compact
    ? [["Species", "Dog"], ["Adopted", "8 Nov 2026"], ["Shelter", "Your shelter or rescue"]]
    : [["Name", "Biscuit"], ["Species", "Dog, mixed breed"], ["Adopted", "8 Nov 2026"], ["Shelter", "Your shelter or rescue"], ["Guardian", "Private"]];
  return (
    <dl className="pcFields">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Mrz() {
  return (
    <p className="pcMrz" aria-label="Machine-readable line, example">
      <span>PP&lt;SPW&lt;BISCUIT&lt;&lt;SHELTER&lt;CERTIFIED&lt;&lt;&lt;</span>
      <span>SP0001847&lt;MI&lt;2611087&lt;DOG&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;04</span>
    </p>
  );
}

function Example() {
  return <span className="pcExample">Example</span>;
}

/* ---------- Book mechanics ---------- */

function useBook(defaultOpen = false) {
  const [open, setOpen] = useState(defaultOpen);
  return { open, toggle: () => setOpen((o) => !o), setOpen };
}

function BookControls({ open, toggle, label, extra }: { open: boolean; toggle: () => void; label: string; extra?: ReactNode }) {
  return (
    <div className="pcControls">
      <button type="button" className="pcBtn" aria-pressed={open} onClick={toggle}>
        {open ? `Close ${label}` : `Open ${label}`}
      </button>
      {extra}
    </div>
  );
}

/** Horizontal passport: the cover hinges on the left spine. */
function HBook({
  open,
  onToggle,
  cover,
  inside,
  page,
  theme,
  className = "",
}: {
  open: boolean;
  onToggle: () => void;
  cover: ReactNode;
  inside: ReactNode;
  page: ReactNode;
  theme: string;
  className?: string;
}) {
  return (
    <div className={`pcStage ${open ? "is-open" : ""} ${theme} ${className}`}>
      <div className="pcBook" onClick={onToggle}>
        <div className="pcPage pcPageRight" aria-hidden={!open}>
          {page}
        </div>
        <div className="pcCover">
          <div className="pcFace pcFront" aria-hidden={open}>
            {cover}
          </div>
          <div className="pcFace pcBack" aria-hidden={!open}>
            {inside}
          </div>
        </div>
      </div>
    </div>
  );
}

function ClothCover({ title = "PawsPort", sub = "ShelterPawtners", mark = true, children }: { title?: string; sub?: string; mark?: boolean; children?: ReactNode }) {
  return (
    <div className="pcCloth">
      <span className="pcCoverIssuer">{sub}</span>
      {mark && <Mark className="pcCoverMark" />}
      <span className="pcCoverTitle">{title}</span>
      {children}
      <span className="pcChip" aria-hidden="true" />
    </div>
  );
}

function IdentityPage({ withMrz = true }: { withMrz?: boolean }) {
  return (
    <div className="pcPaper pcIdentity">
      <Guilloche />
      <Example />
      <p className="pcPageHead">Pet identity</p>
      <div className="pcIdGrid">
        <Photo />
        <Fields compact />
      </div>
      <p className="pcName">Biscuit</p>
      {withMrz && <Mrz />}
    </div>
  );
}

function CertPage({ certified = true }: { certified?: boolean }) {
  return (
    <div className="pcPaper pcCertPage">
      <Guilloche rosette />
      <p className="pcPageHead">Shelter certification</p>
      <div className="pcStampSlot">{certified ? <CertifiedStamp className="pcPress" /> : <EmptySeal />}</div>
      <p className="pcCertNote">
        {certified
          ? "Issued by ShelterPawtners after the shelter confirmed this adoption."
          : "Issued only after a shelter confirms the adoption."}
      </p>
    </div>
  );
}

/* ---------- Concepts ---------- */

function Concept1() {
  const b = useBook();
  return (
    <>
      <HBook theme="t-navy" open={b.open} onToggle={b.toggle} cover={<ClothCover />} inside={<IdentityPage />} page={<CertPage />} />
      <BookControls {...b} label="Navy Classic" />
    </>
  );
}

function Concept2() {
  const b = useBook();
  return (
    <>
      <HBook
        theme="t-violet"
        open={b.open}
        onToggle={b.toggle}
        cover={
          <ClothCover mark={false}>
            <span className="pcRecess">
              <CertifiedStamp foil />
            </span>
          </ClothCover>
        }
        inside={
          <div className="pcPaper pcEndpaper">
            <p className="pcLetter">
              This PawsPort is issued by ShelterPawtners to a <strong>Certified Shelter Pet</strong>, after the shelter confirmed the adoption.
            </p>
            <Mark className="pcEndMark" />
          </div>
        }
        page={
          <div className="pcPaper pcAccess">
            <Guilloche />
            <Example />
            <p className="pcPageHead">Exclusive access</p>
            <ul className="pcAccessList">
              <li>A Certified Shelter Pet reward on every participating offer</li>
              <li>Offers that are only for Certified Shelter Pets</li>
              <li>Your pet’s adoption record, confirmed by the shelter</li>
            </ul>
            <p className="pcFine">Each offer shows its own terms and dates.</p>
          </div>
        }
      />
      <BookControls {...b} label="Certified Violet" />
    </>
  );
}

function Concept3() {
  const b = useBook();
  return (
    <>
      <div className={`pcVStage t-navy ${b.open ? "is-open" : ""}`}>
        <div className="pcVBook" onClick={b.toggle}>
          <div className="pcPage pcVPage" aria-hidden={!b.open}>
            <div className="pcPaper pcVLower">
              <Guilloche />
              <Fields compact />
              <div className="pcVStamp">
                <CertifiedStamp className="pcPress" />
              </div>
            </div>
          </div>
          <div className="pcVCover">
            <div className="pcFace pcFront" aria-hidden={b.open}>
              <ClothCover />
            </div>
            <div className="pcFace pcVBack" aria-hidden={!b.open}>
              <div className="pcPaper pcVUpper">
                <Example />
                <Photo className="is-wide" />
                <p className="pcName">Biscuit</p>
              </div>
            </div>
          </div>
        </div>
      </div>
      <BookControls {...b} label="Pocket Flip" />
    </>
  );
}

const LEAVES = ["Identity", "Certification", "Offers", "Care"] as const;
const LEAF_PAGE = [1, 1, 2, 3];

function Concept4() {
  const [page, setPage] = useState(0); // number of leaves turned (0 = closed)
  const leaves: { front: ReactNode; back: ReactNode }[] = [
    { front: <ClothCover />, back: <IdentityPage withMrz={false} /> },
    { front: <CertPage />, back: <MerchantPageLeft /> },
    { front: <MerchantPageRight />, back: <CarePage /> },
  ];
  const n = leaves.length;
  return (
    <>
      <div className={`pcStage t-navy pcTurner ${page > 0 ? "is-open" : ""}`}>
        <div className="pcBook">
          <div className="pcPage pcPageRight">
            <div className="pcPaper pcBackPage">
              <Guilloche />
              <p className="pcFine">Pages are added as your pet’s story grows.</p>
            </div>
          </div>
          {leaves.map((l, i) => {
            const turned = page > i;
            return (
              <div
                key={i}
                className={`pcCover pcLeaf ${turned ? "is-turned" : ""}`}
                style={{ zIndex: turned ? i + 1 : n - i + 1, transform: turned ? `rotateY(${-(179.6 - i * 0.7)}deg) translateZ(${-(i + 1) * 0.6}px)` : `translateZ(${(n - i) * 0.6}px)` } as CSSProperties}
                onClick={() => setPage(turned ? i : i + 1)}
              >
                <div className="pcFace pcFront" aria-hidden={turned || page !== i}>
                  {l.front}
                </div>
                <div className="pcFace pcBack" aria-hidden={!turned || page !== i + 1}>
                  {l.back}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="pcControls">
        <div className="pcTabs" role="group" aria-label="PawsPort pages">
          {LEAVES.map((t, i) => (
            <button key={t} type="button" className="pcTab" aria-pressed={page === LEAF_PAGE[i]} onClick={() => setPage(LEAF_PAGE[i])}>
              {t}
            </button>
          ))}
        </div>
        <button type="button" className="pcBtn" onClick={() => setPage(0)} disabled={page === 0}>
          Close
        </button>
      </div>
    </>
  );
}

function MerchantStamp({ name, state }: { name: string; state: "claimed" | "redeemed" }) {
  return (
    <span className={`pcMerchant is-${state}`}>
      <span className="pcMerchantName">{name}</span>
      <span className="pcMerchantState">{state === "redeemed" ? "Redeemed" : "Claimed"}</span>
    </span>
  );
}
function MerchantPageLeft() {
  return (
    <div className="pcPaper pcOffers">
      <Guilloche />
      <p className="pcPageHead">Offers</p>
      <div className="pcMerchantGrid">
        <MerchantStamp name="Example Groomer" state="redeemed" />
        <MerchantStamp name="Example Pet Store" state="claimed" />
      </div>
      <p className="pcFine">Business stamps record offers. They are separate from the Shelter Certified Stamp.</p>
    </div>
  );
}
function MerchantPageRight() {
  return (
    <div className="pcPaper pcOffers">
      <Guilloche />
      <div className="pcMerchantGrid">
        <MerchantStamp name="Example Vet Clinic" state="claimed" />
      </div>
      <p className="pcFine">Claimed stamps stay grey until the business confirms the visit.</p>
    </div>
  );
}
function CarePage() {
  return (
    <div className="pcPaper pcCare">
      <Guilloche />
      <p className="pcPageHead">Care</p>
      <Fields compact />
      <p className="pcFine">Private by default. You decide who sees each page.</p>
    </div>
  );
}

function Concept5() {
  const std = useBook();
  const cert = useBook();
  return (
    <div className="pcEditions">
      <figure>
        <HBook theme="t-sage" className="is-small" open={std.open} onToggle={std.toggle} cover={<ClothCover />} inside={<IdentityPage withMrz={false} />} page={<CertPage certified={false} />} />
        <figcaption>
          <strong>Every pet</strong> can carry a PawsPort.
        </figcaption>
        <BookControls {...std} label="PawsPort" />
      </figure>
      <figure>
        <HBook
          theme="t-violet"
          className="is-small"
          open={cert.open}
          onToggle={cert.toggle}
          cover={
            <ClothCover mark={false}>
              <span className="pcRecess">
                <CertifiedStamp foil />
              </span>
            </ClothCover>
          }
          inside={<IdentityPage withMrz={false} />}
          page={<CertPage />}
        />
        <figcaption>
          Only <strong>Certified Shelter Pets</strong> receive the Stamp.
        </figcaption>
        <BookControls {...cert} label="certified PawsPort" />
      </figure>
    </div>
  );
}

function Concept6() {
  const [pressed, setPressed] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setPressed(true), { threshold: 0.7 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <>
      <div ref={ref} className={`pcDesk ${pressed ? "is-pressed" : ""}`}>
        <div className="pcSpread">
          <div className="pcSpreadPage">
            <IdentityPage />
          </div>
          <div className="pcSpreadPage">
            <div className="pcPaper pcCertPage">
              <Guilloche rosette />
              <p className="pcPageHead">Shelter certification</p>
              <div className="pcStampSlot pcDrop">
                <CertifiedStamp />
              </div>
              <p className="pcIssued">Issued 8 Nov 2026 · ShelterPawtners</p>
            </div>
          </div>
        </div>
      </div>
      <div className="pcControls">
        <button type="button" className="pcBtn" onClick={() => { setPressed(false); requestAnimationFrame(() => requestAnimationFrame(() => setPressed(true))); }}>
          Press the Stamp again
        </button>
      </div>
    </>
  );
}

function Concept7() {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  return (
    <div
      className="pcHero"
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setTilt({ x: ((e.clientX - r.left) / r.width - 0.5) * 10, y: ((e.clientY - r.top) / r.height - 0.5) * -8 });
      }}
      onPointerLeave={() => setTilt({ x: 0, y: 0 })}
    >
      <div className="pcHeroCopy">
        <p className="pcHeroH">Shelter adoption, rewarded.</p>
        <p className="pcHeroP">Every Certified Shelter Pet gets a PawsPort with the Shelter Certified Stamp. It unlocks rewards from participating businesses that only Certified Shelter Pets can get.</p>
        <span className="pcHeroCta">See how Guardians save</span>
      </div>
      <div className="pcHeroBook" style={{ "--tx": `${tilt.x}deg`, "--ty": `${tilt.y}deg` } as CSSProperties}>
        <HBook theme="t-violet is-ajar" open={false} onToggle={() => {}} cover={<ClothCover />} inside={<IdentityPage withMrz={false} />} page={<CertPage />} />
        <span className="pcHeroShadow" aria-hidden="true" />
      </div>
    </div>
  );
}

function Concept8() {
  const b = useBook();
  return (
    <>
      <HBook
        theme="t-teal pcWindowBook"
        open={b.open}
        onToggle={b.toggle}
        cover={
          <div className="pcCloth pcWindowCloth">
            <span className="pcCoverIssuer">ShelterPawtners</span>
            <span className="pcWindowHole" aria-hidden="true" />
            <span className="pcCoverTitle">PawsPort</span>
          </div>
        }
        inside={
          <div className="pcPaper pcEndpaper is-stamp pcWindowMask">
            <CertifiedStamp className="pcPress" />
            <p className="pcLetter">
              <strong>Biscuit</strong> is a Certified Shelter Pet.
            </p>
          </div>
        }
        page={
          <div className="pcPaper pcWindowPage">
            <Guilloche />
            <Example />
            <Photo className="pcWindowPhoto" />
            <p className="pcName">Biscuit</p>
            <Fields compact />
          </div>
        }
      />
      <BookControls {...b} label="Window Cover" />
    </>
  );
}

const concepts: { title: string; why: string; el: () => ReactNode; dark?: boolean }[] = [
  { title: "Navy Classic", why: "The closest to a real passport: navy bookcloth, a debossed mark, an identity page with a machine-readable line, and the Stamp pressed onto the facing page as it opens.", el: Concept1 },
  { title: "Certified Violet", why: "The cover itself carries the Stamp in a debossed recess, so certification shows before you open it. The inside explains what the Stamp unlocks.", el: Concept2 },
  { title: "Pocket Flip", why: "Opens upward like a phone in your hand. The most natural fit for a phone screen: the photo on top, details and the Stamp below.", el: Concept3 },
  { title: "Page Turner", why: "A working book: tabs turn real pages (Identity, Certification, Offers, Care). Business stamps sit on their own pages, clearly apart from the Shelter Certified Stamp.", el: Concept4 },
  { title: "Two Editions", why: "Tells the exclusivity story at a glance: every pet can have a PawsPort, only Certified Shelter Pets get the Stamp.", el: Concept5 },
  { title: "The Stamp Moment", why: "An open PawsPort lying on the page. The Stamp drops and presses in as you scroll to it, then the issue date appears. The signature moment for the PawsPort page.", el: Concept6 },
  { title: "Home Hero", why: "How the PawsPort could live in the navy home hero: a book resting ajar that tilts gently toward your pointer.", el: Concept7, dark: true },
  { title: "Window Cover", why: "A die-cut window in the cover shows the pet’s photo before you open it. The pet leads, and the inside cover carries the Stamp.", el: Concept8 },
];

export function PawsPortConcepts() {
  return (
    <div className="pcGallery">
      <div className="pcIntro sp-container">
        <h1>PawsPort concepts</h1>
        <p>
          Local exploration only, not live. Eight ways the PawsPort could look and open. Every concept works on iPhone, Android and desktop. Tap a book or its button to open it. Names and details are examples.
        </p>
      </div>
      {concepts.map((c, i) => {
        const El = c.el;
        return (
          <section key={c.title} className={`pcConcept ${c.dark ? "is-dark" : ""}`} aria-labelledby={`pc-${i}`}>
            <div className="sp-container pcConceptInner">
              <div className="pcConceptText">
                <h2 id={`pc-${i}`}>
                  <span className="pcNum">{i + 1}</span> {c.title}
                </h2>
                <p>{c.why}</p>
              </div>
              <div className="pcConceptDemo">
                <El />
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
