import { useCallback, useState } from "react";
import type { Database } from "../../supabase/types/database";
import { supabase } from "../lib/supabase";
import { displayOfferDate } from "../lib/structured-offer";
import { Button } from "../design/ui";
import { LoadingState } from "./LoadingState";
import { useLifecycleRead } from "./passport-lifecycle/useLifecycleRead";

type Functions = Database["public"]["Functions"];
type History = {
  versions: Functions["structured_offer_history"]["Returns"];
  activity: Functions["structured_offer_change_events"]["Returns"];
};

const fields: Record<string, string> = {
  title: "Title",
  summary: "Summary",
  details: "Details",
  terms: "Merchant terms",
  redemption_instructions: "Redemption instructions",
  disclosure: "Disclosure",
  destination_url: "Destination link",
  applicability: "Where the offer applies",
  starts_at: "Start date",
  ends_at: "End date",
  open_ended: "Expiration choice",
  scope_kind: "Catalog scope",
  scope_group_name: "Catalog group",
  scope_item_names: "Catalog items",
  reward_form: "Reward form",
  standard_benefit: "Standard benefit",
  certified_benefit: "Certified benefit",
  per_guardian_limit: "Claims per Guardian",
  per_pet_limit: "Claims per pet",
  availability_limit: "Total claims available",
  event_id: "Linked event",
};

const actions: Record<string, string> = {
  "structured_offer.create": "Created the offer",
  "structured_offer.save_draft": "Saved a draft",
  "structured_offer.acknowledge_terms": "Confirmed the merchant terms",
  "structured_offer.publish": "Published an offer version",
  "structured_offer.start_revision": "Started editing the offer",
  "offer.legacy_retired": "Retired the previous offer",
};

function author(kind: string, name: string | null) {
  if (kind === "member") return name || "Business team member";
  return kind === "platform" ? "ShelterPawtners staff" : "System";
}

export function OfferHistory({ offerId }: { offerId: string }) {
  const [opened, setOpened] = useState(false);
  return (
    <details
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true);
      }}
    >
      <summary>Offer change history</summary>
      {opened && <OfferHistoryEntries offerId={offerId} />}
    </details>
  );
}

function OfferHistoryEntries({ offerId }: { offerId: string }) {
  const read = useCallback(async (): Promise<History> => {
    if (!supabase) throw new Error("Offer history unavailable");
    const [versions, activity] = await Promise.all([
      supabase.rpc("structured_offer_history", { p_offer_id: offerId }),
      supabase.rpc("structured_offer_change_events", { p_offer_id: offerId }),
    ]);
    if (versions.error) throw versions.error;
    if (activity.error) throw activity.error;
    return { versions: versions.data ?? [], activity: activity.data ?? [] };
  }, [offerId]);
  const { data, loading, failed, reload } = useLifecycleRead(read);

  if (loading) return <LoadingState>Loading offer history</LoadingState>;
  if (failed)
    return (
      <div role="status">
        <p>Offer history is unavailable.</p>
        <Button variant="secondary" onClick={reload}>
          Retry offer history
        </Button>
      </div>
    );
  if (!data) return null;
  return (
    <div className="structuredOfferHistory">
      <h4>Versions</h4>
      {!data.versions.length && <p>No versions recorded.</p>}
      <ol>
        {data.versions.map((entry) => {
          const changes = (entry.changed_fields ?? [])
            .map((field) => fields[field])
            .filter(Boolean);
          return (
            <li key={entry.offer_version_id}>
              <strong>Version {entry.version_number}</strong> ·{" "}
              {entry.is_current ? "Current" : entry.status}
              <p>
                Created by{" "}
                {author(entry.created_by_kind, entry.created_by_name)} on{" "}
                <time dateTime={entry.created_at}>
                  {displayOfferDate(entry.created_at, "Date unavailable")}
                </time>
                .
              </p>
              {entry.published_at && (
                <p>
                  Published{" "}
                  <time dateTime={entry.published_at}>
                    {displayOfferDate(entry.published_at, "Date unavailable")}
                  </time>
                  .
                </p>
              )}
              <p>
                {entry.version_number === 1
                  ? "First version."
                  : changes.length
                    ? "Changed: " + changes.join(", ")
                    : "No recorded term changes."}
              </p>
            </li>
          );
        })}
      </ol>
      <h4>Activity</h4>
      {!data.activity.length && <p>No activity recorded.</p>}
      <ol>
        {data.activity.map((entry, index) => (
          <li key={entry.occurred_at + entry.action + index}>
            <strong>
              {actions[entry.action] ??
                (entry.action.endsWith(".pause")
                  ? "Paused the offer"
                  : entry.action.endsWith(".resume")
                    ? "Resumed the offer"
                    : entry.action.endsWith(".end")
                      ? "Ended the offer"
                      : "Updated the offer")}
            </strong>
            <p>
              {author(entry.actor_kind, entry.actor_name)} ·{" "}
              <time dateTime={entry.occurred_at}>
                {displayOfferDate(entry.occurred_at, "Date unavailable")}
              </time>
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
