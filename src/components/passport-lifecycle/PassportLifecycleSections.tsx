import { Button } from "../../design/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { readPassportLifecycle } from "../../lib/passport-lifecycle";
import { FormStatus } from "../FormStatus";
import { PassportGuardianship } from "./PassportGuardianship";
import { PassportLifeStatus } from "./PassportLifeStatus";
import { PassportAdoptionEvidence } from "./PassportAdoptionEvidence";
import { PassportRecordStatus } from "./PassportRecordStatus";
import { useLifecycleRead } from "./useLifecycleRead";
import "./passport-lifecycle.css";

export function PassportLifecycleSections({
  petId,
  userId,
}: {
  petId: string;
  userId: string;
}) {
  const { hash } = useLocation();
  const disclosure = useRef<HTMLDetailsElement>(null);
  const showEvidence = hash === "#passport-evidence";
  const [started, setStarted] = useState(showEvidence);
  useEffect(() => {
    if (!showEvidence || !disclosure.current) return;
    disclosure.current.open = true;
    setStarted(true);
  }, [showEvidence]);
  return (
    <details
      className="gfAccordion passportLifecycle"
      ref={disclosure}
      onToggle={(event) => {
        if (event.currentTarget.open) setStarted(true);
      }}
    >
      <summary>
        <span className="gfAccordionTitle">
          Manage guardianship and records
        </span>
      </summary>
      <div className="gfAccordionBody">
        {started && (
          <LifecycleDetails
            petId={petId}
            userId={userId}
            showEvidence={showEvidence}
          />
        )}
      </div>
    </details>
  );
}

function LifecycleDetails({
  petId,
  userId,
  showEvidence,
}: {
  petId: string;
  userId: string;
  showEvidence: boolean;
}) {
  const read = useCallback(
    () => readPassportLifecycle(petId, userId),
    [petId, userId],
  );
  const { data, loading, failed, reload } = useLifecycleRead(read);
  useEffect(() => {
    if (data && showEvidence)
      document.querySelector<HTMLElement>("#passport-evidence h2")?.focus();
  }, [data, showEvidence]);
  return (
    <div className="lifecycleStack">
      {data && (
        <>
          <PassportGuardianship
            petId={petId}
            data={data}
            reload={reload}
            refreshing={loading}
          />
          <PassportLifeStatus
            petId={petId}
            data={data}
            reload={reload}
            refreshing={loading}
          />
          <PassportAdoptionEvidence
            petId={petId}
            userId={userId}
            data={data}
            reload={reload}
            refreshing={loading}
          />
          <PassportRecordStatus
            petId={petId}
            data={data}
            reload={reload}
            refreshing={loading}
          />
        </>
      )}
      {loading && (
        <FormStatus message="Loading pet profile management details…" />
      )}
      {failed && (
        <div className="panel lifecycleStack">
          <FormStatus
            message="Profile management details are unavailable. Try loading them again."
            isError
          />
          <Button variant="secondary" type="button" onClick={reload}>
            Reload profile details
          </Button>
        </div>
      )}
    </div>
  );
}
