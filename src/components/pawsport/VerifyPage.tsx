/**
 * /verify/:code (issue 558): the public check a PawsPort certificate QR
 * opens. Anyone can use it, signed in or not. It shows only the four fields
 * verify_pawsport_certificate returns: certified, shelter, issue date and
 * whether the certificate was withdrawn. Nothing about the pet or Guardian.
 */
import { CircleAlert, CircleCheck, CircleX } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "../../lib/supabase";
import { LoadingState } from "../LoadingState";
import { formatDate } from "./pawsport-record";
import "./verify.css";

type Result =
  | { state: "loading" }
  | { state: "certified"; shelter?: string; issued?: string }
  | { state: "revoked"; shelter?: string; issued?: string }
  | { state: "unknown" }
  | { state: "limited" }
  | { state: "error" };

type Row = {
  certified: boolean;
  shelter_name: string | null;
  issued_on: string | null;
  revoked: boolean | null;
};

export function VerifyPage() {
  const { code = "" } = useParams();
  const shown = code.trim().toUpperCase().slice(0, 40);
  const [result, setResult] = useState<Result>({ state: "loading" });

  useEffect(() => {
    let current = true;
    setResult({ state: "loading" });
    if (!supabase) {
      setResult({ state: "error" });
      return;
    }
    void supabase
      .rpc("verify_pawsport_certificate", { p_code: code })
      .then(({ data, error }) => {
        if (!current) return;
        if (error) {
          setResult({
            state: error.hint === "too_many_attempts" ? "limited" : "error",
          });
          return;
        }
        const row = (data as Row[] | null)?.[0];
        const details = {
          shelter: row?.shelter_name ?? undefined,
          issued: formatDate(row?.issued_on),
        };
        if (row?.certified) setResult({ state: "certified", ...details });
        else if (row?.revoked) setResult({ state: "revoked", ...details });
        else setResult({ state: "unknown" });
      });
    return () => {
      current = false;
    };
  }, [code]);

  if (result.state === "loading")
    return <LoadingState>Checking the certificate…</LoadingState>;

  const tone =
    result.state === "certified"
      ? "is-certified"
      : result.state === "revoked" || result.state === "unknown"
        ? "is-not"
        : "is-pending";
  const Icon =
    result.state === "certified"
      ? CircleCheck
      : result.state === "revoked" || result.state === "unknown"
        ? CircleX
        : CircleAlert;
  const title = {
    certified: "Shelter Certified",
    revoked: "Certificate withdrawn",
    unknown: "No certificate found",
    limited: "Too many checks",
    error: "The check didn’t load",
  }[result.state];
  const line = {
    certified:
      "ShelterPawtners issued this Shelter Certified PawsPort after the shelter confirmed the adoption.",
    revoked:
      "This certificate was issued but has since been withdrawn. It no longer certifies a shelter adoption.",
    unknown:
      "No PawsPort certificate matches this code. Check the code and try again.",
    limited:
      "Too many incorrect codes were checked from here. Wait a few minutes and try again.",
    error: "Check your connection and try again.",
  }[result.state];
  const details =
    result.state === "certified" || result.state === "revoked" ? result : null;

  return (
    <section
      className="section shell narrow ppVerify"
      aria-labelledby="pp-verify-title"
    >
      <h1 id="pp-verify-title">PawsPort certificate check</h1>
      <div className={`ppVerifyResult ${tone}`} role="status">
        <Icon aria-hidden="true" />
        <div>
          <h2>{title}</h2>
          <p>{line}</p>
        </div>
      </div>
      <dl className="ppVerifyFacts">
        <div>
          <dt>Certificate</dt>
          <dd>{shown || "No code"}</dd>
        </div>
        {details?.shelter && (
          <div>
            <dt>Shelter</dt>
            <dd>{details.shelter}</dd>
          </div>
        )}
        {details?.issued && (
          <div>
            <dt>Issued</dt>
            <dd>{details.issued}</dd>
          </div>
        )}
      </dl>
      <p className="ppVerifyNote">
        This check shows only whether a certificate is valid. It never shows the
        pet’s or the Guardian’s details.{" "}
        <Link to="/learn/passport">How the PawsPort works</Link>
      </p>
    </section>
  );
}
