/** Shelter dashboard and reports (issue 607 L3). */
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  Button,
  EmptyState,
  Field,
  LoadingState,
  Notice,
  PageHeader,
} from "../../design/ui";
import {
  loadShelterOrgs,
  type ShelterOrg,
} from "../../lib/shelter-organizations";
import { day, today } from "../shelter-adoptions/shared";
import {
  bucketLabels,
  dashboardErrorMessage,
  loadCounts,
  loadItems,
  loadReport,
  loadReportRows,
  metricLabels,
  petHref,
  reportCsv,
  stageBuckets,
  todoBuckets,
  type Bucket,
  type Counts,
  type DashboardItem,
  type ReportRow,
  type ReportSummary,
} from "./dashboard";
import { ShelterWorkspace } from "./ShelterWorkspace";
import "./shelter-dashboard.css";

/** The pets behind one count. */
function PetList({
  organizationId,
  bucket,
}: {
  organizationId: string;
  bucket: Bucket;
}) {
  const [items, setItems] = useState<DashboardItem[]>();
  const [error, setError] = useState("");
  const more = useCallback(
    async (offset: number, current: () => boolean = () => true) => {
      try {
        const page = await loadItems(organizationId, bucket, offset);
        if (!current()) return;
        setError("");
        setItems((shown) => (offset ? [...(shown ?? []), ...page] : page));
      } catch (e) {
        if (current()) setError(dashboardErrorMessage(e));
      }
    },
    [organizationId, bucket],
  );
  useEffect(() => {
    let current = true;
    void more(0, () => current);
    return () => {
      current = false;
    };
  }, [more]);

  const total = Number(items?.[0]?.total_count ?? 0);
  return (
    <section className="shelterDash__list" aria-label={bucketLabels[bucket]}>
      <h3>{bucketLabels[bucket]}</h3>
      {error && <Notice tone="danger">{error}</Notice>}
      {!items && !error && <LoadingState>Loading</LoadingState>}
      {items && !items.length && <p>No pets here right now.</p>}
      {!!items?.length && (
        <ul>
          {items.map((pet) => (
            <li key={pet.shelter_pet_id}>
              <Link to={petHref(pet.shelter_pet_id, organizationId)}>
                {pet.pet_name}
              </Link>
              <span>
                {[pet.species, pet.source_animal_id]
                  .filter(Boolean)
                  .join(" · ")}
                {pet.due_at ? ` · expires ${day(pet.due_at)}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
      {items && items.length < total && (
        <Button variant="secondary" onClick={() => void more(items.length)}>
          Show more ({total - items.length})
        </Button>
      )}
    </section>
  );
}

function CountButton({
  bucket,
  counts,
  selected,
  onSelect,
}: {
  bucket: Bucket;
  counts: Counts;
  selected: Bucket | null;
  onSelect: (bucket: Bucket | null) => void;
}) {
  return (
    <li>
      <button
        type="button"
        className="shelterDash__count"
        aria-pressed={selected === bucket}
        onClick={() => onSelect(selected === bucket ? null : bucket)}
      >
        <strong>{counts[bucket] ?? 0}</strong>
        <span>{bucketLabels[bucket]}</span>
      </button>
    </li>
  );
}

const monthAgo = () => {
  const date = new Date(`${today()}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 29);
  return date.toISOString().slice(0, 10);
};

function Reports({ organizationId }: { organizationId: string }) {
  const [from, setFrom] = useState(monthAgo);
  const [to, setTo] = useState(today);
  const [range, setRange] = useState(() => ({ from, to }));
  const [report, setReport] = useState<{
    summary: ReportSummary;
    rows: ReportRow[];
  }>();
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    setReport(undefined);
    setError("");
    Promise.all([
      loadReport(organizationId, range.from, range.to),
      loadReportRows(organizationId, range.from, range.to),
    ]).then(
      ([summary, rows]) => {
        if (current) setReport({ summary, rows });
      },
      (e) => {
        if (current) setError(dashboardErrorMessage(e));
      },
    );
    return () => {
      current = false;
    };
  }, [organizationId, range]);

  function show(event: FormEvent) {
    event.preventDefault();
    setRange({ from, to });
  }

  function download() {
    if (!report) return;
    // The byte order mark lets Excel read accented names.
    const url = URL.createObjectURL(
      new Blob(["﻿", reportCsv(report.rows)], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `shelter-report-${range.from}-to-${range.to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const s = report?.summary;
  return (
    <section className="shelterDash__reports" aria-labelledby="shelter-reports">
      <h2 id="shelter-reports">Reports</h2>
      <form onSubmit={show}>
        <Field label="From">
          <input
            type="date"
            required
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
          />
        </Field>
        <Field label="To">
          <input
            type="date"
            required
            value={to}
            min={from}
            onChange={(e) => setTo(e.target.value)}
          />
        </Field>
        <Button type="submit" variant="secondary">
          Show report
        </Button>
      </form>
      {error && <Notice tone="danger">{error}</Notice>}
      {!report && !error && <LoadingState>Loading</LoadingState>}
      {s && report && (
        <>
          <p>
            {day(range.from)} to {day(range.to)}
          </p>
          <dl>
            <div>
              <dt>Pets entered</dt>
              <dd>{s.pets_entered}</dd>
            </div>
            <div>
              <dt>Adoptions completed</dt>
              <dd>{s.adoptions_completed}</dd>
            </div>
            <div>
              <dt>Average days from entry to adoption</dt>
              <dd>{s.average_days_to_adoption ?? "—"}</dd>
            </div>
            <div>
              <dt>Offers used for pets in care</dt>
              <dd>{s.offers_used}</dd>
            </div>
          </dl>
          <Button
            variant="secondary"
            onClick={download}
            disabled={!report.rows.length}
          >
            Download CSV
          </Button>
          {report.rows.length ? (
            <details>
              <summary>
                Show {report.rows.length}{" "}
                {report.rows.length === 1 ? "entry" : "entries"}
              </summary>
              <ul>
                {report.rows.map((row, i) => (
                  <li key={i}>
                    <Link to={petHref(row.shelter_pet_id, organizationId)}>
                      {row.pet_name}
                    </Link>
                    <span>
                      {metricLabels[row.metric]} · {day(row.occurred_at)}
                      {row.offer_title ? ` · ${row.offer_title}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : (
            <p>Nothing was recorded in these dates.</p>
          )}
        </>
      )}
    </section>
  );
}

export function ShelterDashboardPage({ userId }: { userId: string }) {
  const [orgs, setOrgs] = useState<ShelterOrg[] | null>();
  const [orgId, setOrgId] = useState("");
  const [counts, setCounts] = useState<Counts>();
  const [selected, setSelected] = useState<Bucket | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    loadShelterOrgs(userId).then(
      (list) => {
        if (!current) return;
        setOrgs(list);
        setOrgId(list[0]?.id ?? "");
      },
      () => {
        if (current) setOrgs(null);
      },
    );
    return () => {
      current = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!orgId) return;
    let current = true;
    setCounts(undefined);
    setSelected(null);
    setError("");
    loadCounts(orgId).then(
      (loaded) => {
        if (current) setCounts(loaded);
      },
      (e) => {
        if (current) setError(dashboardErrorMessage(e));
      },
    );
    return () => {
      current = false;
    };
  }, [orgId]);

  if (orgs === undefined) return <LoadingState>Loading</LoadingState>;

  return (
    <ShelterWorkspace current="dashboard">
      <div className="shelterDash">
        <PageHeader
          title="Shelter dashboard"
          lead="What to do today, and what your shelter has achieved."
        />
        {orgs === null && (
          <Notice tone="danger">
            That didn’t load. Check your connection and try again.
          </Notice>
        )}
        {orgs && !orgs.length && (
          <EmptyState title="No shelter yet">
            Only active staff of a shelter or rescue can see this.
          </EmptyState>
        )}
        {orgs && orgs.length > 1 && (
          <Field label="Shelter">
            <select value={orgId} onChange={(e) => setOrgId(e.target.value)}>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {error && <Notice tone="danger">{error}</Notice>}
        {orgId && !counts && !error && <LoadingState>Loading</LoadingState>}
        {counts && (
          <>
            <section aria-labelledby="shelter-todo">
              <h2 id="shelter-todo">To do</h2>
              <ul className="shelterDash__todo">
                {todoBuckets.map((bucket) => (
                  <CountButton
                    key={bucket}
                    bucket={bucket}
                    counts={counts}
                    selected={selected}
                    onSelect={setSelected}
                  />
                ))}
              </ul>
            </section>
            <section aria-labelledby="shelter-stages">
              <h2 id="shelter-stages">Pets by stage</h2>
              <ul className="shelterDash__stages">
                {stageBuckets.map((bucket) => (
                  <CountButton
                    key={bucket}
                    bucket={bucket}
                    counts={counts}
                    selected={selected}
                    onSelect={setSelected}
                  />
                ))}
                <li>
                  <Link className="shelterDash__count" to="/shelter/returns">
                    <span>Returns and rehoming</span>
                  </Link>
                </li>
              </ul>
            </section>
            {selected && (
              <PetList
                key={`${orgId}-${selected}`}
                organizationId={orgId}
                bucket={selected}
              />
            )}
          </>
        )}
        {orgId && <Reports key={orgId} organizationId={orgId} />}
      </div>
    </ShelterWorkspace>
  );
}
