import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Badge } from "../../../design/ui";
import { priceText } from "../../../lib/offer-price";
import { supabase } from "../../../lib/supabase";
import {
  moveKind,
  moveStatus,
  type PetMove,
} from "../../pet-transfers/pet-moves";
import { requestDate } from "../../requests/OrganizationAccessRequests";
import "../../requests/requests.css";
import {
  Facts,
  RecordList,
  RecordPage,
  RecordWorkspace,
  useRecordParam,
  type Column,
  type SavedView,
} from "../../workspace";
import "../admin-crm.css";
import { loadAll } from "../load-all";
import { label, typeText } from "../support/cases";
import { statusBadge } from "../support/MemberCases";
import { OpenCase } from "../support/OpenCase";
import { TransactionList } from "../transactions";
import {
  adoptionText,
  cardText,
  homeText,
  lookReasons,
  pledgeText,
  words,
  type AdminPet,
  type AdminPetRecord,
} from "./pets";

const petName = (pet: AdminPet) => pet.pet_name || "Unnamed pet";
const guardian = (pet: AdminPet) =>
  pet.guardian_id
    ? (pet.guardian_name ?? pet.guardian_email ?? "Unnamed member")
    : "";
const status = (pet: AdminPet) =>
  pet.life_status === "deceased"
    ? "Deceased"
    : pet.record_status === "active"
      ? "Active"
      : words(pet.record_status);
const cardBadge = (pet: AdminPet) => {
  const [tone, text] = cardText[pet.card_state];
  return <Badge tone={tone}>{text}</Badge>;
};
const lookBadge = (pet: AdminPet) =>
  pet.look_reasons.length > 0 && <Badge tone="warning">Needs a look</Badge>;

const columns: Column<AdminPet>[] = [
  { id: "name", label: "Pet", value: petName },
  {
    id: "species",
    label: "Species",
    value: (r) => (r.species ? words(r.species) : ""),
    filter: true,
  },
  { id: "guardian", label: "Guardian", value: guardian },
  {
    id: "shelter",
    label: "Shelter",
    value: (r) => r.shelter_name ?? "",
    filter: true,
  },
  {
    id: "card",
    label: "ShelterCARD",
    value: (r) => cardText[r.card_state][1],
    render: cardBadge,
    filter: true,
  },
  { id: "redeemed", label: "Offers used", value: (r) => r.redeemed_count },
  { id: "cases", label: "Open cases", value: (r) => r.open_case_count },
  { id: "why", label: "Why look", value: lookReasons },
  {
    id: "added",
    label: "Added",
    value: (r) => r.created_at,
    render: (r) => requestDate(r.created_at),
  },
  {
    id: "home",
    label: "Home",
    value: (r) => homeText[r.home],
    optional: true,
  },
  {
    id: "adoption",
    label: "Adoption",
    value: (r) => adoptionText[r.adoption_state] ?? words(r.adoption_state),
    optional: true,
  },
  { id: "status", label: "Record", value: status, optional: true },
  { id: "breed", label: "Breed", value: (r) => r.breed ?? "", optional: true },
  {
    id: "email",
    label: "Guardian email",
    value: (r) => r.guardian_email ?? "",
    optional: true,
  },
  {
    id: "code",
    label: "Card number",
    value: (r) => r.certificate_code ?? "",
    optional: true,
  },
  {
    id: "claimed",
    label: "Offers claimed",
    value: (r) => r.claimed_count,
    optional: true,
  },
  {
    id: "reversed",
    label: "Uses reversed",
    value: (r) => r.reversed_count,
    optional: true,
  },
];

const views: SavedView<AdminPet>[] = [
  { id: "all", label: "All", match: () => true },
  {
    id: "look",
    label: "Needs a look",
    match: (r) => r.look_reasons.length > 0,
  },
  {
    id: "card",
    label: "ShelterCARD active",
    match: (r) => r.card_state === "active",
  },
  { id: "care", label: "In shelter care", match: (r) => r.home === "shelter" },
  { id: "nocard", label: "No card", match: (r) => r.card_state === "none" },
];

const memberLink = (id: string, text: string) => (
  <Link to={`?page=savers&record=${id}`}>{text}</Link>
);
const facts = (pet: AdminPet, record?: AdminPetRecord) => (
  <Facts
    items={[
      ["Why look", lookReasons(pet)],
      ["Home", homeText[pet.home]],
      [
        "Guardian",
        pet.guardian_id && memberLink(pet.guardian_id, guardian(pet)),
      ],
      ["Email", pet.guardian_email],
      ["Shelter", pet.shelter_name],
      [
        "Adoption",
        adoptionText[pet.adoption_state] ?? words(pet.adoption_state),
      ],
      ["Card number", pet.certificate_code],
      ["Card issued", pet.card_issued_at && requestDate(pet.card_issued_at)],
      ["Species", pet.species && words(pet.species)],
      ["Breed", pet.breed],
      ["Sex", pet.sex && words(pet.sex)],
      [
        "Microchip",
        record?.microchips.length
          ? record.microchips
              .map((m) => `${m.number} (${words(m.state).toLowerCase()})`)
              .join(", ")
          : null,
      ],
      ["Record", status(pet)],
      ["Offers claimed", String(pet.claimed_count)],
      ["Offers used", String(pet.redeemed_count)],
      ["Uses reversed", String(pet.reversed_count)],
      [
        "Support cases",
        `${pet.open_case_count} open, ${pet.case_count} in all`,
      ],
      ["Added", requestDate(pet.created_at)],
    ]}
  />
);

type Entry = {
  key: string;
  title: ReactNode;
  badge?: ReactNode;
  lines: (string | null | false | undefined)[];
  note?: string | null;
};
/** One stacked list with a heading; it reads the same at every width. */
function Entries({
  title,
  empty,
  entries,
}: {
  title: string;
  empty: string;
  entries: Entry[];
}) {
  return (
    <section>
      <h2 className="crmListTitle">{title}</h2>
      {entries.length === 0 && <p>{empty}</p>}
      {entries.length > 0 && (
        <ul className="requestPeople" aria-label={title}>
          {entries.map((entry) => (
            <li key={entry.key}>
              <p>
                <b>{entry.title}</b> {entry.badge}
              </p>
              <p>{entry.lines.filter(Boolean).join(" · ")}</p>
              {entry.note && <p>{entry.note}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const period = (from: string, to: string | null) =>
  to
    ? `${requestDate(from)} to ${requestDate(to)}`
    : `Since ${requestDate(from)}`;

function Issues({
  pet,
  record,
  onChanged,
}: {
  pet: AdminPet;
  record: AdminPetRecord;
  onChanged: () => void;
}) {
  const [status, setStatus] = useState("");
  const cases = (about: (kind: string) => boolean): Entry[] =>
    record.cases
      .filter((c) => about(c.about))
      .map((c) => {
        return {
          key: c.ticket_id,
          title: (
            <Link to={`?page=support&record=${c.ticket_id}`}>{c.subject}</Link>
          ),
          badge: statusBadge(c.status),
          lines: [
            c.reference,
            label(typeText, c.category),
            c.about === "card" && "About a use of the card",
            c.reporter_name && `From ${c.reporter_name}`,
            requestDate(c.created_at),
          ],
        };
      });
  return (
    <div className="requestGroup">
      <p role="status" aria-live="polite" className="requestQueueStatus">
        {status}
      </p>
      {pet.guardian_id && (
        <OpenCase
          memberId={pet.guardian_id}
          memberName={guardian(pet)}
          petId={pet.pet_id}
          onOpened={(message) => {
            setStatus(message);
            onChanged();
          }}
        />
      )}
      <Entries
        title="Support cases about this pet"
        empty="No support cases about this pet or its card."
        entries={cases((about) => about !== "guardian")}
      />
      <Entries
        title="Uses a business disputes"
        empty="No business has disputed a use of this card."
        entries={record.disputes.map((d) => ({
          key: d.redemption_id,
          title: d.offer_title,
          badge: (
            <Badge tone={d.open ? "warning" : "neutral"}>
              {d.open
                ? "Waiting for a decision"
                : d.outcome === "upheld"
                  ? "Business was right"
                  : d.outcome === "rejected"
                    ? "Use stands"
                    : "Closed"}
            </Badge>
          ),
          lines: [d.business_name, `Reported ${requestDate(d.reported_at)}`],
          note: d.note,
        }))}
      />
      <Entries
        title="The Guardian’s other support cases"
        empty="No other cases."
        entries={cases((about) => about === "guardian")}
      />
    </div>
  );
}

function History({ record }: { record: AdminPetRecord }) {
  return (
    <div className="requestGroup">
      <Entries
        title="Guardians"
        empty="No Guardian yet."
        entries={record.guardians.map((g) => ({
          key: `${g.member_id}-${g.started_at}`,
          title: memberLink(g.member_id, g.name ?? g.email ?? "Unnamed member"),
          badge: (
            <Badge tone={g.status === "active" ? "success" : "neutral"}>
              {words(g.status)}
            </Badge>
          ),
          lines: [
            g.email,
            words(g.relationship),
            period(g.started_at, g.ended_at),
            g.end_reason && words(g.end_reason),
          ],
        }))}
      />
      <Entries
        title="Shelter care"
        empty="No shelter has entered this pet."
        entries={record.shelters.map((s) => ({
          key: `${s.organization_id}-${s.started_at}`,
          title: s.name,
          badge: <Badge>{words(s.status)}</Badge>,
          lines: [
            period(s.started_at, s.ended_at),
            s.shelter_reference && `Shelter’s number ${s.shelter_reference}`,
          ],
        }))}
      />
      <Entries
        title="Verified adoptions"
        empty="No verified adoption."
        entries={record.adoptions.map((a) => ({
          key: a.verified_at,
          title: a.shelter_name,
          badge: (
            <Badge tone={a.status === "verified" ? "success" : "warning"}>
              {adoptionText[a.status] ?? words(a.status)}
            </Badge>
          ),
          lines: [
            words(a.path),
            a.adoption_date && `Adopted ${a.adoption_date}`,
            `Verified ${requestDate(a.verified_at)}`,
          ],
          note: a.reason,
        }))}
      />
      <Entries
        title="Returns and rehoming"
        empty="No moves."
        entries={record.moves.map((m) => ({
          key: m.move_id,
          title: moveKind[m.kind as PetMove["move_kind"]] ?? words(m.kind),
          badge: (
            <Badge tone={m.decided_at ? "neutral" : "warning"}>
              {moveStatus[m.status as PetMove["move_status"]] ??
                words(m.status)}
            </Badge>
          ),
          lines: [m.shelter_name, period(m.requested_at, m.decided_at)],
          note: [m.reason, m.note].filter(Boolean).join(" · "),
        }))}
      />
      <Entries
        title="ShelterCARDs"
        empty="No card issued."
        entries={record.cards.map((c) => ({
          key: c.code,
          title: c.code,
          badge: (
            <Badge tone={c.stands ? "success" : "danger"}>
              {c.stands ? "Active" : "Stopped"}
            </Badge>
          ),
          lines: [
            c.shelter_name,
            `Issued ${requestDate(c.issued_at)}`,
            c.revoked_at && `Revoked ${requestDate(c.revoked_at)}`,
          ],
          note: c.reason,
        }))}
      />
    </div>
  );
}

function Pledges({ record }: { record: AdminPetRecord }) {
  return (
    <div className="requestGroup">
      <Entries
        title="Shelter pledges from this card"
        empty="No pledges recorded. Pledges are switched off."
        entries={record.pledges.map((p) => ({
          key: p.pledge_id,
          title: priceText(p.amount_minor),
          badge: (
            <Badge tone={p.reversed ? "warning" : "info"}>
              {pledgeText(p)}
            </Badge>
          ),
          lines: [
            p.business_name,
            p.offer_title,
            p.recipient_name && `For ${p.recipient_name}`,
            requestDate(p.created_at),
          ],
        }))}
      />
      <p>This page shows what is recorded. It cannot move money.</p>
    </div>
  );
}

function PetRecord({
  pet,
  onBack,
  onChanged,
}: {
  pet: AdminPet;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [record, setRecord] = useState<AdminPetRecord>();
  const [problem, setProblem] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await supabase!.rpc("platform_pet_record", {
      p_pet_id: pet.pet_id,
    });
    if (error || !data) setProblem("This pet’s record could not be loaded.");
    else setRecord(data as AdminPetRecord);
  }, [pet.pet_id]);
  useEffect(() => {
    void load();
  }, [load]);
  const panel = (body: (loaded: AdminPetRecord) => ReactNode) =>
    record ? (
      body(record)
    ) : problem ? (
      <p role="alert">{problem}</p>
    ) : (
      <p>Loading…</p>
    );
  return (
    <RecordPage
      title={petName(pet)}
      badge={
        <>
          {cardBadge(pet)} {lookBadge(pet)}
        </>
      }
      backLabel="Back to pets"
      onBack={onBack}
      details={facts(pet, record)}
      tabs={[
        {
          id: "issues",
          label: "Issues",
          panel: panel((loaded) => (
            <Issues
              pet={pet}
              record={loaded}
              onChanged={() => {
                void load();
                onChanged();
              }}
            />
          )),
        },
        {
          id: "use",
          label: "Card use",
          panel: <TransactionList p_pet_id={pet.pet_id} />,
        },
        {
          id: "history",
          label: "History",
          panel: panel((loaded) => <History record={loaded} />),
        },
        {
          id: "pledges",
          label: "Pledges",
          panel: panel((loaded) => <Pledges record={loaded} />),
        },
      ]}
    />
  );
}

/** Issue 607: every pet on the site, for administrators only. */
export function PetsWorkspace() {
  const [rows, setRows] = useState<AdminPet[]>();
  const [problem, setProblem] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [recordId, setRecordId] = useRecordParam();
  const load = useCallback(
    () =>
      loadAll<AdminPet>("platform_pets").then(setRows, () =>
        setProblem("Pets could not be loaded."),
      ),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const record = rows?.find((r) => r.pet_id === recordId);

  return (
    <RecordWorkspace
      recordId={recordId}
      record={
        record && (
          <PetRecord
            key={record.pet_id}
            pet={record}
            onBack={() => setRecordId(null)}
            onChanged={() => void load()}
          />
        )
      }
    >
      <h1 className="workspacePageTitle">Pets</h1>
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p role="status">Loading pets…</p>}
      {rows && (
        <RecordList
          label="Pets"
          csvName="pets"
          rows={rows}
          rowId={(r) => r.pet_id}
          columns={columns}
          views={views}
          initialSort={{ column: "added", direction: "descending" }}
          emptyText="No pets yet."
          selectedId={selectedId}
          onSelect={setSelectedId}
          onOpen={setRecordId}
          panel={(row) => (
            <>
              {cardBadge(row)}
              {lookBadge(row)}
              {facts(row)}
            </>
          )}
        />
      )}
    </RecordWorkspace>
  );
}
