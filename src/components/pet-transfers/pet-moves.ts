import { supabase } from "../../lib/supabase";

export type PetMove = {
  move_id: string;
  pet_id: string;
  pet_name: string;
  move_kind: "return" | "rehome" | "private_rehome";
  move_status:
    | "requested"
    | "confirmed"
    | "declined"
    | "cancelled"
    | "in_review"
    | "kept"
    | "ended";
  started_side: "guardian" | "shelter";
  shelter_name: string | null;
  reason: string | null;
  new_guardian_name: string | null;
  new_guardian_email: string | null;
  requested_at: string;
  decided_at: string | null;
  can_confirm: boolean;
  can_close: boolean;
  can_review: boolean;
  /** Only for a return the shelter started; null for any other move. */
  consent_state: "waiting" | "agreed" | "approved" | null;
  can_agree: boolean;
  /** An administrator may decide: the Guardian did not answer in time. */
  can_decide: boolean;
  decision_opens_at: string | null;
};

export const moveKind: Record<PetMove["move_kind"], string> = {
  return: "Return to shelter",
  rehome: "New Guardian",
  private_rehome: "Rehomed without the shelter",
};

export const moveStatus: Record<PetMove["move_status"], string> = {
  requested: "Waiting for the shelter",
  confirmed: "Confirmed",
  declined: "Declined",
  cancelled: "Cancelled",
  in_review: "In review",
  kept: "Certified status kept",
  ended: "Certified status ended",
};

export function moveLabel(move: PetMove): string {
  if (move.move_status !== "requested" || move.consent_state !== "waiting")
    return moveStatus[move.move_status];
  return move.can_agree
    ? "Waiting for your answer"
    : "Waiting for the Guardian";
}

type RpcError = { code?: string; message?: string; hint?: string } | null;

export function petMoveError(error: RpcError): string {
  if (!error) return "";
  if (error.code === "42501") return "You can’t change this pet’s move.";
  switch (error.hint) {
    case "move_open":
      return "A move is already waiting for this pet.";
    case "not_open":
      return "Someone already answered this move. Reload to see it.";
    case "not_current_guardian":
      return "This pet has no Guardian account to ask yet.";
    case "no_shelter":
      return "No shelter has confirmed this pet’s adoption.";
    case "pet_not_active":
      return "This pet’s record is not active.";
    case "consent_needed":
      return "The Guardian has not agreed to this return yet.";
    case "answer_time":
      return "The Guardian still has time to answer.";
    case "newer_adoption":
      return "This pet already has a newer verified adoption.";
  }
  if (error.code === "22023" && error.message) return error.message;
  return "That didn’t save. Check your connection and try again.";
}

/** One shelter's moves, or the signed-in person's own when no shelter is given. */
export async function loadPetMoves(shelterId?: string): Promise<PetMove[]> {
  const { data, error } = await supabase!.rpc("list_pet_moves", {
    p_shelter_organization_id: shelterId ?? null,
  });
  if (error) throw error;
  return (data ?? []) as PetMove[];
}
