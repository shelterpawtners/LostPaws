import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  PageHeader,
  type BadgeTone,
} from "../../design/ui";
import {
  Facts,
  ReasonedActions,
  RecordList,
  RecordPage,
  RecordWorkspace,
  useRecordParam,
  WorkspaceShell,
  type Column,
  type SavedView,
} from "../workspace";
import {
  adoptionErrorMessage,
  adoptionStatusLabel,
  cleanReportCard,
  formatSignupCode,
  reportCardRows,
  type AdoptedOutPet,
  type ReportCard,
} from "../../lib/adopted-out";
import {
  loadShelterOrgs,
  type ShelterOrg,
} from "../../lib/shelter-organizations";
import { supabase } from "../../lib/supabase";
import { SignupCodeCard } from "./SignupCodeCard";
import "./shelter-adoptions.css";

type Org = ShelterOrg;

const statusTone: Record<string, BadgeTone> = {
  staged: "warning",
  invited: "info",
  accepted: "success",
  conflict: "danger",
};

const today = () => new Date().toISOString().slice(0, 10);
const newAdoptionId = () =>
  `A-${today().replace(/-/g, "")}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

const day = (value: string) =>
  new Date(`${value}T12:00:00`).toLocaleDateString();
const basics = (row: AdoptedOutPet) =>
  [row.species, row.breed, row.sex].filter(Boolean).join(" · ");
const badge = (row: AdoptedOutPet) => (
  <Badge tone={statusTone[row.status] ?? "neutral"}>
    {adoptionStatusLabel(row.status)}
  </Badge>
);

const columns: Column<AdoptedOutPet>[] = [
  { id: "pet", label: "Pet", value: (r) => r.pet_name },
  { id: "species", label: "Species", value: (r) => r.species, filter: true },
  { id: "adopter", label: "Adopter", value: (r) => r.adopter_name ?? "" },
  {
    id: "status",
    label: "Status",
    value: (r) => adoptionStatusLabel(r.status),
    render: badge,
  },
  {
    id: "adopted",
    label: "Adopted",
    value: (r) => r.adoption_date,
    render: (r) => day(r.adoption_date),
  },
  {
    id: "email",
    label: "Adopter email",
    value: (r) => r.adopter_email ?? "",
    optional: true,
  },
  {
    id: "microchip",
    label: "Microchip",
    value: (r) => r.microchip_number ?? "",
    optional: true,
  },
  {
    id: "number",
    label: "Adoption number",
    value: (r) => r.source_adoption_id,
    optional: true,
  },
];

const view = (
  id: string,
  label: string,
  status?: string,
): SavedView<AdoptedOutPet> => ({
  id,
  label,
  match: (r) => !status || r.status === status,
});
const views = [
  view("all", "All"),
  view("invited", "Waiting for adopter", "invited"),
  view("staged", "Code not issued", "staged"),
  view("conflict", "Needs review", "conflict"),
  view("accepted", "Adopter signed up", "accepted"),
];

type FormState = {
  source_adoption_id: string;
  source_animal_id: string;
  pet_name: string;
  species: string;
  breed: string;
  sex: string;
  approximate_birth_date: string;
  microchip_number: string;
  adoption_date: string;
  adopter_name: string;
  adopter_email: string;
  consent: boolean;
  card: ReportCard;
};
const emptyForm = (): FormState => ({
  source_adoption_id: newAdoptionId(),
  source_animal_id: "",
  pet_name: "",
  species: "dog",
  breed: "",
  sex: "",
  approximate_birth_date: "",
  microchip_number: "",
  adoption_date: today(),
  adopter_name: "",
  adopter_email: "",
  consent: false,
  card: { weight_unit: "lb" },
});

/** Shelter staff: record adoptions and hand adopters a one-time sign-up code (W-052). */
export function ShelterAdoptionsPage({ userId }: { userId: string }) {
  const [orgs, setOrgs] = useState<Org[] | null>();
  const [orgId, setOrgId] = useState("");
  const [rows, setRows] = useState<AdoptedOutPet[] | null>();
  const [recording, setRecording] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [shown, setShown] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [recordId, setRecordId] = useRecordParam();
  const codeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!supabase) return setOrgs(null);
    let current = true;
    loadShelterOrgs(userId).then(
      (list) => {
        if (!current) return;
        setOrgs(list);
        setOrgId((id) => id || list[0]?.id || "");
      },
      () => {
        if (current) setOrgs(null);
      },
    );
    return () => {
      current = false;
    };
  }, [userId]);

  const load = useCallback(async () => {
    if (!supabase || !orgId) return;
    const { data, error } = await supabase.rpc("list_adopted_out_pets", {
      p_shelter_organization_id: orgId,
    });
    setRows(error ? null : ((data ?? []) as AdoptedOutPet[]));
  }, [orgId]);
  useEffect(() => {
    setRows(undefined);
    void load();
  }, [load]);

  useEffect(() => {
    if (shown) codeRef.current?.focus();
  }, [shown]);

  const orgName = orgs?.find((o) => o.id === orgId)?.name ?? "your shelter";
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const setCard = (key: keyof ReportCard, value: string) =>
    setForm((f) => ({ ...f, card: { ...f.card, [key]: value } }));

  async function issueCode(id: string) {
    if (!supabase) return;
    setBusy(true);
    setError("");
    const { data, error } = await supabase.rpc("issue_adoption_signup_code", {
      p_activation_id: id,
    });
    setBusy(false);
    if (error) return setError(adoptionErrorMessage(error));
    if (data?.[0]?.status === "expired")
      setError("This adoption’s invitation window has closed.");
    await load();
    if (!recordId) setSelectedId(id);
    setShown(data?.[0]?.signup_code ? id : null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase || busy) return;
    if (!form.consent) {
      setError("Confirm the adopter asked for a sign-up code.");
      return;
    }
    setBusy(true);
    setError("");
    const { card, consent: _consent, ...pet } = form;
    const payload = Object.fromEntries(
      Object.entries({ ...pet, consent_basis: "adopter_requested" }).filter(
        ([, v]) => typeof v === "string" && v.trim() !== "",
      ),
    );
    const recorded = await supabase.rpc("record_adoption_activation", {
      p_shelter_organization_id: orgId,
      p_activation: payload,
    });
    const id = recorded.data?.[0]?.activation_id as string | undefined;
    if (recorded.error || !id) {
      setBusy(false);
      return setError(adoptionErrorMessage(recorded.error));
    }
    if (recorded.data?.[0]?.status === "conflict") {
      setBusy(false);
      await load();
      setRecording(false);
      return setError(
        "We already have a pet with this shelter animal ID. It is listed as needing review.",
      );
    }
    const cleaned = cleanReportCard(card);
    if (Object.keys(cleaned).length > 0) {
      const saved = await supabase.rpc("set_adoption_report_card", {
        p_activation_id: id,
        p_report_card: cleaned,
      });
      if (saved.error) {
        setBusy(false);
        await load();
        return setError(
          `${form.pet_name} was recorded, but the report card didn’t save: ${adoptionErrorMessage(saved.error)}`,
        );
      }
    }
    setBusy(false);
    setRecording(false);
    setForm(emptyForm());
    setStatus(`${form.pet_name} is recorded.`);
    await issueCode(id);
  }

  const withdraw = async (id: string, reason: string) => {
    const { error } = await supabase!.rpc("withdraw_adoption_activation", {
      p_activation_id: id,
      p_reason: reason,
    });
    return {
      error: error ? { message: adoptionErrorMessage(error) } : null,
    };
  };

  const select = (id: string | null) => {
    if (!recordId) setSelectedId(id);
    setShown(null);
    setStatus("");
    setError("");
  };
  const facts = (row: AdoptedOutPet) => (
    <Facts
      items={[
        ["Pet", basics(row)],
        [
          "Adopted",
          `${day(row.adoption_date)}${row.adopter_name ? ` by ${row.adopter_name}` : ""}`,
        ],
        ["Adopter email", row.adopter_email],
        ["Microchip", row.microchip_number ?? "Not recorded"],
        ["Adoption number", row.source_adoption_id],
        [
          "Sign-up code",
          row.signup_code && (
            <span className="adoptedPet__code">
              {formatSignupCode(row.signup_code)}
            </span>
          ),
        ],
      ]}
    />
  );
  const reportCard = (row: AdoptedOutPet) => {
    const card = reportCardRows(row.report_card ?? {});
    return card.length > 0 ? (
      <Facts items={card} />
    ) : (
      <p className="shelterAdoptions__note">No report card recorded.</p>
    );
  };
  const actions = (row: AdoptedOutPet) => (
    <>
      {shown === row.activation_id && row.signup_code && (
        <div ref={codeRef} tabIndex={-1} className="adoptedPet__panel">
          <SignupCodeCard
            code={row.signup_code}
            petName={row.pet_name}
            shelterName={orgName}
            expiresAt={row.expires_at}
          />
        </div>
      )}
      <div className="adoptedPet__actions">
        {row.signup_code && (
          <Button
            variant="secondary"
            size="sm"
            aria-expanded={shown === row.activation_id}
            onClick={() =>
              setShown(shown === row.activation_id ? null : row.activation_id)
            }
          >
            {shown === row.activation_id ? "Hide QR code" : "Show QR code"}
          </Button>
        )}
        {row.can_issue_code && (
          <Button
            variant={row.signup_code ? "ghost" : "secondary"}
            size="sm"
            disabled={busy}
            onClick={() => void issueCode(row.activation_id)}
          >
            {row.signup_code ? "Replace code" : "Get sign-up code"}
          </Button>
        )}
      </div>
      {row.can_withdraw && (
        <ReasonedActions
          key={`withdraw-${row.activation_id}`}
          subject={row.pet_name}
          choices={[
            {
              id: "withdraw",
              label: "Withdraw",
              title: `Withdraw ${row.pet_name}’s adoption`,
              effect: "Its sign-up code stops working.",
              variant: "cancel",
              run: (reason) => withdraw(row.activation_id, reason),
              done: "Withdrawn. Its sign-up code no longer works.",
            },
          ]}
          reasonLabel={`Why withdraw ${row.pet_name}’s adoption?`}
          minReason={1}
          reasonMissing="Add a short reason, such as “Returned to the shelter”."
          backLabel="Keep it"
          onDone={(message) => {
            setStatus(message);
            void load();
          }}
        />
      )}
    </>
  );
  const record = rows?.find((r) => r.activation_id === recordId);
  // Inside the record or panel, a failed action reports beside its buttons.
  const problem = error && (
    <p role="alert" className="shelterAdoptions__error">
      {error}
    </p>
  );

  if (orgs === undefined)
    return (
      <p role="status" className="shelterAdoptions__note">
        Loading your shelter…
      </p>
    );
  if (orgs === null)
    return (
      <p role="alert" className="shelterAdoptions__error">
        We couldn’t load your shelter. Try again.
      </p>
    );
  if (orgs.length === 0)
    return (
      <EmptyState
        title="For shelter and rescue staff"
        action={<Button to="/dashboard">Back to your dashboard</Button>}
      >
        Join or claim your shelter or rescue to record adoptions.
      </EmptyState>
    );

  return (
    <WorkspaceShell
      label="Shelter pages"
      items={[{ id: "adoptions", label: "Adoptions" }]}
      current="adoptions"
      onSelect={() => setRecordId(null)}
    >
      <RecordWorkspace
        recordId={recordId}
        record={
          record && (
            <RecordPage
              key={record.activation_id}
              title={record.pet_name}
              badge={badge(record)}
              backLabel="Back to adoptions"
              onBack={() => setRecordId(null)}
              status={status}
              actions={
                <>
                  {problem}
                  {actions(record)}
                </>
              }
              details={facts(record)}
              tabs={[
                {
                  id: "report-card",
                  label: "Report card",
                  panel: reportCard(record),
                },
              ]}
            />
          )
        }
      >
        <div className="shelterAdoptions">
          <PageHeader
            title="Adopted-out pets"
            lead="Record each adoption and give the adopter a one-time sign-up code. Their pet joins with a confirmed adoption, ready for ShelterCARD offers."
            actions={
              !recording && (
                <Button
                  onClick={() => {
                    setRecording(true);
                    setError("");
                  }}
                >
                  Record an adoption
                </Button>
              )
            }
          />
          {orgs.length > 1 && (
            <Field label="Shelter or rescue">
              <select value={orgId} onChange={(e) => setOrgId(e.target.value)}>
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {!selectedId && (
            <p
              role="status"
              aria-live="polite"
              className="shelterAdoptions__status"
            >
              {status}
            </p>
          )}
          {!selectedId && !record && problem}

          {recording && (
            <Card as="section" aria-labelledby="record-title">
              <form className="adoptionForm" onSubmit={submit} noValidate>
                <h2 id="record-title">Record an adoption</h2>
                <fieldset>
                  <legend>Pet</legend>
                  <Field label="Name">
                    <input
                      required
                      maxLength={100}
                      value={form.pet_name}
                      onChange={(e) => set("pet_name", e.target.value)}
                    />
                  </Field>
                  <Field label="Species">
                    <select
                      value={form.species}
                      onChange={(e) => set("species", e.target.value)}
                    >
                      <option value="dog">Dog</option>
                      <option value="cat">Cat</option>
                      <option value="rabbit">Rabbit</option>
                      <option value="other">Other</option>
                    </select>
                  </Field>
                  <Field label="Breed or mix">
                    <input
                      maxLength={100}
                      value={form.breed}
                      onChange={(e) => set("breed", e.target.value)}
                    />
                  </Field>
                  <Field label="Sex">
                    <select
                      value={form.sex}
                      onChange={(e) => set("sex", e.target.value)}
                    >
                      <option value="">Not recorded</option>
                      <option value="female">Female</option>
                      <option value="male">Male</option>
                      <option value="unknown">Unknown</option>
                    </select>
                  </Field>
                  <Field label="Birth date or estimate">
                    <input
                      type="date"
                      max={form.adoption_date || today()}
                      value={form.approximate_birth_date}
                      onChange={(e) =>
                        set("approximate_birth_date", e.target.value)
                      }
                    />
                  </Field>
                  <Field
                    label="Microchip number"
                    help="9 to 15 letters or digits. Spaces are fine."
                  >
                    <input
                      inputMode="text"
                      autoComplete="off"
                      maxLength={20}
                      value={form.microchip_number}
                      onChange={(e) => set("microchip_number", e.target.value)}
                    />
                  </Field>
                </fieldset>

                <fieldset>
                  <legend>Adoption</legend>
                  <Field label="Adoption date">
                    <input
                      type="date"
                      required
                      max={today()}
                      value={form.adoption_date}
                      onChange={(e) => set("adoption_date", e.target.value)}
                    />
                  </Field>
                  <Field
                    label="Adoption or contract number"
                    help="We filled one in. Replace it with yours if you use them."
                  >
                    <input
                      required
                      maxLength={100}
                      value={form.source_adoption_id}
                      onChange={(e) =>
                        set("source_adoption_id", e.target.value)
                      }
                    />
                  </Field>
                  <Field label="Shelter animal ID" help="Optional.">
                    <input
                      maxLength={100}
                      value={form.source_animal_id}
                      onChange={(e) => set("source_animal_id", e.target.value)}
                    />
                  </Field>
                  <Field label="Adopter’s name">
                    <input
                      required
                      autoComplete="off"
                      maxLength={200}
                      value={form.adopter_name}
                      onChange={(e) => set("adopter_name", e.target.value)}
                    />
                  </Field>
                  <Field
                    label="Adopter’s email"
                    help="Your shelter's staff and ShelterPawtners administrators can see it."
                  >
                    <input
                      type="email"
                      required
                      autoComplete="off"
                      maxLength={254}
                      value={form.adopter_email}
                      onChange={(e) => set("adopter_email", e.target.value)}
                    />
                  </Field>
                </fieldset>

                <fieldset>
                  <legend>Report card</legend>
                  <p className="adoptionForm__note">
                    What you know about the pet. Leave out medical history.
                  </p>
                  <Field label="Colour and markings">
                    <input
                      maxLength={100}
                      value={form.card.color_markings ?? ""}
                      onChange={(e) =>
                        setCard("color_markings", e.target.value)
                      }
                    />
                  </Field>
                  <div className="adoptionForm__row">
                    <Field label="Weight">
                      <input
                        inputMode="decimal"
                        maxLength={5}
                        value={form.card.weight ?? ""}
                        onChange={(e) => setCard("weight", e.target.value)}
                      />
                    </Field>
                    <Field label="Unit">
                      <select
                        value={form.card.weight_unit ?? "lb"}
                        onChange={(e) => setCard("weight_unit", e.target.value)}
                      >
                        <option value="lb">lb</option>
                        <option value="kg">kg</option>
                      </select>
                    </Field>
                  </div>
                  <Field label="Spayed or neutered">
                    <select
                      value={form.card.altered_status ?? ""}
                      onChange={(e) =>
                        setCard("altered_status", e.target.value)
                      }
                    >
                      <option value="">Not recorded</option>
                      <option value="spayed">Spayed</option>
                      <option value="neutered">Neutered</option>
                      <option value="unaltered">Not spayed or neutered</option>
                      <option value="unknown">Unknown</option>
                    </select>
                  </Field>
                  {(
                    [
                      ["good_with_dogs", "Good with dogs"],
                      ["good_with_cats", "Good with cats"],
                      ["good_with_kids", "Good with children"],
                    ] as const
                  ).map(([key, label]) => (
                    <Field key={key} label={label}>
                      <select
                        value={form.card[key] ?? ""}
                        onChange={(e) => setCard(key, e.target.value)}
                      >
                        <option value="">Not recorded</option>
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                        <option value="not_tested">Not tested</option>
                      </select>
                    </Field>
                  ))}
                  <Field label="Energy">
                    <select
                      value={form.card.energy_level ?? ""}
                      onChange={(e) => setCard("energy_level", e.target.value)}
                    >
                      <option value="">Not recorded</option>
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                    </select>
                  </Field>
                  <Field label="Personality">
                    <textarea
                      rows={3}
                      maxLength={500}
                      value={form.card.personality ?? ""}
                      onChange={(e) => setCard("personality", e.target.value)}
                    />
                  </Field>
                  <Field
                    label="Care notes"
                    help="Feeding, routines, favourite things."
                  >
                    <textarea
                      rows={3}
                      maxLength={1000}
                      value={form.card.care_notes ?? ""}
                      onChange={(e) => setCard("care_notes", e.target.value)}
                    />
                  </Field>
                </fieldset>

                <label className="adoptionForm__consent">
                  <input
                    type="checkbox"
                    checked={form.consent}
                    onChange={(e) => set("consent", e.target.checked)}
                  />
                  <span>
                    The adopter asked for a sign-up code to add their pet.
                  </span>
                </label>
                <div className="adoptionForm__actions">
                  <Button type="submit" disabled={busy}>
                    {busy ? "Saving…" : "Save and get sign-up code"}
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setRecording(false);
                      setError("");
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            </Card>
          )}

          <section aria-labelledby="adopted-list-title" className="adoptedList">
            <h2 id="adopted-list-title">Adopted out from {orgName}</h2>
            {rows === undefined && (
              <p role="status" className="shelterAdoptions__note">
                Loading adoptions…
              </p>
            )}
            {rows === null && (
              <p role="alert" className="shelterAdoptions__error">
                We couldn’t load your adoptions.
              </p>
            )}
            {rows && (
              <RecordList
                key={orgId}
                label="Adoptions"
                csvName="adoptions"
                rows={rows}
                rowId={(r) => r.activation_id}
                columns={columns}
                views={views}
                initialSort={{ column: "adopted", direction: "descending" }}
                emptyText="No adoptions recorded yet. Record one to give its adopter a code."
                selectedId={selectedId}
                onSelect={select}
                onOpen={setRecordId}
                panelStatus={status}
                panel={(row) => (
                  <>
                    {badge(row)}
                    {problem}
                    {actions(row)}
                    {facts(row)}
                    <h3>Report card</h3>
                    {reportCard(row)}
                  </>
                )}
              />
            )}
          </section>
        </div>
      </RecordWorkspace>
    </WorkspaceShell>
  );
}
