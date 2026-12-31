/**
 * Direct offers (issue 862): a business puts one of its own live offers on a
 * pet's ShelterCARD. Switched off in the database until the owner approves a
 * release; every screen for it stays hidden while it is off.
 */
import { useEffect, useState } from "react";
import { supabase } from "./supabase";

/** Why a business cannot send now. The same codes arrive as error hints. */
export const sendProblems: Record<string, string> = {
  closed: "Direct offers are not open yet.",
  not_approved:
    "Direct offers open once ShelterPawtners approves your business.",
  terms_required:
    "Accept the business terms on your business profile to send offers.",
  stopped:
    "Direct offers are paused for your business. Contact support to ask why.",
  offer_not_live: "Choose one of your live pet offers.",
  not_listed: "That pet is no longer in the directory.",
  sent_recently: "That was sent recently. A pet gets one offer in 15 days.",
  too_many_sends: "You have reached 20 sends today. Try again tomorrow.",
};
export const sendProblem = (error: { hint?: string | null }) =>
  sendProblems[error.hint ?? ""] ??
  "That didn’t go through. Check your connection and try again.";

/** Counts below five are never shown, so nobody can tell which pets opted out. */
export const countText = (value: number | null) =>
  value === null ? "Fewer than 5" : String(value);

export const reportReasons = [
  { value: "misleading", label: "Misleading" },
  { value: "inappropriate", label: "Inappropriate" },
  { value: "not_honored", label: "The business did not honor it" },
  { value: "too_many", label: "Too many offers" },
  { value: "other", label: "Something else" },
];

let openCheck: Promise<boolean> | undefined;
/** Asked once per visit. Any failure counts as closed. */
function directOffersOpen(): Promise<boolean> {
  openCheck ??= supabase
    ? Promise.resolve(supabase.rpc("direct_offers_open")).then(
        ({ data }) => data === true,
        () => false,
      )
    : Promise.resolve(false);
  return openCheck;
}

/** Undefined while the answer is on its way. Ask only for signed-in members. */
export function useDirectOffersOpen(enabled = true) {
  const [open, setOpen] = useState<boolean>();
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    void directOffersOpen().then((value) => current && setOpen(value));
    return () => {
      current = false;
    };
  }, [enabled]);
  return open;
}
