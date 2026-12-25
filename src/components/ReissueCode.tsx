import "./reissue-code.css";
import { useEffect, useRef, useState } from "react";
import { Button } from "../design/ui";
import { supabase } from "../lib/supabase";
import {
  reissueClaimError,
  type StructuredClaim,
} from "../lib/structured-claim";
import { FormStatus } from "./FormStatus";

/**
 * A lost code cannot be read back (only its digest is stored), so an open claim
 * gets a new one. The old code stops working; the claim itself is unchanged.
 */
export function ReissueCode({
  claimId,
  offerTitle,
  onCode,
}: {
  claimId: string;
  offerTitle: string;
  /** Shows the code elsewhere instead of here. */
  onCode?: (claim: StructuredClaim) => void;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState("");
  const inFlight = useRef(false);
  const codeText = useRef<HTMLElement>(null);
  const root = useRef<HTMLDivElement>(null);

  // The pressed button unmounts; keep keyboard focus on this control.
  const moveFocus = useRef(false);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    const buttons = root.current?.querySelector(
      asking ? ".reissueCodeAsk" : ".reissueCodeActions",
    );
    buttons?.querySelector("button")?.focus();
  }, [asking]);
  function ask(open: boolean) {
    moveFocus.current = true;
    setAsking(open);
  }

  async function reissue() {
    if (!supabase || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const { data, error: refusal } = await supabase.rpc(
        "reissue_claim_code",
        { p_claim_id: claimId },
      );
      const claim = data?.[0] as StructuredClaim | undefined;
      if (refusal || !claim?.redeem_code) {
        setError(reissueClaimError(refusal?.hint));
        return;
      }
      ask(false);
      setCopied("");
      if (onCode) onCode(claim);
      else setCode(claim.redeem_code);
    } catch {
      setError(reissueClaimError());
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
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
    <div className="reissueCode" ref={root}>
      {/* Always mounted, so screen readers announce the code when it arrives. */}
      <div role="status" className="reissueCodeResult">
        {code && (
          <>
            <p>Your new code. Show it to the business.</p>
            <code ref={codeText}>{code}</code>
          </>
        )}
      </div>
      <div className="reissueCodeActions">
        {code && (
          <Button type="button" variant="secondary" onClick={copy}>
            Copy code
          </Button>
        )}
        {asking ? (
          <div
            className="reissueCodeAsk"
            role="group"
            aria-label={`New code for ${offerTitle}`}
          >
            <p>
              Any code you already have for this claim will stop working. Your
              claim stays the same.
            </p>
            <Button
              type="button"
              variant="primary"
              disabled={busy}
              onClick={reissue}
            >
              {busy ? "Getting your code…" : "Replace my code"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                ask(false);
                setError("");
              }}
            >
              Keep my code
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            variant={code ? "ghost" : "secondary"}
            aria-label={`Get a new code for ${offerTitle}`}
            onClick={() => ask(true)}
          >
            Get a new code
          </Button>
        )}
      </div>
      {copied && <FormStatus message={copied} />}
      {error && <FormStatus message={error} isError />}
    </div>
  );
}
