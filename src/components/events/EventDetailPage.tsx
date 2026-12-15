import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { ArrowLeft, ArrowUpRight, Users } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "../../design/ui";
import { supabase as db } from "../../lib/supabase";
import {
  eventAudienceLabels,
  eventCategoryLabel,
  eventParticipantRoleLabels,
  eventWithSourceColumns,
  loadPublicEventOrganizers,
  type EventOrganizer,
  type EventParticipantRole,
  type EventWithSource,
} from "../../lib/events";
import { OfferMarketplace } from "../OfferMarketplace";
import { LoadingState } from "../LoadingState";
import { mediaPublicUrl } from "../../lib/offer-media";
import { EventDateBadge } from "./EventSpotlight";
import { EventMetadata } from "./EventMetadata";
import { eventTiming, eventTimingLabels } from "./event-timing";
import "./Events.css";

type ParticipantOrg = {
  organization_id: string;
  public_name: string;
  role: EventParticipantRole;
  website_url: string | null;
  public_email: string | null;
  public_phone: string | null;
};

type AttendanceStatus = "attending" | "not_attending";

export function EventDetailPage({ session }: { session: Session | null }) {
  const { id } = useParams();
  const [event, setEvent] = useState<EventWithSource | null>(null);
  const [organizer, setOrganizer] = useState<EventOrganizer | undefined>();
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [organizations, setOrganizations] = useState<ParticipantOrg[]>([]);
  const [attendeeCount, setAttendeeCount] = useState(0);
  const [myStatus, setMyStatus] = useState<AttendanceStatus | null>(null);
  const [updating, setUpdating] = useState(false);
  const [status, setStatus] = useState("");

  const load = useCallback(async () => {
    if (!db || !id) {
      setLoading(false);
      return;
    }
    const client = db;
    setLoading(true);
    setNotFound(false);
    const { data, error } = await client
      .from("events")
      .select(eventWithSourceColumns)
      .eq("id", id)
      .maybeSingle();
    if (error || !data) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    const loaded = data as EventWithSource;
    const organizers = await loadPublicEventOrganizers(client, [loaded]);
    const eventOrganizer = organizers.get(loaded.id);
    if (loaded.source_kind === "public_source" && !eventOrganizer) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    setOrganizer(eventOrganizer);
    setEvent(loaded);
    const [countResult, orgsResult] = await Promise.all([
      client.rpc("event_attendance_count", { p_event_id: id }),
      client.rpc("event_participant_organizations", { p_event_id: id }),
    ]);
    setAttendeeCount(Number(countResult.data) || 0);
    setOrganizations((orgsResult.data as ParticipantOrg[]) || []);
    if (session) {
      const { data: mine } = await client
        .from("event_attendees")
        .select("status")
        .eq("event_id", id)
        .eq("user_id", session.user.id)
        .maybeSingle();
      setMyStatus((mine?.status as AttendanceStatus) || null);
    } else {
      setMyStatus(null);
    }
    setLoading(false);
  }, [id, session]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleAttendance() {
    if (!db || !session || !id || updating) return;
    setUpdating(true);
    const next: AttendanceStatus =
      myStatus === "attending" ? "not_attending" : "attending";
    const { error } = await db
      .from("event_attendees")
      .upsert(
        { event_id: id, user_id: session.user.id, status: next },
        { onConflict: "event_id,user_id" },
      );
    setUpdating(false);
    if (error) {
      setStatus(error.message);
      return;
    }
    setMyStatus(next);
    setStatus(
      next === "attending"
        ? "You're marked as attending."
        : "You're no longer marked as attending.",
    );
    void load();
  }

  if (loading) {
    return (
      <div className="evPage">
        <section className="evBody">
          <div className="evWrap">
            <LoadingState>Loading event…</LoadingState>
          </div>
        </section>
      </div>
    );
  }

  if (notFound || !event) {
    return (
      <div className="evPage">
        <section className="evBody">
          <div className="evWrap">
            <EmptyState
              headingLevel={1}
              title="Event not found"
              action={
                <Button to="/events">
                  <ArrowLeft aria-hidden="true" /> Back to events
                </Button>
              }
            >
              This event may have been removed, is not yet published, or has
              ended.
            </EmptyState>
          </div>
        </section>
      </div>
    );
  }

  const coverImage = mediaPublicUrl(event.image_path);
  const timing = eventTimingLabels[eventTiming(event.starts_at, event.ends_at)];
  const attending = myStatus === "attending";

  return (
    <div className="evPage">
      <section className="evHero">
        <div className="evWrap">
          <Link className="evBackLink" to="/events">
            <ArrowLeft aria-hidden="true" /> Back to events
          </Link>
          {coverImage && (
            <img className="evCoverPhoto" src={coverImage} alt="" />
          )}
          <div className="evDetailTitle">
            <EventDateBadge startsAt={event.starts_at} />
            <h1>{event.title}</h1>
          </div>
          <p className="evDetailTags">
            {timing && (
              <Badge tone={timing === "Ended" ? "neutral" : "success"}>
                {timing}
              </Badge>
            )}
            <Badge tone="brand">{eventAudienceLabels[event.audience]}</Badge>
            {event.category && (
              <Badge>{eventCategoryLabel(event.category)}</Badge>
            )}
          </p>
          <EventMetadata event={event} organizer={organizer} detail />
          <p className="evLead">{event.summary}</p>
          {event.source_kind !== "public_source" && event.details && (
            <p className="evDetailBody">{event.details}</p>
          )}
        </div>
      </section>

      <section className="evBody" aria-labelledby="event-attendance-heading">
        <div className="evWrap">
          <Card className="evAttendance">
            <div>
              <h2 id="event-attendance-heading">Going?</h2>
              <p className="evAttendanceCount">
                <Users aria-hidden="true" /> {attendeeCount}{" "}
                {attendeeCount === 1 ? "person" : "people"} attending
              </p>
            </div>
            {session ? (
              <Button
                variant={attending ? "secondary" : "primary"}
                onClick={() => void toggleAttendance()}
                disabled={updating}
                aria-pressed={attending}
              >
                {attending ? "I'm attending ✓" : "I'm attending"}
              </Button>
            ) : (
              <Button to="/login">Sign in to mark attendance</Button>
            )}
            <p
              className="evStatus"
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              {status}
            </p>
          </Card>
        </div>
      </section>

      {organizations.length > 0 && (
        <section className="evBody" aria-labelledby="event-pawtners-heading">
          <div className="evWrap">
            <h2 id="event-pawtners-heading">Pawtners at this event</h2>
            <ul className="evVendorList">
              {organizations.map((org) => (
                <li
                  className="evVendorCard"
                  key={`${org.organization_id}-${org.role}`}
                >
                  <span className="evVendorRole">
                    {eventParticipantRoleLabels[org.role]}
                  </span>
                  <Link to={`/partners/${org.organization_id}`}>
                    {org.public_name}
                  </Link>
                  <span className="evVendorContactHint">
                    Contact and booking links are on their profile.
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="evBody evOffersSection">
        <div className="evWrap">
          <OfferMarketplace eventId={event.id} />
          <p className="evFootNote">
            <Button
              variant={attending ? "primary" : "ghost"}
              to={`/marketplace?event=${event.id}`}
            >
              See all in Marketplace <ArrowUpRight aria-hidden="true" />
            </Button>
          </p>
        </div>
      </section>
    </div>
  );
}
