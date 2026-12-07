import { ActionButton } from "./ActionButton";
import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { benefitDescription } from "../lib/offer-benefits";
import type { Database } from "../../supabase/types/database";
import { supabase as db } from "../lib/supabase";

type ValidatedClaim =
  Database["public"]["Functions"]["validate_redemption_code"]["Returns"][number];

export function RedemptionFlow() {
  const params = useParams(),
    [code, setCode] = useState(params.code || ""),
    [claim, setClaim] = useState<ValidatedClaim | null>(null),
    [busy, setBusy] = useState(false),
    [rateLimited, setRateLimited] = useState(false),
    inFlight = useRef(false),
    validatedCode = useRef(""),
    [status, setStatus] = useState(""),
    [scanning, setScanning] = useState(false),
    [referenceAmountMinor, setReferenceAmountMinor] = useState(""),
    [paidAmountMinor, setPaidAmountMinor] = useState(""),
    [currencyCode, setCurrencyCode] = useState("USD"),
    [referenceKind, setReferenceKind] = useState(""),
    [referenceSource, setReferenceSource] = useState(""),
    [evidenceReference, setEvidenceReference] = useState(""),
    [customerAttestation, setCustomerAttestation] = useState("unknown"),
    video = useRef<HTMLVideoElement>(null),
    stream = useRef<MediaStream | null>(null);
  function stopCamera() {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    setScanning(false);
  }
  function clearValidation() {
    validatedCode.current = "";
    setClaim(null);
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
        setStatus("We could not validate the code. Please try again.");
      } else if (!data?.[0]) {
        setStatus("Check the code and try again.");
      } else {
        validatedCode.current = value.trim();
        setClaim(data[0]);
        setStatus("Valid claim. Confirm only after the offer was used.");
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
    if (
      !window.confirm(
        "Confirm this redemption? This marks the code as used and cannot be undone.",
      )
    )
      return;
    const attribution: Record<string, string> = {};
    if (referenceAmountMinor.trim())
      attribution.retail_amount_minor = referenceAmountMinor.trim();
    if (paidAmountMinor.trim())
      attribution.paid_amount_minor = paidAmountMinor.trim();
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
        setStatus("Validate the code again before confirming utilization.");
      } else if (error) {
        setStatus(error.message);
      } else {
        clearValidation();
        setCode("");
        setStatus(
          `Utilization confirmed. Record ${data}. Captured amounts are candidate savings context, not a verified savings total.`,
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
    <section className="section shell formPage">
      <span className="eyebrow">Partner redemption</span>
      <h1>Validate, then confirm utilization.</h1>
      <p className="lead">
        Scan/open → validate → confirm. No customer search or re-entry.
      </p>
      <div className="panel">
        <button
          className="btn quiet"
          onClick={scan}
          disabled={scanning || busy || rateLimited}
        >
          Scan QR with camera
        </button>
        {scanning && (
          <div>
            <video
              ref={video}
              className="qrPreview"
              muted
              playsInline
              aria-label="QR camera preview"
            />
            <button className="textButton" onClick={stopCamera}>
              Stop camera
            </button>
          </div>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void validate();
          }}
        >
          <label>
            Manual redemption code
            <input
              value={code}
              disabled={busy || rateLimited}
              onChange={(event) => {
                setCode(event.target.value);
                clearValidation();
                setStatus("");
              }}
              aria-describedby="redemption-code-help"
              autoCapitalize="characters"
              spellCheck={false}
              autoComplete="off"
            />
          </label>
          <p id="redemption-code-help">
            Enter the code shown by the Guardian. Hyphens and spaces are
            optional.
          </p>
          <button
            className="btn quiet"
            type="submit"
            disabled={!code.trim() || busy || rateLimited}
          >
            Validate code
          </button>
        </form>
        {claim && (
          <div className="card">
            <h2>{claim.offer_title}</h2>
            <p>{claim.business_name}</p>
            <p>Claim status: {claim.status}</p>
            {claim.tier_applied && (
              <p>
                Applied tier:{" "}
                <strong>
                  {claim.tier_applied === "certified"
                    ? "Certified"
                    : "Standard"}
                </strong>
              </p>
            )}
            {claim.certified_shelter_pet && <p>Certified Shelter Pet: Yes</p>}
            {benefitDescription(claim.benefit) && (
              <p>Recorded benefit: {benefitDescription(claim.benefit)}</p>
            )}
            <p>Expires {new Date(claim.expires_at).toLocaleString()}</p>
            <fieldset>
              <legend>Optional savings and customer context</legend>
              <p>
                Capture what was observed at redemption. These values are not
                labeled or presented as verified savings.
              </p>
              <label>
                Reference/list value in minor units
                <input
                  aria-describedby="minor-unit-help"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  type="number"
                  value={referenceAmountMinor}
                  onChange={(e) => setReferenceAmountMinor(e.target.value)}
                />
              </label>
              <label>
                Amount actually paid in minor units
                <input
                  aria-describedby="minor-unit-help"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  type="number"
                  value={paidAmountMinor}
                  onChange={(e) => setPaidAmountMinor(e.target.value)}
                />
              </label>
              <small id="minor-unit-help">
                Use the currency's smallest unit; for USD, 2500 means $25.00.
              </small>
              <label>
                Currency code
                <input
                  maxLength={3}
                  value={currencyCode}
                  onChange={(e) =>
                    setCurrencyCode(e.target.value.toUpperCase())
                  }
                />
              </label>
              <label>
                Reference value type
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
              </label>
              <label>
                Reference source
                <select
                  value={referenceSource}
                  onChange={(e) => setReferenceSource(e.target.value)}
                >
                  <option value="">Not provided</option>
                  <option value="partner_attested">Partner attested</option>
                  <option value="published_price">Published price</option>
                  <option value="receipt">Receipt</option>
                  <option value="unknown">Unknown</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label>
                Evidence/reference note
                <input
                  value={evidenceReference}
                  onChange={(e) => setEvidenceReference(e.target.value)}
                />
              </label>
              <label>
                Partner customer attestation
                <select
                  value={customerAttestation}
                  onChange={(e) => setCustomerAttestation(e.target.value)}
                >
                  <option value="unknown">Unknown</option>
                  <option value="new_to_business">New to this business</option>
                  <option value="existing_customer">Existing customer</option>
                </select>
              </label>
            </fieldset>
            <ActionButton
              variant="publish"
              className="btn"
              onClick={confirm}
              disabled={busy || rateLimited}
            >
              Confirm utilization
            </ActionButton>
          </div>
        )}
        <p role="status" aria-live="polite">
          {status}
        </p>
      </div>
    </section>
  );
}
