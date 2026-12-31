import "./offer-code.css";
import { useEffect, useRef, useState } from "react";
import { Button } from "../design/ui";
import { supabase } from "../lib/supabase";
import {
  reissueClaimError,
  showClaimCodeError,
  type StructuredClaim,
} from "../lib/structured-claim";
import { FormStatus } from "./FormStatus";

/**
 * The claim's own Guardian can open the code any number of times. A legacy code
 * was stored only as a digest, so it can be replaced once instead.
 */
export function OfferCode({
  claimId,
  offerTitle,
  used = false,
  onCode,
  source = "guardian_claim_code",
  initialCode = "",
}: {
  claimId: string;
  offerTitle: string;
  /** A redeemed claim: no new code can be made for it. */
  used?: boolean;
  /** Shows the code elsewhere instead of here. */
  onCode?: (claim: StructuredClaim) => void;
  /** Shelter staff open the code of a pet in their care. */
  source?: "guardian_claim_code" | "shelter_claim_code";
  /** The code of a claim made a moment ago, shown at once. */
  initialCode?: string;
}) {
  const [code, setCode] = useState(initialCode);
  const [legacy, setLegacy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const inFlight = useRef(false);
  const codeText = useRef<HTMLElement>(null);
  const actions = useRef<HTMLDivElement>(null);

  // The pressed button unmounts; keep keyboard focus on this control.
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    actions.current?.querySelector("button")?.focus();
  }, [code, legacy]);

  function show(claim: StructuredClaim) {
    moveFocus.current = true;
    setLegacy(false);
    setCopied("");
    if (onCode) onCode(claim);
    else setCode(claim.redeem_code);
  }

  async function run(action: () => Promise<void>, failure: string) {
    if (!supabase || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch {
      setError(failure);
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  async function read() {
    const { data, error: refusal } = await supabase!.rpc(source, {
      p_claim_id: claimId,
    });
    const claim = data?.[0] as StructuredClaim | undefined;
    if (refusal || !claim) {
      setError(
        refusal?.hint === "claim_closed"
          ? reissueClaimError("claim_closed")
          : showClaimCodeError(refusal?.code),
      );
      return;
    }
    if (claim.redeem_code) show(claim);
    else {
      moveFocus.current = true;
      setLegacy(true);
    }
  }

  async function reissue() {
    const { data, error: refusal } = await supabase!.rpc("reissue_claim_code", {
      p_claim_id: claimId,
    });
    // Another device already made a readable code.
    if (refusal?.hint === "code_available") return read();
    const claim = data?.[0] as StructuredClaim | undefined;
    if (refusal || !claim?.redeem_code) {
      setError(reissueClaimError(refusal?.hint));
      return;
    }
    show(claim);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied("Code copied.");
    } catch {
      const range = document.createRange();
      if (codeText.current) range.selectNodeContents(codeText.current);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      setCopied("Automatic copy is unavailable. Copy the selected code.");
    }
  }

  return (
    <div className="offerCode">
      {/* Always mounted, so screen readers announce the code when it arrives. */}
      <div role="status" className="offerCodeResult">
        {code && (
          <>
            <p>Show this code to the business.</p>
            <code ref={codeText}>{code}</code>
          </>
        )}
        {legacy && (
          <p>
            This code was made before codes could be shown again.
            {!used && " The old code stops working."}
          </p>
        )}
      </div>
      <div className="offerCodeActions" ref={actions}>
        {code ? (
          <>
            <Button type="button" variant="secondary" onClick={copy}>
              Copy code
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                moveFocus.current = true;
                setCode("");
                setCopied("");
              }}
            >
              Hide code
            </Button>
          </>
        ) : legacy ? (
          !used && (
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => run(reissue, reissueClaimError())}
            >
              {busy ? "Getting your code…" : "Get my new code"}
            </Button>
          )
        ) : (
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            aria-label={`Show my code for ${offerTitle}`}
            onClick={() => run(read, showClaimCodeError())}
          >
            {busy ? "Getting your code…" : "Show my code"}
          </Button>
        )}
      </div>
      {copied && <FormStatus message={copied} />}
      {error && <FormStatus message={error} isError />}
    </div>
  );
}
