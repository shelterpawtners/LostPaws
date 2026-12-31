import { useCallback, useEffect, useRef, useState } from "react";
import { Badge, Button, Field } from "../../design/ui";
import { formatDate } from "../../lib/passport-lifecycle";
import { supabase } from "../../lib/supabase";
import { requestDate } from "./OrganizationAccessRequests";
import "./requests.css";

export type AdoptionConfirmation = {
  request_id: string;
  pet_name: string;
  guardian_name: string | null;
  guardian_email: string | null;
  shelter_name: string;
  shelter_contact_name: string | null;
  shelter_email: string | null;
  shelter_phone: string | null;
  shelter_website: string | null;
  approximate_adoption_date: string | null;
  requested_at: string;
  request_status: string;
  contacted_at: string | null;
  contact_method: string | null;
  contact_note: string | null;
  reply_review_pending: boolean;
  evidence_review_pending: boolean;
};

const statusText: Record<string, string> = {
  submitted: "Asked, nothing sent",
  delivery_pending: "Asked, nothing sent",
  sent: "Sent to shelter",
  viewed: "Shelter opened the link",
  more_information_requested: "Shelter asked for more",
  delivery_failed: "Email failed",
  expired: "Link expired",
  confirmed: "Shelter replied",
};
const methodText: Record<string, string> = {
  phone: "Phone",
  email: "Email",
  in_person: "In person",
  website_or_social: "Website or social message",
};

export function daysWaiting(requestedAt: string, now = Date.now()) {
  const days = Math.floor((now - Date.parse(requestedAt)) / 86_400_000);
  return days < 1 ? "Asked today" : `Waiting ${days} day${days > 1 ? "s" : ""}`;
}

/** The value a datetime-local input needs, in the administrator's own time. */
function localNow() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

/**
 * Issue 607: who is waiting for a shelter to confirm an adoption, oldest first.
 * No email is sent from here; contacts made by hand are recorded in the audit.
 */
export function AdoptionConfirmationsAdmin() {
  const [rows, setRows] = useState<AdoptionConfirmation[]>();
  const [problem, setProblem] = useState("");
  const [status, setStatus] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);

  const load = useCallback(() => {
    let current = true;
    void supabase
      ?.rpc("platform_adoption_confirmations")
      .then(({ data, error }) => {
        if (!current) return;
        if (error) setProblem("Adoption confirmations could not be loaded.");
        else {
          setProblem("");
          setRows((data as AdoptionConfirmation[]) ?? []);
        }
      });
    return () => {
      current = false;
    };
  }, []);
  useEffect(() => load(), [load]);

  return (
    <section
      className="panel requestQueue"
      aria-labelledby="adoption-confirmations"
    >
      <h2 id="adoption-confirmations" tabIndex={-1} ref={heading}>
        Adoption confirmations
      </h2>
      <p>
        No email is sent automatically, so contact each shelter yourself. An
        adoption needs both the paperwork and the shelter’s confirmation: ask
        the Guardian to upload the papers, then record what the shelter told you
        beside them.
      </p>
      <p role="status" aria-live="polite" className="requestQueueStatus">
        {status}
      </p>
      {problem && <p role="alert">{problem}</p>}
      {!rows && !problem && <p>Loading adoption confirmations…</p>}
      {rows?.length === 0 && <p>No one is waiting.</p>}
      {!!rows?.length && (
        <ul className="requestList">
          {rows.map((row) => (
            <Confirmation
              key={row.request_id}
              row={row}
              onSaved={() => {
                setStatus(`Contact recorded for ${row.pet_name}.`);
                heading.current?.focus();
                load();
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function Confirmation({
  row,
  onSaved,
}: {
  row: AdoptionConfirmation;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  // The address is Guardian-entered: only a web address becomes a link.
  const website = row.shelter_website;
  const facts: [string, React.ReactNode][] = [
    ["Guardian", row.guardian_name],
    [
      "Guardian email",
      row.guardian_email && (
        <a href={`mailto:${row.guardian_email}`}>{row.guardian_email}</a>
      ),
    ],
    ["Shelter", row.shelter_name],
    ["Shelter contact", row.shelter_contact_name],
    [
      "Shelter phone",
      row.shelter_phone && (
        <a href={`tel:${row.shelter_phone}`}>{row.shelter_phone}</a>
      ),
    ],
    [
      "Shelter email",
      row.shelter_email && (
        <a href={`mailto:${row.shelter_email}`}>{row.shelter_email}</a>
      ),
    ],
    [
      "Website or social",
      website && /^https?:\/\//i.test(website) ? (
        <a href={website} target="_blank" rel="noreferrer">
          {website}
        </a>
      ) : (
        website
      ),
    ],
    [
      "Adopted about",
      row.approximate_adoption_date &&
        formatDate(row.approximate_adoption_date),
    ],
    ["Asked on", requestDate(row.requested_at)],
    ["Status", statusText[row.request_status] ?? row.request_status],
    [
      "Last contacted",
      row.contacted_at &&
        `${requestDate(row.contacted_at)}, ${methodText[row.contact_method ?? ""] ?? row.contact_method}`,
    ],
    ["Contact note", row.contact_note],
  ];

  async function save(form: FormData) {
    const when = new Date(String(form.get("when")));
    if (Number.isNaN(when.getTime()))
      return setProblem("Enter when you contacted the shelter.");
    setBusy(true);
    setProblem("");
    const { error } = await supabase!.rpc("platform_record_shelter_contact", {
      p_request_id: row.request_id,
      p_method: String(form.get("method")),
      p_contacted_at: when.toISOString(),
      p_note: String(form.get("note")).trim() || undefined,
    });
    setBusy(false);
    if (error) return setProblem(error.message || "That could not be saved.");
    setOpen(false);
    onSaved();
  }

  return (
    <li className="requestItem">
      <div className="requestItemHead">
        <h3>{row.pet_name}</h3>
        <Badge tone="warning">{daysWaiting(row.requested_at)}</Badge>
      </div>
      <dl className="requestFacts">
        {facts
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
      </dl>
      {(row.reply_review_pending || row.evidence_review_pending) && (
        <p>
          {row.reply_review_pending && (
            <a href="#shelter-confirmation-queue">Review the shelter’s reply</a>
          )}
          {row.reply_review_pending && row.evidence_review_pending && " · "}
          {row.evidence_review_pending && (
            <a href="#adoption-review-queue">Review the adoption papers</a>
          )}
        </p>
      )}
      {open ? (
        <form
          className="requestReason"
          onSubmit={(event) => {
            event.preventDefault();
            void save(new FormData(event.currentTarget));
          }}
        >
          <Field label="How">
            <select name="method" required autoFocus defaultValue="">
              <option value="" disabled>
                Choose one
              </option>
              {Object.entries(methodText).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="When">
            <input
              name="when"
              type="datetime-local"
              required
              defaultValue={localNow()}
              max={localNow()}
            />
          </Field>
          <Field label="Note (optional)" error={problem}>
            <textarea name="note" rows={2} maxLength={1000} />
          </Field>
          <div className="requestActions">
            <Button type="submit" size="sm" variant="save" disabled={busy}>
              {busy ? "Saving…" : "Save contact"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Go back
            </Button>
          </div>
        </form>
      ) : (
        <div className="requestActions">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            aria-label={`Record shelter contact: ${row.pet_name}`}
            onClick={() => {
              setProblem("");
              setOpen(true);
            }}
          >
            Record shelter contact
          </Button>
        </div>
      )}
    </li>
  );
}
