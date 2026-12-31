import { Button } from "../../design/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { readPassportLifecycle } from "../../lib/passport-lifecycle";
import { FormStatus } from "../FormStatus";
import { PassportGuardianship } from "./PassportGuardianship";
import { PassportLifeStatus } from "./PassportLifeStatus";
import { PassportAdoptionEvidence } from "./PassportAdoptionEvidence";
import { PassportRecordStatus } from "./PassportRecordStatus";
import { GuardianPetMove } from "../pet-transfers/GuardianPetMove";
import { useLifecycleRead } from "./useLifecycleRead";
import "./passport-lifecycle.css";

export function PassportLifecycleSections({
  petId,
  petName,
  userId,
}: {
  petId: string;
  petName: string;
  userId: string;
}) {
  const { hash } = useLocation();
  const disclosure = useRef<HTMLDetailsElement>(null);
  const showEvidence = hash === "#passport-evidence";
  // A link to either section opens the group it sits in.
  const linked = showEvidence || hash === "#pet-move";
  const [started, setStarted] = useState(linked);
  useEffect(() => {
    if (!linked || !disclosure.current) return;
    disclosure.current.open = true;
    setStarted(true);
  }, [linked]);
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
            petName={petName}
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
  petName,
  userId,
  showEvidence,
}: {
  petId: string;
  petName: string;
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
      document.getElementById("passport-evidence")?.focus();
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
          {data.guardian.relationship === "primary" &&
            data.pet.life_status === "living" &&
            data.pet.record_status === "active" && (
              <GuardianPetMove petId={petId} petName={petName} />
            )}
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
