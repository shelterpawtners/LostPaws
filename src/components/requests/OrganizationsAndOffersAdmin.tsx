import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { Badge, Button, Field, type BadgeTone } from "../../design/ui";
import { supabase } from "../../lib/supabase";
import {
  benefitDescription,
  type PublicBenefit,
} from "../../lib/structured-offer";
import type {
  OrganizationAction,
  PlatformHeldOffer,
  PlatformMember,
  PlatformOrganization,
} from "../../lib/business-approval";
import {
  organizationRoleText,
  requestDate,
} from "./OrganizationAccessRequests";
import "./requests.css";

type SupportTicket = {
  id: string;
  reference_code: string;
  category: string;
  severity: string;
  status: string;
  subject: string;
  description: string;
  created_at: string;
};
type Filter = "waiting" | "active" | "suspended" | "rejected";

const pageSize = 50;
const filterText: Record<Filter, string> = {
  waiting: "Waiting for approval",
  active: "Live",
  suspended: "Suspended",
  rejected: "Not approved",
};
const statusTone: Record<Filter, BadgeTone> = {
  waiting: "warning",
  active: "success",
  suspended: "danger",
  rejected: "neutral",
};
const kindText: Record<string, string> = {
  pet_business: "Pet business",
  rave_vendor: "Local business",
  shelter: "Shelter",
  rescue: "Rescue",
};
const words = (code: string) => {
  const text = code.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const actionsFor: Record<Filter, OrganizationAction[]> = {
  waiting: ["approve", "reject"],
  active: ["suspend"],
  suspended: ["reinstate"],
  rejected: ["reinstate"],
};
const filterOf = (status: string): Filter =>
  status === "active" || status === "suspended" || status === "rejected"
    ? status
    : "waiting";

function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="requestFacts">
      {items
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  );
}

type Choice = {
  id: string;
  label: string;
  /** Heading of the reason step, naming the action and its target. */
  title: string;
  effect?: string;
  variant: "save" | "cancel" | "secondary";
  run: (reason: string) => PromiseLike<{ error: { message: string } | null }>;
  done: string;
};

/** Buttons that ask for a reason before anything changes. */
function ReasonedActions({
  subject,
  choices,
  onDone,
}: {
  subject: string;
  choices: Choice[];
  onDone: (message: string) => void;
}) {
  const [picked, setPicked] = useState<Choice>();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const titleId = useId();

  if (!picked)
    return (
      <div className="requestActions">
        {choices.map((choice) => (
          <Button
            key={choice.id}
            type="button"
            size="sm"
            variant={choice.variant}
            aria-label={`${choice.label}: ${subject}`}
            onClick={() => {
              setPicked(choice);
              setReason("");
              setProblem("");
            }}
          >
            {choice.label}
          </Button>
        ))}
      </div>
    );

  async function save(choice: Choice) {
    if (busy) return;
    const text = reason.trim();
    if (text.length < 3) return setProblem("Give a short reason.");
    setBusy(true);
    setProblem("");
    const { error } = await choice.run(text);
    setBusy(false);
    if (error) setProblem(error.message || "That could not be saved.");
    else {
      setPicked(undefined);
      onDone(choice.done);
    }
  }

  return (
    <form
      className="requestReason"
      aria-labelledby={titleId}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save(picked);
      }}
    >
      <p id={titleId}>
        <b>{picked.title}</b>
      </p>
      {picked.effect && <p>{picked.effect}</p>}
      <Field label="Reason" help="Kept in the record." error={problem}>
        <textarea
          rows={2}
          maxLength={500}
          autoFocus
          value={reason}
          onChange={(event) => {
            setReason(event.currentTarget.value);
            setProblem("");
          }}
        />
      </Field>
      <div className="requestActions">
        <Button
          type="submit"
          size="sm"
          variant={picked.variant}
          disabled={busy}
        >
          {busy ? "Saving…" : picked.label}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => setPicked(undefined)}
        >
          Go back
        </Button>
      </div>
    </form>
  );
}

function Group({
  anchor,
  title,
  help,
  problem,
  status,
  children,
}: {
  anchor: string;
  title: string;
  help: string;
  problem: string;
  status?: string;
  children: ReactNode;
}) {
  const id = anchor;
  return (
    <section className="requestGroup" aria-labelledby={id}>
      <h3 id={id} tabIndex={-1}>
        {title}
      </h3>
      <p>{help}</p>
      <p role="status" aria-live="polite" className="requestQueueStatus">
        {status}
      </p>
      {problem && <p role="alert">{problem}</p>}
      {children}
    </section>
  );
}

function HeldOffers({ onChange }: { onChange: () => void }) {
  const [rows, setRows] = useState<PlatformHeldOffer[]>();
  const [problem, setProblem] = useState("");
  const [status, setStatus] = useState("");
  useEffect(() => {
    let current = true;
    void supabase?.rpc("platform_held_offers").then(({ data, error }) => {
      if (!current) return;
      if (error) setProblem("Held offers could not be loaded.");
      else setRows((data as PlatformHeldOffer[]) ?? []);
    });
    return () => {
      current = false;
    };
  }, []);

  const benefit = (value: unknown) =>
    value ? benefitDescription(value as PublicBenefit) : null;
  const review = (row: PlatformHeldOffer, decision: string, reason: string) =>
    supabase!.rpc("platform_review_held_offer", {
      p_hold_id: row.hold_id,
      p_decision: decision,
      p_reason: reason,
    });

  return (
    <Group
      anchor="admin-held-offers"
      title="Offers held for review"
      help="The automatic check found something in these offers. They are not live until you approve them."
      problem={problem}
      status={status}
    >
      {!rows && !problem && <p>Loading held offers…</p>}
      {rows?.length === 0 && <p>No offers are waiting.</p>}
      {!!rows?.length && (
        <ul className="requestList">
          {rows.map((row) => (
            <li
              key={row.hold_id}
              id={`held-${row.hold_id}`}
              tabIndex={-1}
              className="requestItem"
            >
              <div className="requestItemHead">
                <h4>{row.title}</h4>
                <Badge tone="warning">Held</Badge>
              </div>
              <div>
                <b>Why it was held</b>
                <ul className="requestReasons">
                  {row.reasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              </div>
              <Facts
                items={[
                  ["Business", row.business_name],
                  ["Sent", requestDate(row.submitted_at)],
                  ["Any pet", benefit(row.standard_benefit)],
                  ["Certified shelter pet", benefit(row.certified_benefit)],
                  ["Covers", row.scope_names.join(", ")],
                  ["Summary", row.summary],
                  ["Details", row.details],
                  ["Terms", row.terms],
                  ["How to redeem", row.redemption_instructions],
                  ["Disclosure", row.disclosure],
                  ["Linked event", row.event_title],
                  // Shown as text: the reviewer decides whether to open it.
                  ["Offer link", row.destination_url],
                  ["Photo", row.image_path && "Has a cover photo"],
                ]}
              />
              <ReasonedActions
                subject={row.title}
                choices={[
                  {
                    id: "approve",
                    label: "Approve and publish",
                    title: `Approve “${row.title}”`,
                    effect: "Guardians can see and claim it right away.",
                    variant: "save",
                    run: (reason) => review(row, "approve", reason),
                    done: `“${row.title}” is approved.`,
                  },
                  {
                    id: "reject",
                    label: "Send back",
                    title: `Send “${row.title}” back`,
                    effect:
                      "The business sees your reason and can change the offer.",
                    variant: "cancel",
                    run: (reason) => review(row, "reject", reason),
                    done: `“${row.title}” went back to the business.`,
                  },
                ]}
                onDone={(message) => {
                  setStatus(message);
                  onChange();
                  setRows((current) =>
                    current?.filter((item) => item.hold_id !== row.hold_id),
                  );
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </Group>
  );
}

function Staff({ organization }: { organization: PlatformOrganization }) {
  const [rows, setRows] = useState<PlatformMember[]>();
  const [problem, setProblem] = useState("");
  const [status, setStatus] = useState("");
  const organizationId = organization.organization_id;
  const load = useCallback(() => {
    let current = true;
    void supabase
      ?.rpc("platform_organization_members", {
        p_organization_id: organizationId,
      })
      .then(({ data, error }) => {
        if (!current) return;
        if (error) setProblem("The people could not be loaded.");
        else setRows((data as PlatformMember[]) ?? []);
      });
    return () => {
      current = false;
    };
  }, [organizationId]);
  useEffect(() => load(), [load]);

  return (
    <div className="requestGroup">
      <p role="status" aria-live="polite" className="requestQueueStatus">
        {status}
      </p>
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p>Loading people…</p>}
      {rows?.length === 0 && <p>No one is linked to this organization.</p>}
      <ul className="requestPeople">
        {rows?.map((row) => {
          const name = row.full_name ?? row.email ?? "Unnamed person";
          return (
            <li key={row.user_id}>
              <p>
                <b>{name}</b>
                {row.full_name && row.email ? `, ${row.email}` : ""}
              </p>
              <p>
                {organizationRoleText[row.role] ?? words(row.role)}
                {row.status !== "active" && " · Inactive"}
              </p>
              {row.status === "active" && (
                <ReasonedActions
                  subject={name}
                  choices={[
                    {
                      id: "remove",
                      label: "Remove access",
                      title: `Remove ${name} from ${organization.public_name}`,
                      effect:
                        "They can no longer redeem codes or manage this organization.",
                      variant: "cancel",
                      run: (reason) =>
                        supabase!.rpc("platform_deactivate_membership", {
                          p_organization_id: organizationId,
                          p_user_id: row.user_id,
                          p_reason: reason,
                        }),
                      done: `${name} no longer has access.`,
                    },
                  ]}
                  onDone={(message) => {
                    setStatus(message);
                    load();
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function OrganizationItem({
  row,
  onDone,
}: {
  row: PlatformOrganization;
  onDone: (message: string) => void;
}) {
  const [people, setPeople] = useState(false);
  const state = filterOf(row.status);
  const name = row.public_name;
  const change = (action: OrganizationAction) => (reason: string) =>
    supabase!.rpc("platform_set_organization_status", {
      p_organization_id: row.organization_id,
      p_action: action,
      p_reason: reason,
    });
  const all: Record<OrganizationAction, Omit<Choice, "id" | "run">> = {
    approve: {
      label: "Approve",
      title: `Approve ${name}`,
      effect: !row.is_business
        ? "Confirms this is a real shelter or rescue. It can then record adoptions."
        : row.terms_accepted_at
          ? "The business goes live right away."
          : "This business has not accepted the terms. Approving makes it live anyway.",
      variant: "save",
      done: `${name} is live.`,
    },
    reject: {
      label: "Don’t approve",
      title: `Don’t approve ${name}`,
      effect: "It stays hidden. You can move it back to waiting later.",
      variant: "cancel",
      done: `${name} was not approved.`,
    },
    suspend: {
      label: "Suspend",
      title: `Suspend ${name}`,
      effect: row.is_business
        ? "It is hidden from Guardians, and codes already claimed stop working at the counter until you reinstate it."
        : "It is hidden from Guardians until you reinstate it.",
      variant: "cancel",
      done: `${name} is suspended.`,
    },
    reinstate: {
      label: state === "rejected" ? "Move back to waiting" : "Reinstate",
      title:
        state === "rejected"
          ? `Move ${name} back to waiting`
          : `Reinstate ${name}`,
      effect:
        state === "rejected"
          ? row.is_business
            ? "The owner can accept the terms to go live."
            : "You can then check it again."
          : "It is live again right away, and claimed codes work.",
      variant: "save",
      done:
        state === "rejected"
          ? `${name} is waiting again.`
          : `${name} is live again.`,
    },
  };

  return (
    <li className="requestItem">
      <div className="requestItemHead">
        <h4>{name}</h4>
        <Badge tone={statusTone[state]}>{filterText[state]}</Badge>
      </div>
      <Facts
        items={[
          [
            "Type",
            kindText[row.organization_kind] ?? words(row.organization_kind),
          ],
          ["Owner", row.owner_name],
          [
            "Owner email",
            row.owner_email && (
              <a href={`mailto:${row.owner_email}`}>{row.owner_email}</a>
            ),
          ],
          [
            "Phone",
            row.public_phone && (
              <a href={`tel:${row.public_phone}`}>{row.public_phone}</a>
            ),
          ],
          ["Public email", row.public_email],
          ["Website", row.website_url],
          ["Added", requestDate(row.created_at)],
          [
            "Terms",
            row.is_business &&
              (row.terms_accepted_at
                ? `Accepted ${requestDate(row.terms_accepted_at)} (${row.terms_version})`
                : "Not accepted"),
          ],
          ["Live offers", row.is_business && String(row.live_offers)],
        ]}
      />
      <ReasonedActions
        subject={name}
        choices={actionsFor[state].map((id) => ({
          ...all[id],
          id,
          run: change(id),
        }))}
        onDone={onDone}
      />
      <details
        className="gfAccordion"
        onToggle={(event) => setPeople(event.currentTarget.open)}
      >
        <summary>People with access</summary>
        {people && (
          <div className="gfAccordionBody">
            <Staff organization={row} />
          </div>
        )}
      </details>
    </li>
  );
}

type Find = { filter: Filter; name: string; at: number };

function Organizations({
  find,
  onChange,
}: {
  find?: Find;
  onChange: () => void;
}) {
  const [filter, setFilter] = useState<Filter>(find?.filter ?? "waiting");
  const [typed, setTyped] = useState(find?.name ?? "");
  const [query, setQuery] = useState(find?.name ?? "");
  const [rows, setRows] = useState<PlatformOrganization[]>();
  const [problem, setProblem] = useState("");
  const [status, setStatus] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setRows(undefined);
    setProblem("");
    void supabase
      ?.rpc("platform_organizations", {
        p_status: filter,
        p_query: query || undefined,
        p_limit: pageSize,
      })
      .then(({ data, error }) => {
        if (!current) return;
        if (error) return setProblem("Organizations could not be loaded.");
        // Shelters come first: only you can approve them.
        setRows(
          [...((data as PlatformOrganization[]) ?? [])].sort(
            (a, b) => Number(a.is_business) - Number(b.is_business),
          ),
        );
      });
    return () => {
      current = false;
    };
  }, [attempt, filter, query]);
  const total = rows?.[0]?.total_count ?? 0;
  // Arriving from the newest list: bring the search into view.
  useEffect(() => {
    if (!find) return;
    const heading = document.getElementById("admin-organizations");
    heading?.scrollIntoView();
    heading?.focus({ preventScroll: true });
  }, [find]);

  return (
    <Group
      anchor="admin-organizations"
      title="Shelters and businesses"
      help="Shelters and rescues wait for you. A business goes live on its own when its owner accepts the terms."
      problem={problem}
      status={status}
    >
      <form
        className="requestFilters"
        role="search"
        aria-label="Find an organization"
        onSubmit={(event) => {
          event.preventDefault();
          setStatus("");
          setQuery(typed.trim());
        }}
      >
        <Field label="Status">
          <select
            value={filter}
            onChange={(event) => {
              setStatus("");
              setFilter(event.currentTarget.value as Filter);
            }}
          >
            {Object.entries(filterText).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Name">
          <input
            type="search"
            enterKeyHint="search"
            value={typed}
            onChange={(event) => setTyped(event.currentTarget.value)}
          />
        </Field>
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>
      {!rows && !problem && <p>Loading organizations…</p>}
      {rows?.length === 0 && (
        <p>
          {query
            ? `Nothing matches “${query}” with this status.`
            : filter === "waiting"
              ? "No one is waiting."
              : "None right now."}
        </p>
      )}
      {!!rows?.length && (
        <ul className="requestList">
          {rows.map((row) => (
            <OrganizationItem
              key={row.organization_id}
              row={row}
              onDone={(message) => {
                setStatus(message);
                setAttempt((count) => count + 1);
                onChange();
              }}
            />
          ))}
        </ul>
      )}
      {rows && total > rows.length && (
        <p>
          Showing the newest {rows.length} of {total}. Search by name to find
          others.
        </p>
      )}
    </Group>
  );
}

function SupportRequests() {
  const [rows, setRows] = useState<SupportTicket[]>();
  const [problem, setProblem] = useState("");
  useEffect(() => {
    let current = true;
    void supabase
      ?.from("support_tickets")
      .select(
        "id,reference_code,category,severity,status,subject,description,created_at",
      )
      .not("status", "in", "(resolved,closed)")
      .order("severity")
      .order("created_at")
      .limit(100)
      .then(({ data, error }) => {
        if (!current) return;
        if (error) setProblem("Support requests could not be loaded.");
        else setRows((data as SupportTicket[]) ?? []);
      });
    return () => {
      current = false;
    };
  }, []);
  return (
    <Group
      anchor="admin-support"
      title="Open support requests"
      help="Most urgent first, then oldest. This list is read only."
      problem={problem}
    >
      {!rows && !problem && <p>Loading support requests…</p>}
      {rows?.length === 0 && <p>No open support requests.</p>}
      {!!rows?.length && (
        <ul className="requestList">
          {rows.map((row) => (
            <li key={row.id} className="requestItem">
              <div className="requestItemHead">
                <h4>{row.subject}</h4>
                <Badge
                  tone={
                    row.severity === "p0" || row.severity === "p1"
                      ? "danger"
                      : "info"
                  }
                >
                  {row.severity.toUpperCase()} · {words(row.status)}
                </Badge>
              </div>
              <Facts
                items={[
                  ["Reference", row.reference_code],
                  ["About", words(row.category)],
                  ["Sent", requestDate(row.created_at)],
                ]}
              />
              <p className="requestText">{row.description}</p>
            </li>
          ))}
        </ul>
      )}
    </Group>
  );
}

const newestCount = 10;

type PublishedOffer = {
  id: string;
  organization_id: string;
  title: string;
  status: string;
  published_at: string;
  starts_at: string | null;
  expires_at: string | null;
  organizations: { public_name: string; is_demo: boolean } | null;
};

type NewOffer = {
  key: string;
  title: string;
  business: string;
  when: string;
  dated: string;
  state: [BadgeTone, string];
  holdId?: string;
  organization?: PlatformOrganization;
};

function offerState(
  offer: PublishedOffer,
  organization: PlatformOrganization | undefined,
): [BadgeTone, string] {
  const now = Date.now();
  if (offer.status === "suspended") return ["neutral", "Paused"];
  if (offer.status !== "active") return ["neutral", words(offer.status)];
  if (offer.expires_at && Date.parse(offer.expires_at) <= now)
    return ["neutral", "Ended"];
  // Only an active business can be read without the platform list.
  if (organization ? organization.status !== "active" : !offer.organizations)
    return ["danger", "Hidden with its business"];
  if (offer.starts_at && Date.parse(offer.starts_at) > now)
    return ["info", "Scheduled"];
  return ["success", "Live"];
}

/** Issue 607: what joined or was published lately, for the founder to scan. */
function NewPartnersAndOffers({
  changed,
  onOpen,
}: {
  changed: number;
  onOpen: (organization: PlatformOrganization) => void;
}) {
  const [partners, setPartners] = useState<PlatformOrganization[]>();
  const [offers, setOffers] = useState<NewOffer[]>();
  const [partnerProblem, setPartnerProblem] = useState("");
  const [offerProblem, setOfferProblem] = useState("");

  useEffect(() => {
    let current = true;
    if (!supabase) return;
    const organizations = supabase.rpc("platform_organizations", {
      p_limit: 100,
    });
    void organizations.then(({ data, error }) => {
      if (!current) return;
      setPartnerProblem(error ? "New partners could not be loaded." : "");
      if (!error) setPartners((data as PlatformOrganization[]) ?? []);
    });
    void Promise.all([
      organizations,
      supabase.rpc("platform_held_offers"),
      supabase
        .from("offers")
        .select(
          "id,organization_id,title,status,published_at,starts_at,expires_at,organizations!offers_organization_id_fkey(public_name,is_demo)",
        )
        .not("published_at", "is", null)
        .not("organization_id", "is", null)
        .eq("is_demo", false)
        .order("published_at", { ascending: false })
        .limit(newestCount),
    ]).then(([listed, held, published]) => {
      if (!current) return;
      if (held.error || published.error)
        return setOfferProblem("New offers could not be loaded.");
      setOfferProblem("");
      const byId = new Map(
        ((listed.data as PlatformOrganization[] | null) ?? []).map((row) => [
          row.organization_id,
          row,
        ]),
      );
      const waiting: NewOffer[] = (
        (held.data as PlatformHeldOffer[] | null) ?? []
      ).map((row) => ({
        key: row.hold_id,
        holdId: row.hold_id,
        title: row.title,
        business: row.business_name,
        when: row.submitted_at,
        dated: "Sent",
        state: ["warning", "Held for review"],
      }));
      const out: NewOffer[] = (
        (published.data as unknown as PublishedOffer[] | null) ?? []
      )
        .filter((offer) => !offer.organizations?.is_demo)
        .map((offer) => {
          const organization = byId.get(offer.organization_id);
          return {
            key: offer.id,
            title: offer.title,
            business:
              organization?.public_name ??
              offer.organizations?.public_name ??
              "Business not listed",
            when: offer.published_at,
            dated: "First published",
            state: offerState(offer, organization),
            organization,
          };
        });
      setOffers(
        [...waiting, ...out]
          .sort((a, b) => Date.parse(b.when) - Date.parse(a.when))
          .slice(0, newestCount),
      );
    });
    return () => {
      current = false;
    };
  }, [changed]);

  const open = (organization: PlatformOrganization, subject: string) => (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      aria-label={`Open business: ${subject}`}
      onClick={() => onOpen(organization)}
    >
      Open business
    </Button>
  );

  return (
    <section className="panel requestQueue" aria-labelledby="new-partners">
      <h2 id="new-partners">New partners and offers</h2>
      <Group
        anchor="admin-new-partners"
        title="Newest partners"
        help="Shelters, rescues and businesses, newest first. Open one to approve or suspend it."
        problem={partnerProblem}
      >
        {!partners && !partnerProblem && <p>Loading new partners…</p>}
        {partners?.length === 0 && <p>No partners yet.</p>}
        {!!partners?.length && (
          <ul className="requestList">
            {partners.slice(0, newestCount).map((row) => (
              <li key={row.organization_id} className="requestItem">
                <div className="requestItemHead">
                  <h4>{row.public_name}</h4>
                  <Badge tone={statusTone[filterOf(row.status)]}>
                    {filterText[filterOf(row.status)]}
                  </Badge>
                </div>
                <p>
                  {kindText[row.organization_kind] ??
                    words(row.organization_kind)}
                  {" · Joined "}
                  {requestDate(row.created_at)}
                </p>
                <div className="requestActions">
                  {open(row, row.public_name)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Group>
      <Group
        anchor="admin-new-offers"
        title="Newest offers"
        help="Published and held offers, newest first. To stop a published offer, suspend its business."
        problem={offerProblem}
      >
        {!offers && !offerProblem && <p>Loading new offers…</p>}
        {offers?.length === 0 && <p>No offers yet.</p>}
        {!!offers?.length && (
          <ul className="requestList">
            {offers.map((offer) => (
              <li key={offer.key} className="requestItem">
                <div className="requestItemHead">
                  <h4>{offer.title}</h4>
                  <Badge tone={offer.state[0]}>{offer.state[1]}</Badge>
                </div>
                <p>
                  {offer.business}
                  {` · ${offer.dated} `}
                  {requestDate(offer.when)}
                </p>
                <div className="requestActions">
                  {offer.holdId && (
                    <a
                      href={`#held-${offer.holdId}`}
                      aria-label={`Review held offer: ${offer.title}`}
                    >
                      Review held offer
                    </a>
                  )}
                  {offer.organization && open(offer.organization, offer.title)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Group>
    </section>
  );
}

/** Issue 607: the founder's one place for exceptions to automatic approval. */
export function OrganizationsAndOffersAdmin() {
  const [find, setFind] = useState<Find>();
  const [changed, setChanged] = useState(0);
  const onChange = useCallback(() => setChanged((count) => count + 1), []);
  return (
    <>
      <NewPartnersAndOffers
        changed={changed}
        onOpen={(row) =>
          setFind({
            filter: filterOf(row.status),
            name: row.public_name,
            at: Date.now(),
          })
        }
      />
      <section className="panel requestQueue" aria-labelledby="orgs-and-offers">
        <h2 id="orgs-and-offers">Organizations and offers</h2>
        <Organizations key={find?.at ?? 0} find={find} onChange={onChange} />
        <HeldOffers onChange={onChange} />
        <SupportRequests />
      </section>
    </>
  );
}
