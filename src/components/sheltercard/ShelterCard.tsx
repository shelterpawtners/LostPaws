/**
 * The ShelterCARD card (issue 610 P1, locked design 2026-12-17, decisions D1-D14).
 * Front: pet name, "Adopted from" + shelter, the whole ShelterPawtners mark with
 * "Shelter" + violet CARD tag, the CARD line and ten house punches the app fills.
 * Back: photo, Certified Shelter Pet badge, details, QR, shelter strip and fine
 * print. Under 900 px one face shows with a flip button; from 900 px both faces
 * sit side by side. Sizes scale with the card (container units in
 * sheltercard.css), so the card keeps its proportions at every width.
 */
import qrcode from "qrcode-generator";
import { useId, useMemo, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { BrandMark } from "../../design/ui";
import {
  punchSummary,
  type PunchState,
  type ShelterCardModel,
} from "../../lib/sheltercard-card";
import { CertifiedSeal } from "./CertifiedSeal";
import { FoundingPunch } from "./FoundingPunch";
import "./sheltercard.css";
import "./shelter-strip.css";

const WIDE = "(min-width: 900px)";

function useWide() {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(WIDE);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

/** The house from our mark, closed so it can be filled as a punch. */
const HOUSE =
  "M3 11.2 L6.6 8.2 V4.4 H9.3 V5.9 L12 3.6 L21 11.2 V20.4 Q21 22 19.4 22 H4.6 Q3 22 3 20.4 Z";

function Punch({ state }: { state: PunchState }) {
  return (
    <svg
      className={`scPunch scPunch--${state}`}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path d={HOUSE} />
    </svg>
  );
}

function Check({ className }: { className: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="m8 12 3 3 5-6" />
    </svg>
  );
}

/** The QR as our own SVG paths (no injected markup). Dark modules on light. */
function QrSvg({ value, label }: { value: string; label: string }) {
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(value);
    qr.make();
    const count = qr.getModuleCount();
    let d = "";
    for (let r = 0; r < count; r++)
      for (let c = 0; c < count; c++)
        if (qr.isDark(r, c)) d += `M${c + 2} ${r + 2}h1v1h-1z`;
    return { size: count + 4, path: d };
  }, [value]);
  return (
    <svg
      className="scQr"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      data-qr-value={value}
    >
      <rect className="scQr__bg" width={size} height={size} />
      <path className="scQr__fg" d={path} />
    </svg>
  );
}

function ShelterBadge({
  model,
  small = false,
}: {
  model: ShelterCardModel;
  small?: boolean;
}) {
  const cls = ["scShelterBadge", small && "scShelterBadge--small"]
    .filter(Boolean)
    .join(" ");
  return model.shelterLogoSrc ? (
    <img className={cls} src={model.shelterLogoSrc} alt="" />
  ) : (
    <span className={cls} aria-hidden="true">
      {model.shelterInitials}
    </span>
  );
}

export function ShelterCardFront({
  model,
  fromLabel = "Adopted from",
}: {
  model: ShelterCardModel;
  /** Words before the shelter's name, where no adoption can be claimed. */
  fromLabel?: string;
}) {
  const edition = model.edition;
  // The adoption shelter when we know it; otherwise the edition's local shelter.
  const local = !model.shelter && edition;
  const shelter = model.shelter ?? edition?.shelter;
  return (
    <div className="scFace__card scFront">
      <div className="scFront__top">
        {edition ? (
          <div className="scFront__who">
            <p className="scFront__pet">{model.petName}</p>
            <p className="scFront__edition">{edition.label}</p>
          </div>
        ) : (
          <p className="scFront__pet">{model.petName}</p>
        )}
        {shelter && (
          <div className="scFront__from">
            <p className="scFront__fromText">
              {local ? "Local shelter" : fromLabel} <strong>{shelter}</strong>
            </p>
            {local ? (
              edition.shelterLogoSrc ? (
                <img
                  className="scShelterBadge"
                  src={edition.shelterLogoSrc}
                  alt=""
                />
              ) : (
                <span className="scShelterBadge" aria-hidden="true">
                  {edition.shelterInitials}
                </span>
              )
            ) : (
              <ShelterBadge model={model} />
            )}
          </div>
        )}
      </div>
      <div className="scFront__mid">
        <p className="scLockup" role="img" aria-label="ShelterCARD">
          <BrandMark className="scLockup__mark" size={104} />
          <span className="scLockup__word" aria-hidden="true">
            <span className="scLockup__shelter">Shelter</span>
            <span className="scLockup__tag">CARD</span>
          </span>
        </p>
        <p className="scFront__line">
          <Check className="scFront__check" />
          <span>
            <strong>C</strong>ertified <strong>A</strong>doption{" "}
            <strong>R</strong>eward <strong>D</strong>iscounts
          </span>
        </p>
      </div>
      {model.punches.length > 0 && (
        <div
          className="scPunches"
          role="img"
          aria-label={`${punchSummary(model)}. One punch for each redeemed offer.`}
        >
          {model.punches.map((state, i) => (
            <Punch key={i} state={state} />
          ))}
        </div>
      )}
      {/* `adopted` is only ever false on the public view of a pet still in the
          shelter; the seal says "Adopted", so it stays off there. */}
      {model.status === "certified" && model.adopted !== false && (
        <CertifiedSeal compact className="scFront__seal" />
      )}
      {/* Says when the Guardian joined, nothing about the adoption. */}
      {model.founding && <FoundingPunch />}
    </div>
  );
}

/** The shelter's published page. No `href` means it has none to open. */
export type ShelterPageLink = { href?: string };

const STRIP_LINE = "Adopt, volunteer or donate directly to the shelter.";

export function ShelterCardBack({
  model,
  qrValue,
  qrText,
  shelterPage,
}: {
  model: ShelterCardModel;
  qrValue?: string;
  /** For example cards, whose QR opens a page other than an adoption check. */
  qrText?: string;
  /** Left out on example cards, which have no shelter page to look up. */
  shelterPage?: ShelterPageLink;
}) {
  const shelterName = <strong>{model.shelter ?? "Your shelter"}</strong>;
  return (
    <div className="scFace__card scBack">
      <div className="scBack__main">
        <div className="scBack__photoCol">
          {model.photoSrc ? (
            <img
              className="scBack__photo"
              src={model.photoSrc}
              alt={`Photo of ${model.petName}`}
            />
          ) : (
            <span className="scBack__photo scBack__photo--empty">
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d={HOUSE} />
              </svg>
            </span>
          )}
          {model.status === "certified" && (
            <CertifiedSeal compact className="scBack__seal" />
          )}
        </div>
        <div className="scBack__details">
          <p className="scBack__name">{model.petName}</p>
          <dl className="scBack__list">
            {model.petLine && (
              <>
                <dt>Pet</dt>
                <dd>{model.petLine}</dd>
              </>
            )}
            {model.confirmed && (
              <>
                <dt>Confirmed</dt>
                <dd>{model.confirmed}</dd>
              </>
            )}
            {(model.shelter ?? model.origin) && (
              <>
                <dt>From</dt>
                <dd>{model.shelter ?? model.origin}</dd>
              </>
            )}
            {model.guardianName && (
              <>
                <dt>Guardian</dt>
                <dd>{model.guardianName}</dd>
              </>
            )}
            {model.code && (
              <>
                <dt>Card</dt>
                <dd className="scBack__code">{model.code}</dd>
              </>
            )}
          </dl>
        </div>
        <div className="scBack__qr">
          {qrValue && (
            <QrSvg
              value={qrValue}
              label={
                qrText
                  ? `QR code: ${qrText}`
                  : `QR code to check ${model.petName}’s adoption`
              }
            />
          )}
          <span className="scBack__qrLabel">
            {qrText ?? "Scan to check the adoption"}
          </span>
          <span className="scBack__count">{punchSummary(model)}</span>
        </div>
      </div>
      <div className="scBack__strip">
        <ShelterBadge model={model} small />
        {shelterPage?.href ? (
          <Link
            className="scBack__shelter scBack__shelter--link"
            to={shelterPage.href}
          >
            {shelterName}
            <span>{STRIP_LINE}</span>
          </Link>
        ) : (
          <p className="scBack__shelter">
            {shelterName}
            {!shelterPage && <span>{STRIP_LINE}</span>}
          </p>
        )}
        <p className="scBack__fine">
          Not a credit or debit card. No cash value. Offers follow each
          business’s terms.
        </p>
      </div>
    </div>
  );
}

export function ShelterCard({
  model,
  qrValue,
  shelterPage,
}: {
  model: ShelterCardModel;
  qrValue?: string;
  shelterPage?: ShelterPageLink;
}) {
  const wide = useWide();
  const [back, setBack] = useState(false);
  const id = useId();
  const showFront = wide || !back;
  const showBack = wide || back;
  return (
    <div className="scCard" data-testid="sheltercard">
      <div className="scCard__stage">
        <section
          className="scFace scFace--front"
          aria-label={`${model.petName}’s ShelterCARD, front`}
          id={`${id}-front`}
          hidden={!showFront}
        >
          <ShelterCardFront model={model} />
        </section>
        <section
          className="scFace scFace--back"
          aria-label={`${model.petName}’s ShelterCARD, back`}
          id={`${id}-back`}
          hidden={!showBack}
        >
          <ShelterCardBack
            model={model}
            qrValue={qrValue}
            shelterPage={shelterPage}
          />
        </section>
      </div>
      {!wide && (
        <button
          type="button"
          className="scCard__flip"
          aria-pressed={back}
          aria-controls={`${id}-front ${id}-back`}
          onClick={() => setBack((b) => !b)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5" />
          </svg>
          Show the back
        </button>
      )}
    </div>
  );
}
