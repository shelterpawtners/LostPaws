import { useEffect, useState } from "react";
import {
  EmptyState,
  Field,
  LoadingState,
  Notice,
  PageHeader,
} from "../../design/ui";
import {
  loadShelterOrgs,
  type ShelterOrg,
} from "../../lib/shelter-organizations";
import { ShelterWorkspace } from "../shelter-dashboard/ShelterWorkspace";
import { PetMoves } from "./PetMoves";
import { StartShelterReturn } from "./StartShelterReturn";

/** Shelter staff: pets coming back, or going to a new Guardian (issue 607). */
export function ShelterReturnsPage({ userId }: { userId: string }) {
  const [orgs, setOrgs] = useState<ShelterOrg[] | null>();
  const [orgId, setOrgId] = useState("");
  const [round, setRound] = useState(0);

  useEffect(() => {
    let current = true;
    loadShelterOrgs(userId).then(
      (list) => {
        if (!current) return;
        setOrgs(list);
        setOrgId(list[0]?.id ?? "");
      },
      () => {
        if (current) setOrgs(null);
      },
    );
    return () => {
      current = false;
    };
  }, [userId]);

  if (orgs === undefined) return <LoadingState>Loading</LoadingState>;
  return (
    <ShelterWorkspace current="returns">
      <div className="petMovesPage">
        <PageHeader
          title="Returns and rehoming"
          lead="Pets coming back to your shelter, or going to a new Guardian."
        />
        {orgs === null && (
          <Notice tone="danger">
            That didn’t load. Check your connection and try again.
          </Notice>
        )}
        {orgs && !orgs.length && (
          <EmptyState title="No shelter yet">
            Only active staff of a shelter or rescue can see this.
          </EmptyState>
        )}
        {orgs && orgs.length > 1 && (
          <Field label="Shelter or rescue">
            <select value={orgId} onChange={(e) => setOrgId(e.target.value)}>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {orgId && (
          <>
            <StartShelterReturn
              key={`start-${orgId}`}
              shelterId={orgId}
              onStarted={() => setRound((n) => n + 1)}
            />
            <PetMoves key={`${orgId}-${round}`} shelterId={orgId} />
          </>
        )}
      </div>
    </ShelterWorkspace>
  );
}
