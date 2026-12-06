import { useCallback, useState } from "react";
import { readPassportLifecycle } from "../../lib/passport-lifecycle";
import { FormStatus } from "../FormStatus";
import { PassportGuardianship } from "./PassportGuardianship";
import { PassportLifeStatus } from "./PassportLifeStatus";
import { PassportAdoptionEvidence } from "./PassportAdoptionEvidence";
import { useLifecycleRead } from "./useLifecycleRead";
import "./passport-lifecycle.css";

export function PassportLifecycleSections({
  petId,
  userId,
}: {
  petId: string;
  userId: string;
}) {
  const [started, setStarted] = useState(false);
  return (
    <details
      className="gfAccordion passportLifecycle"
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
        {started && <LifecycleDetails petId={petId} userId={userId} />}
      </div>
    </details>
  );
}

function LifecycleDetails({
  petId,
  userId,
}: {
  petId: string;
  userId: string;
}) {
  const read = useCallback(
    () => readPassportLifecycle(petId, userId),
    [petId, userId],
  );
  const { data, loading, failed, reload } = useLifecycleRead(read);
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
        </>
      )}
      {loading && <FormStatus message="Loading Passport management details…" />}
      {failed && (
        <div className="panel lifecycleStack">
          <FormStatus
            message="Passport management details are unavailable. Try loading them again."
            isError
          />
          <button className="btn quiet" type="button" onClick={reload}>
            Reload Passport details
          </button>
        </div>
      )}
    </div>
  );
}
