import { Badge, Button, Card, Field, PageHeader } from "../design/ui";
import "./redemption-flow.css";
import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { benefitDescription } from "../lib/offer-benefits";
import type { Database } from "../../supabase/types/database";
import { parseMoneyMinor } from "../lib/currency";
import { supabase as db } from "../lib/supabase";
import { RecentRedemptions } from "./RecentRedemptions";
import { HOUSE, PunchBurst, PunchTool } from "./sheltercard-motion/PunchMoment";

type ValidatedClaim =
  Database["public"]["Functions"]["validate_redemption_code"]["Returns"][number];

function appliesTo(claim: ValidatedClaim) {
  return (
    claim.claimed_item_name ||
    claim.scope_group_name ||
    claim.scope_item_names?.join(", ") ||
    (claim.scope_kind === "all" ? "Everything the business sells" : "")
  );
}

export function RedemptionFlow() {
  const params = useParams(),
    [code, setCode] = useState(params.code || ""),
    [claim, setClaim] = useState<ValidatedClaim | null>(null),
    [busy, setBusy] = useState(false),
    [rateLimited, setRateLimited] = useState(false),
    inFlight = useRef(false),
    validatedCode = useRef(""),
    [status, setStatus] = useState(""),
    [punched, setPunched] = useState(0),
    [scanning, setScanning] = useState(false),
    [regularPrice, setRegularPrice] = useState(""),
    [amountPaid, setAmountPaid] = useState(""),
    [currencyCode, setCurrencyCode] = useState("USD"),
    [referenceKind, setReferenceKind] = useState(""),
    [referenceSource, setReferenceSource] = useState(""),
    [evidenceReference, setEvidenceReference] = useState(""),
    [customerAttestation, setCustomerAttestation] = useState("unknown"),
    video = useRef<HTMLVideoElement>(null),
    stream = useRef<MediaStream | null>(null);
  const statusLine = useRef<HTMLParagraphElement>(null);
  function stopCamera() {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    setScanning(false);
  }
  function clearValidation() {
    validatedCode.current = "";
    setClaim(null);
    // Sale details belong to one customer; never carry them to the next code.
    setRegularPrice("");
    setAmountPaid("");
    setCurrencyCode("USD");
    setReferenceKind("");
    setReferenceSource("");
    setEvidenceReference("");
    setCustomerAttestation("unknown");
  }

  function showRateLimit(message: string) {
    clearValidation();
    setStatus(message);
    setRateLimited(true);
  }

  async function validate(value = code) {
    if (!db || !value.trim() || inFlight.current || rateLimited) return;
    clearValidation();
    inFlight.current = true;
    setBusy(true);
    try {
      const { data, error } = await db.rpc("validate_redemption_code", {
        p_code: value.trim(),
      });
      if (error?.hint === "too_many_attempts") {
        showRateLimit(error.message);
      } else if (error) {
        setStatus("We could not check the code. Please try again.");
      } else if (!data?.[0]) {
        setStatus(
          "Check the code and try again. It may be used, expired, replaced by a newer code, or for another business.",
        );
      } else {
        validatedCode.current = value.trim();
        setClaim(data[0]);
        setPunched(0);
        setStatus("Valid code. Mark it used once the customer gets the offer.");
      }
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }
  useEffect(() => {
    if (params.code) {
      setCode(params.code);
      void validate(params.code);
    }
    return stopCamera;
  }, [params.code]);

  useEffect(() => {
    if (!rateLimited) return;
    const timer = window.setTimeout(() => setRateLimited(false), 120_000);
    return () => window.clearTimeout(timer);
  }, [rateLimited]);
  async function confirm() {
    if (
      !db ||
      !claim ||
      !validatedCode.current ||
      inFlight.current ||
      rateLimited
    )
      return;
    const amounts = {
      retail_amount_minor: parseMoneyMinor(regularPrice, currencyCode),
      paid_amount_minor: parseMoneyMinor(amountPaid, currencyCode),
    };
    if (
      amounts.retail_amount_minor === undefined ||
      amounts.paid_amount_minor === undefined
    ) {
      setStatus("Enter amounts like 25.00, with a three-letter currency code.");
      return;
    }
    if (
      !window.confirm("Mark this offer as used? The code can’t be used again.")
    )
      return;
    const attribution: Record<string, string> = {};
    for (const [name, value] of Object.entries(amounts))
      if (value !== null) attribution[name] = String(value);
    if (currencyCode.trim()) attribution.currency_code = currencyCode.trim();
    if (referenceKind) attribution.reference_value_kind = referenceKind;
    if (referenceSource) attribution.reference_value_source = referenceSource;
    if (evidenceReference.trim())
      attribution.evidence_reference = evidenceReference.trim();
    if (customerAttestation)
      attribution.partner_customer_attestation = customerAttestation;

    inFlight.current = true;
    setBusy(true);
    try {
      const { data, error } = await db.rpc("confirm_redemption", {
        p_code: validatedCode.current,
        p_location_id: null,
        p_attribution: attribution,
      });
      if (error?.hint === "too_many_attempts") {
        showRateLimit(error.message);
      } else if (error?.hint === "code_invalid") {
        clearValidation();
        setStatus("Check the code again before marking it used.");
      } else if (error) {
        setStatus(error.message);
      } else {
        clearValidation();
        setCode("");
        setPunched(Date.now());
        // The button just pressed is gone; the result is the next thing to hear.
        statusLine.current?.focus();
        setStatus(
          `Marked as used. Record ${data}.${
            regularPrice || amountPaid
              ? " The amounts are saved as context, not a verified savings total."
              : ""
          }`,
        );
      }
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }
  async function scan() {
    if (!navigator.mediaDevices || !("BarcodeDetector" in window))
      return setStatus(
        "Camera scanning is unavailable here. Enter the code below instead.",
      );
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      setScanning(true);
      setStatus("Point the camera at the ShelterPawtners redemption QR.");
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (!video.current) return;
      video.current.srcObject = stream.current;
      await video.current.play();
      const Detector = (window as any).BarcodeDetector;
      const detector = new Detector({ formats: ["qr_code"] });
      const deadline = Date.now() + 30_000;
      while (Date.now() < deadline && stream.current) {
        const [result] = await detector.detect(video.current);
        if (result?.rawValue) {
          let value = result.rawValue as string;
          try {
            value =
              new URL(value).pathname.split("/").filter(Boolean).at(-1) ||
              value;
          } catch {
            // A raw opaque code is also a supported QR payload.
          }
          setCode(value);
          stopCamera();
          await validate(value);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      stopCamera();
      setStatus("No code was detected. Enter the code below instead.");
    } catch {
      stopCamera();
      setStatus(
        "Camera permission was unavailable. Enter the code below instead.",
      );
    }
  }
  return (
    <section className="section shell formPage redemptionPage">
      <PageHeader
        title="Redeem a customer’s code"
        lead="Check the code, give the offer, then mark it used."
      />
      <div className="panel redemptionWorkspace">
        <Button
          variant="secondary"
          onClick={scan}
          disabled={scanning || busy || rateLimited}
        >
          Scan QR with camera
        </Button>
        {scanning && (
          <div>
            <video
              ref={video}
              className="qrPreview"
              muted
              playsInline
              aria-label="QR camera preview"
            />
            <Button variant="ghost" onClick={stopCamera}>
              Stop camera
            </Button>
          </div>
        )}
        <form
          className="redemptionCodeForm"
          onSubmit={(event) => {
            event.preventDefault();
            void validate();
          }}
        >
          <Field
            label="Customer’s code"
            help="Eight letters and numbers. The dash is optional."
          >
            <input
              value={code}
              disabled={busy || rateLimited}
              onChange={(event) => {
                setCode(event.target.value);
                clearValidation();
                setStatus("");
              }}
              autoCapitalize="characters"
              spellCheck={false}
              autoComplete="off"
            />
          </Field>
          <Button
            variant={claim ? "secondary" : "primary"}
            type="submit"
            disabled={!code.trim() || busy || rateLimited}
          >
            Check code
          </Button>
        </form>
        <p
          className="redemptionStatus"
          role="status"
          aria-live="polite"
          tabIndex={-1}
          ref={statusLine}
        >
          {status}
        </p>
        {punched > 0 && !claim && (
          <div className="redemptionPunch">
            <span className="scmPunch__slot is-new" aria-hidden="true">
              <svg
                className="scmHouse scmHouse--filled"
                viewBox="0 0 24 24"
                focusable="false"
              >
                <path d={HOUSE} />
              </svg>
              <span key={punched} className="scmFx">
                <span className="scmTool">
                  <PunchTool />
                </span>
                <PunchBurst />
              </span>
            </span>
            <p>Each redeemed offer adds a punch to the pet’s ShelterCARD.</p>
          </div>
        )}
        {claim && (
          <Card className="redemptionClaim">
            <div className="redemptionClaimSummary">
              <h2>{claim.offer_title}</h2>
              {benefitDescription(claim.benefit) && (
                <p className="redemptionBenefit">
                  <span>Give the customer</span>{" "}
                  <strong>{benefitDescription(claim.benefit)}</strong>
                </p>
              )}
              {claim.tier_applied && (
                <p>
                  <Badge
                    tone={
                      claim.tier_applied === "certified" ? "success" : "info"
                    }
                  >
                    {claim.tier_applied === "certified"
                      ? "Certified shelter pet benefit"
                      : "Standard benefit"}
                  </Badge>
                </p>
              )}
              <dl className="redemptionFacts">
                {appliesTo(claim) && (
                  <div>
                    <dt>Applies to</dt>
                    <dd>{appliesTo(claim)}</dd>
                  </div>
                )}
                {claim.redemption_instructions && (
                  <div>
                    <dt>How to redeem</dt>
                    <dd>{claim.redemption_instructions}</dd>
                  </div>
                )}
                {claim.offer_terms && (
                  <div>
                    <dt>Terms</dt>
                    <dd>{claim.offer_terms}</dd>
                  </div>
                )}
                {claim.offer_disclosure && (
                  <div>
                    <dt>Disclosure</dt>
                    <dd>{claim.offer_disclosure}</dd>
                  </div>
                )}
                <div>
                  <dt>Business</dt>
                  <dd>{claim.business_name}</dd>
                </div>
                <div>
                  <dt>Use by</dt>
                  <dd>{new Date(claim.expires_at).toLocaleString()}</dd>
                </div>
              </dl>
            </div>
            <Button
              variant="publish"
              onClick={confirm}
              disabled={busy || rateLimited}
            >
              Mark as used
            </Button>
            <details className="redemptionEvidence">
              <summary>Add sale details (optional)</summary>
              <div className="redemptionEvidenceFields">
                <p>
                  Record what you saw at the sale. We don’t show these amounts
                  as verified savings.
                </p>
                <Field label="Regular price">
                  <input
                    inputMode="decimal"
                    placeholder="25.00"
                    autoComplete="off"
                    value={regularPrice}
                    onChange={(e) => setRegularPrice(e.target.value)}
                  />
                </Field>
                <Field label="Amount paid">
                  <input
                    inputMode="decimal"
                    placeholder="25.00"
                    autoComplete="off"
                    value={amountPaid}
                    onChange={(e) => setAmountPaid(e.target.value)}
                  />
                </Field>
                <Field label="Currency code">
                  <input
                    maxLength={3}
                    value={currencyCode}
                    onChange={(e) =>
                      setCurrencyCode(e.target.value.toUpperCase())
                    }
                  />
                </Field>
                <Field label="Type of regular price">
                  <select
                    value={referenceKind}
                    onChange={(e) => setReferenceKind(e.target.value)}
                  >
                    <option value="">Not provided</option>
                    <option value="list_price">List price</option>
                    <option value="retail_price">Retail price</option>
                    <option value="quoted_price">Quoted price</option>
                    <option value="other">Other</option>
                  </select>
                </Field>
                <Field label="Where the price came from">
                  <select
                    value={referenceSource}
                    onChange={(e) => setReferenceSource(e.target.value)}
                  >
                    <option value="">Not provided</option>
                    <option value="partner_attested">Our records</option>
                    <option value="published_price">Published price</option>
                    <option value="receipt">Receipt</option>
                    <option value="unknown">Unknown</option>
                    <option value="other">Other</option>
                  </select>
                </Field>
                <Field label="Receipt or note">
                  <input
                    value={evidenceReference}
                    onChange={(e) => setEvidenceReference(e.target.value)}
                  />
                </Field>
                <Field label="Customer">
                  <select
                    value={customerAttestation}
                    onChange={(e) => setCustomerAttestation(e.target.value)}
                  >
                    <option value="unknown">Unknown</option>
                    <option value="new_to_business">
                      New to this business
                    </option>
                    <option value="existing_customer">Existing customer</option>
                  </select>
                </Field>
              </div>
            </details>
          </Card>
        )}
      </div>
      <RecentRedemptions refreshKey={punched} />
    </section>
  );
}
