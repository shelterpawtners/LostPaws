import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LockKeyhole } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { useActiveRole } from "../ActiveRole";

type GuardianPet = {
  id: string;
  record_status: string | null;
  pet_adoption_records: { record_status: string }[] | null;
};

type Status =
  | { kind: "hidden" }
  | { kind: "locked"; petId: string | null; petCount: number };

/**
 * W-018: tells a signed-in Guardian whose shelter adoption is not yet
 * confirmed why Certified Shelter Pet rewards are locked and what to do next.
 * Reads the same guardianships -> pets -> pet_adoption_records path the
 * Guardian dashboard uses. Signed-out visitors, certified Guardians and any
 * failed read show nothing. Only the Guardian role sees it: shelter, Pawtner
 * and platform admin roles browse offers without an adoption to confirm.
 */
export function useCertifiedLock(userId?: string, enabled = true) {
  const [sessionUserId, setSessionUserId] = useState<string | undefined>();
  const [status, setStatus] = useState<Status>({ kind: "hidden" });
  const { activeRole, rolePending } = useActiveRole();
  const guardianRole =
    !rolePending &&
    !activeRole.startsWith("shelter") &&
    !activeRole.startsWith("partner") &&
    activeRole !== "platform_admin";
  const guardianId =
    enabled && guardianRole ? (userId ?? sessionUserId) : undefined;

  useEffect(() => {
    if (userId || !supabase) return;
    const auth = supabase.auth;
    let current = true;
    void auth.getSession().then(({ data }) => {
      if (current) setSessionUserId(data.session?.user.id);
    });
    const { data } = auth.onAuthStateChange((_event, session) => {
      if (current) setSessionUserId(session?.user.id);
    });
    return () => {
      current = false;
      data.subscription.unsubscribe();
    };
  }, [userId]);

  useEffect(() => {
    setStatus({ kind: "hidden" });
    if (!guardianId || !supabase) return;
    let current = true;
    void supabase
      .from("guardianships")
      .select("pets(id,record_status,pet_adoption_records(record_status))")
      .eq("guardian_id", guardianId)
      .eq("status", "active")
      .is("ended_at", null)
      .then(({ data, error }) => {
        if (!current || error) return;
        const pets = (
          (data ?? []) as { pets: GuardianPet | GuardianPet[] | null }[]
        )
          .flatMap(({ pets }) =>
            Array.isArray(pets) ? pets : pets ? [pets] : [],
          )
          .filter((pet) => pet.record_status === "active");
        const certified = pets.some((pet) =>
          pet.pet_adoption_records?.some(
            ({ record_status }) => record_status === "verified",
          ),
        );
        setStatus(
          certified
            ? { kind: "hidden" }
            : {
                kind: "locked",
                petId: pets[0]?.id ?? null,
                petCount: pets.length,
              },
        );
      });
    return () => {
      current = false;
    };
  }, [guardianId]);

  return status;
}

export function CertifiedLockedNotice({
  status,
  heading: Heading = "h2",
}: {
  status: Status;
  heading?: "h2" | "h3";
}) {
  if (status.kind !== "locked") return null;
  return (
    <aside
      className="certifiedLockedNotice"
      aria-labelledby="certified-locked-title"
      data-testid="certified-locked-notice"
    >
      <LockKeyhole aria-hidden="true" />
      <div>
        <Heading id="certified-locked-title">
          Certified Shelter Pet rewards are locked
        </Heading>
        <p>
          These adoption-exclusive offers open once a shelter confirms your
          pet’s adoption. Standard offers are still yours to use.
        </p>
        <p className="certifiedLockedActions">
          {status.petId && (
            <Link to={"/pets/" + status.petId + "#passport-evidence"}>
              {status.petCount > 1
                ? "Confirm an adoption on your pet record"
                : "Confirm the adoption on your pet record"}
            </Link>
          )}
          <Link to="/adopted">Enter your adoption code</Link>
        </p>
      </div>
    </aside>
  );
}
