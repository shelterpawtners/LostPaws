import { imageDataUrl } from "./image-data-url";
import type { Database, Tables } from "../../supabase/types/database";
import { supabase } from "./supabase";

// DB-1 B client contract from INTERFACES.md and PR #350. Production calls use
// the current session; intercepted browser tests supply the same wire shapes.
export type InvitationKind = "co_guardian" | "primary_transfer";
export type ReviewDecision = "verify" | "reject";
export const evidenceKinds = {
  adoption_contract: "Adoption contract",
  adoption_receipt: "Adoption receipt",
  shelter_letter: "Shelter letter",
  microchip_transfer: "Microchip transfer",
  other: "Other",
} as const;
export type EvidenceKind = keyof typeof evidenceKinds;

type Functions = Database["public"]["Functions"];
export type OpenInvitation = Pick<
  Tables<"guardianship_invitations">,
  "id" | "expires_at" | "created_at"
> & { invitation_kind: InvitationKind };
export type CreatedInvitation =
  Functions["create_guardianship_invitation"]["Returns"][number];
type InvitationPreview = Omit<
  Functions["guardianship_invitation_by_token"]["Returns"][number],
  "invitation_kind"
> & { invitation_kind: InvitationKind };
type AcceptedInvitation = {
  result: "accepted" | "already_guardian" | "unavailable";
  pet_id: string | null;
};
type Guardian = Pick<
  Tables<"guardianships">,
  "id" | "guardian_id" | "relationship" | "started_at"
>;
type PetStatus = {
  life_status: "living" | "deceased";
  record_status: "active" | "archived" | "withdrawn";
  status_revision: number;
};
export type DeathReport = Pick<
  Tables<"pet_death_records">,
  | "id"
  | "pet_id"
  | "death_date"
  | "reported_at"
  | "verified_at"
  | "guardian_note"
> & { review_status: "pending" | "verified" | "rejected" | "withdrawn" };
type Transition = Pick<
  Tables<"pet_compassionate_transitions">,
  "starts_on" | "ends_on"
>;
type AdoptionRecord = Pick<
  Tables<"pet_adoption_records">,
  "adoption_date" | "shelter_name"
>;
export type AdoptionEvidence = Pick<
  Tables<"adoption_evidence_reviews">,
  | "id"
  | "pet_id"
  | "shelter_name"
  | "claimed_adoption_date"
  | "evidence_path"
  | "guardian_note"
  | "review_note"
  | "created_at"
> & {
  evidence_kind: EvidenceKind;
  review_status: "pending" | "verified" | "rejected";
};

export type PassportLifecycle = {
  pet: PetStatus;
  guardian: Guardian;
  coGuardians: Guardian[];
  invitations: OpenInvitation[];
  report: DeathReport | undefined;
  transition: Transition | null;
  adoption: AdoptionRecord | null;
  evidence: AdoptionEvidence[];
};

type ResultOverrides = {
  guardianship_invitation_by_token: InvitationPreview[];
  accept_guardianship_invitation: AcceptedInvitation[];
  decline_guardianship_invitation: "declined" | "unavailable";
};

export type LifecycleRpcName =
  | keyof ResultOverrides
  | "create_guardianship_invitation"
  | "revoke_guardianship_invitation"
  | "end_guardianship"
  | "set_pet_record_status"
  | "report_pet_death"
  | "withdraw_pet_death_report"
  | "review_pet_death_report"
  | "submit_adoption_evidence"
  | "review_adoption_evidence"
  | "review_shelter_confirmation"
  | "platform_record_shelter_confirmation";
export type LifecycleRpcArgs<Name extends LifecycleRpcName> =
  Functions[Name]["Args"];
type LifecycleResult<Name extends LifecycleRpcName> =
  Name extends keyof ResultOverrides
    ? ResultOverrides[Name]
    : Functions[Name]["Returns"];

function client() {
  if (!supabase) throw new Error("Connection unavailable");
  return supabase;
}

function unwrap<T>({ data, error }: { data: T; error: unknown }): T {
  if (error) throw error;
  return data;
}

export async function lifecycleRpc<Name extends LifecycleRpcName>(
  name: Name,
  args: LifecycleRpcArgs<Name>,
) {
  return unwrap(await client().rpc(name, args)) as LifecycleResult<Name>;
}

const deathFields =
  "id,pet_id,death_date,reported_at,verified_at,review_status,guardian_note";
const evidenceFields =
  "id,pet_id,shelter_name,evidence_kind,claimed_adoption_date,evidence_path,guardian_note,review_status,review_note,created_at";

export async function readPassportLifecycle(
  petId: string,
  userId: string,
): Promise<PassportLifecycle> {
  const db = client();
  const [pet, guardians, invitations, reports, adoption, evidence] =
    await Promise.all([
      db
        .from("pets")
        .select("life_status,record_status,status_revision")
        .eq("id", petId)
        .single(),
      db
        .from("guardianships")
        .select("id,guardian_id,relationship,started_at")
        .eq("pet_id", petId)
        .eq("status", "active")
        .is("ended_at", null)
        .order("started_at")
        .order("id"),
      db
        .from("guardianship_invitations")
        .select("id,invitation_kind,expires_at,created_at")
        .eq("pet_id", petId)
        .eq("status", "open")
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false }),
      db
        .from("pet_death_records")
        .select(deathFields)
        .eq("pet_id", petId)
        .in("review_status", ["pending", "verified"]),
      db
        .from("pet_adoption_records")
        .select("adoption_date,shelter_name")
        .eq("pet_id", petId)
        .eq("record_status", "verified")
        .maybeSingle(),
      db
        .from("adoption_evidence_reviews")
        .select(evidenceFields)
        .eq("pet_id", petId)
        .order("created_at", { ascending: false })
        .order("id"),
    ]);
  const activeGuardians = unwrap(guardians) as Guardian[];
  const guardian = activeGuardians.find((row) => row.guardian_id === userId);
  if (!guardian) throw new Error("Guardianship unavailable");
  const [report] = unwrap(reports) as DeathReport[];
  const transition = report
    ? (unwrap(
        await db
          .from("pet_compassionate_transitions")
          .select("starts_on,ends_on")
          .eq("death_record_id", report.id)
          .eq("guardianship_id", guardian.id)
          .eq("guardian_id", userId)
          .eq("status", "recorded")
          .maybeSingle(),
      ) as Transition | null)
    : null;
  return {
    pet: unwrap(pet) as PetStatus,
    guardian,
    coGuardians: activeGuardians.filter(
      (row) => row.relationship === "co_guardian",
    ),
    invitations: unwrap(invitations) as OpenInvitation[],
    report,
    transition,
    adoption: unwrap(adoption) as AdoptionRecord | null,
    evidence: unwrap(evidence) as AdoptionEvidence[],
  };
}

export async function hasPlatformReviewAccess(userId: string) {
  const rows = unwrap(
    await client()
      .from("user_roles")
      .select("role_code")
      .eq("user_id", userId)
      .eq("role_code", "platform_admin")
      .is("revoked_at", null)
      .limit(1),
  );
  return (rows?.length ?? 0) > 0;
}

export const reviewPageSize = 25;
export function listDeathReports(page: number): Promise<DeathReport[]> {
  return listPendingReviews(
    "pet_death_records",
    deathFields,
    "reported_at",
    page,
  );
}
export type NamedAdoptionEvidence = AdoptionEvidence & {
  pet_name?: string | null;
  guardian_name?: string | null;
  proof?: AdoptionProof;
};
/** The shelter's confirmation that counts, and what is still missing. */
export type AdoptionProof = Functions["platform_adoption_proof"]["Returns"][0];
/** Pending evidence with the names the reviewer needs. Without the names the
 * card still works from the pet reference. */
export async function listAdoptionEvidence(
  page: number,
): Promise<NamedAdoptionEvidence[]> {
  const rows = await listPendingReviews<AdoptionEvidence>(
    "adoption_evidence_reviews",
    evidenceFields,
    "created_at",
    page,
  );
  if (!rows.length) return rows;
  const ids = { p_review_ids: rows.map(({ id }) => id) };
  const [{ data }, proofs] = await Promise.all([
    client().rpc("platform_adoption_review_names", ids),
    client().rpc("platform_adoption_proof", ids),
  ]);
  const names = (data ??
    []) as Functions["platform_adoption_review_names"]["Returns"];
  return rows.map((row) => {
    const name = names.find(({ review_id }) => review_id === row.id);
    return {
      ...row,
      pet_name: name?.pet_name,
      guardian_name: name?.guardian_name,
      proof: ((proofs.data ?? []) as AdoptionProof[]).find(
        ({ review_id }) => review_id === row.id,
      ),
    };
  });
}
async function listPendingReviews<T>(
  table: string,
  columns: string,
  time: string,
  page: number,
): Promise<T[]> {
  const offset = page * reviewPageSize;
  return unwrap(
    await client()
      .from(table)
      .select(columns)
      .eq("review_status", "pending")
      .order(time)
      .order("id")
      .range(offset, offset + reviewPageSize),
  ) as T[];
}

const evidenceBucket = "adoption-evidence";
const evidenceTypes = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
};
export const evidenceAccept = Object.keys(evidenceTypes).join(",");
export function evidenceFileError(file: Pick<File, "type" | "size">) {
  if (!Object.hasOwn(evidenceTypes, file.type))
    return "Choose a PDF, JPEG or PNG file.";
  if (file.size === 0) return "Choose a file that is not empty.";
  if (file.size > 10 * 1024 * 1024)
    return "Choose a file that is 10 MB or smaller.";
  return "";
}

/** folder: a Guardian's own id, or shelter/{shelter}/{adoption}. */
export async function uploadAdoptionEvidence(folder: string, file: File) {
  const extension = evidenceTypes[file.type as keyof typeof evidenceTypes];
  const path = `${folder}/${crypto.randomUUID()}.${extension}`;
  unwrap(
    await client()
      .storage.from(evidenceBucket)
      .upload(path, file, { upsert: false }),
  );
  return path;
}

export async function adoptionPaperPreview(path: string) {
  const file = unwrap(
    await client().storage.from(evidenceBucket).download(path),
  );
  if (!file?.type.startsWith("image/")) throw new Error("Not an image");
  return imageDataUrl(file);
}

export async function downloadAdoptionEvidence(path: string) {
  const file = unwrap(
    await client().storage.from(evidenceBucket).download(path),
  );
  if (!file) throw new Error("No evidence file returned");
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  const extension = evidenceTypes[file.type as keyof typeof evidenceTypes];
  link.href = url;
  link.download = extension
    ? `adoption-evidence.${extension}`
    : "adoption-evidence";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const calendarDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
});
const localTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
});
export const formatDate = (date: string) =>
  calendarDate.format(new Date(`${date}T00:00:00Z`));
export const formatTime = (timestamp: string) =>
  localTime.format(new Date(timestamp));
export const today = () => new Date().toISOString().slice(0, 10);

export const copyReview = (copy: string) => `COPY REVIEW · ${copy}`;

export function actionError(error: unknown, permission: string) {
  const { code, message } = (error ?? {}) as {
    code?: string;
    message?: string;
  };
  switch (code) {
    case "42501":
      return { message: permission, stale: false };
    case "22023":
    case "23514":
    case "23505":
      return {
        message: message || "Check the details and try again.",
        stale: false,
      };
    case "23503":
    case "40001":
      return {
        message:
          "The record changed. Reload to review the latest details. Your entries will stay here.",
        stale: true,
      };
    default:
      return {
        message: "The request could not be completed. Try again.",
        stale: false,
      };
  }
}
