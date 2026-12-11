import { CalendarDays, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import {
  formatEventWhen,
  formatEventWhere,
  type EventOrganizer,
  type EventWithSource,
} from "../../lib/events";
import { isHttpUrl } from "../../lib/partner-profile";
import { directoryListingPath } from "../DirectoryListingDetail";

type Metadata = Pick<
  EventWithSource,
  | "details"
  | "service_area"
  | "is_online"
  | "starts_at"
  | "ends_at"
  | "source_kind"
  | "source_url"
  | "source_observed_at"
>;

const checkedDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeZone: "UTC",
});

export function EventMetadata({
  event,
  organizer,
  detail = false,
}: {
  event: Metadata;
  organizer?: EventOrganizer;
  detail?: boolean;
}) {
  const isPublicSource = event.source_kind === "public_source";
  const location = isPublicSource
    ? [event.details, event.service_area].filter(Boolean).join(", ")
    : event.service_area;
  const observedAt = event.source_observed_at;

  return (
    <>
      {isPublicSource && (
        <div className="evPublicSource">
          <strong>Listed from public sources</strong>
          {organizer && (
            <span>
              Organized by{" "}
              <Link to={directoryListingPath(organizer.listing_id)}>
                {organizer.display_name}
              </Link>
            </span>
          )}
          {event.source_url && isHttpUrl(event.source_url) && (
            <a href={event.source_url}>See the organizer's event page</a>
          )}
          {observedAt && (
            <span>
              Source checked{" "}
              <time dateTime={observedAt.slice(0, 10)}>
                {checkedDate.format(new Date(observedAt))}
              </time>
            </span>
          )}
        </div>
      )}
      <dl
        className={`evCardMeta${detail ? " evDetailMeta" : ""}${isPublicSource ? " evPublicMeta" : ""}`}
      >
        <div>
          <dt>
            <CalendarDays aria-hidden="true" /> When
          </dt>
          <dd>{formatEventWhen(event.starts_at, event.ends_at)}</dd>
        </div>
        <div>
          <dt>
            <MapPin aria-hidden="true" /> Where
          </dt>
          <dd>{formatEventWhere(event.is_online, location)}</dd>
        </div>
      </dl>
    </>
  );
}
