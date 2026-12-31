import { useState } from "react";
import { type Tables } from "../../../supabase/types/database";
import {
  formatDate,
  formatTime,
  lifecycleRpc,
  reviewPageSize,
} from "../../lib/passport-lifecycle";
import { supabase } from "../../lib/supabase";
import { Button } from "../../design/ui";
import { ActionFeedback, useLifecycleAction } from "./LifecycleForms";

type ShelterConfirmation = Pick<
  Tables<"shelter_confirmation_reviews">,
  | "id"
  | "shelter_name"
  | "shelter_email"
  | "response_adoption_date"
  | "responded_at"
>;

export async function listShelterConfirmations(
  page: number,
): Promise<ShelterConfirmation[]> {
  if (!supabase) throw new Error("Review queue unavailable");
  const { data, error } = await supabase
    .from("shelter_confirmation_reviews")
    .select("id,shelter_name,shelter_email,response_adoption_date,responded_at")
    .eq("review_status", "pending")
    .order("responded_at", { ascending: true })
    .order("id", { ascending: true })
    .range(page * reviewPageSize, (page + 1) * reviewPageSize);
  if (error) throw error;
  return data ?? [];
}

export function ShelterConfirmationReview({
  confirmation,
  reviewed,
  reload,
}: {
  confirmation: ShelterConfirmation;
  reviewed: (message: string) => void;
  reload: () => void;
}) {
  const [note, setNote] = useState("");
  const [approveContact, setApproveContact] = useState(false);
  const action = useLifecycleAction(
    "Only platform administrators can review shelter confirmations.",
  );

  function review(decision: "verify" | "reject") {
    if (decision === "reject" && !note.trim()) {
      action.problem("Enter a reason before declining this confirmation.");
      return;
    }
    const approveEmail = decision === "verify" && approveContact;
    if (
      approveEmail &&
      !window.confirm(
        "Approve " +
          confirmation.shelter_email +
          " for future shelter confirmations? This approval applies to that exact email address.",
      )
    )
      return;
    void action.run(async () => {
      const [result] = await lifecycleRpc("review_shelter_confirmation", {
        p_review_id: confirmation.id,
        p_decision: decision,
        p_note: note.trim() || undefined,
        p_approve_contact: approveEmail ? "email" : undefined,
      });
      if (!result) throw new Error("Review outcome unavailable");
      reviewed(
        decision === "reject"
          ? "Shelter confirmation declined."
          : result.approved_contact_id && approveEmail
            ? "Shelter confirmation accepted and the exact shelter contact approved for future confirmations. The adoption is verified once its paperwork is approved."
            : "Shelter confirmation accepted. The adoption is verified once its paperwork is approved.",
      );
    });
  }

  return (
    <>
      <h3>{confirmation.shelter_name}</h3>
      <p className="lifecycleContact">{confirmation.shelter_email}</p>
      {confirmation.responded_at && (
        <p>Response received {formatTime(confirmation.responded_at)}.</p>
      )}
      {confirmation.response_adoption_date && (
        <p>Adoption date: {formatDate(confirmation.response_adoption_date)}</p>
      )}
      <label>
        Review note (required to decline)
        <textarea
          rows={2}
          value={note}
          disabled={action.pending}
          onChange={(event) => setNote(event.target.value)}
        />
      </label>
      <label className="shelterContactApproval">
        <input
          type="checkbox"
          checked={approveContact}
          disabled={action.pending}
          onChange={(event) => setApproveContact(event.target.checked)}
        />
        <span>
          Approve this exact email for future shelter confirmations:{" "}
          {confirmation.shelter_email}
        </span>
      </label>
      <div className="lifecycleActions">
        <Button
          variant="save"
          disabled={action.pending}
          onClick={() => review("verify")}
        >
          Accept confirmation
        </Button>
        <Button
          variant="cancel"
          disabled={action.pending}
          onClick={() => review("reject")}
        >
          Decline confirmation
        </Button>
      </div>
      <ActionFeedback action={action} reload={reload} />
    </>
  );
}
