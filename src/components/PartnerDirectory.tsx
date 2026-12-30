import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowDown,
  ArrowUp,
  LayoutGrid,
  List,
  Search,
  Table2,
} from "lucide-react";
import {
  businessModelLabel,
  businessModelLabels,
  directoryViewFromParam,
  loadDirectory,
  partnerPlace,
  type DirectoryFilters,
  type DirectoryPartner,
  type DirectoryView,
} from "../lib/partner-directory";
import { Badge, Button, Card, Field, PageHeader } from "../design/ui";
import "./partner-directory.css";
import { BusinessLogo, BusinessLogoMark } from "./marketplace/BusinessIdentity";
import { DirectoryListings } from "./DirectoryListings";
import { DirectoryListingDetail } from "./DirectoryListingDetail";
import { AnimalWelfareDirectory } from "./AnimalWelfareDirectory";
import "./animal-welfare-directory.css";

const viewChoices: {
  value: DirectoryView;
  label: string;
  icon: typeof LayoutGrid;
}[] = [
  { value: "tiles", label: "Tiles", icon: LayoutGrid },
  { value: "list", label: "List", icon: List },
  { value: "table", label: "Table", icon: Table2 },
];

// Every row of public_partner_directory is a business with a published
// profile. Phase B adds vets, shelters and rescues as separate types.
const partnerType = "Business";

type SortKey = "name" | "type" | "place" | "mode" | "status";
const sortValue: Record<SortKey, (row: DirectoryPartner) => string> = {
  name: (row) => row.business_name,
  type: () => partnerType,
  place: (row) => partnerPlace(row),
  mode: (row) => businessModelLabel(row.business_model),
  status: (row) => row.participation_state,
};
const columns: { key: SortKey; label: string }[] = [
  { key: "name", label: "Name" },
  { key: "type", label: "Type" },
  { key: "place", label: "City, state" },
  { key: "mode", label: "How they serve" },
  { key: "status", label: "Status" },
];

const emptyFilters: DirectoryFilters = {
  category: "",
  city: "",
  state: "",
  mode: "",
  species: "",
};

function profilePath(partner: DirectoryPartner) {
  return `/partners/${partner.organization_id}`;
}

function PartnerMeta({ partner }: { partner: DirectoryPartner }) {
  const place = partnerPlace(partner);
  return (
    <p className="dirMeta">
      {place && <span>{place}</span>}
      <span>{businessModelLabel(partner.business_model)}</span>
    </p>
  );
}

function Tiles({ items }: { items: DirectoryPartner[] }) {
  return (
    <ul className="dirTiles">
      {items.map((partner) => (
        <Card
          as="li"
          interactive
          key={partner.organization_id}
          className="dirTile"
        >
          <span className="dirMonogram" aria-hidden="true">
            <BusinessLogoMark
              name={partner.business_name}
              logoPath={partner.logo_path}
            />
          </span>
          <div className="dirTileBody">
            <Badge className="dirChip">{partner.participation_state}</Badge>
            <h2>
              <Link className="dirStretch" to={profilePath(partner)}>
                {partner.business_name}
              </Link>
            </h2>
            {partner.description && <p>{partner.description}</p>}
            <PartnerMeta partner={partner} />
          </div>
        </Card>
      ))}
    </ul>
  );
}

function Rows({ items }: { items: DirectoryPartner[] }) {
  return (
    <ul className="dirList">
      {items.map((partner) => (
        <li key={partner.organization_id} className="dirRow">
          <BusinessLogo
            name={partner.business_name}
            logoPath={partner.logo_path}
          />
          <h2>
            <Link className="dirStretch" to={profilePath(partner)}>
              {partner.business_name}
            </Link>
          </h2>
          <PartnerMeta partner={partner} />
          <Badge className="dirChip">{partner.participation_state}</Badge>
        </li>
      ))}
    </ul>
  );
}

function Table({ items }: { items: DirectoryPartner[] }) {
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean }>({
    key: "name",
    ascending: true,
  });
  const rows = useMemo(() => {
    const value = sortValue[sort.key];
    return [...items].sort(
      (a, b) =>
        (sort.ascending ? 1 : -1) *
        value(a).localeCompare(value(b), undefined, { sensitivity: "base" }),
    );
  }, [items, sort]);
  return (
    <div
      className="dirTableWrap"
      role="region"
      aria-label="Directory table"
      tabIndex={0}
    >
      <table className="dirTable">
        <caption className="srOnly">
          Businesses with a published profile. Select a column heading to sort.
        </caption>
        <thead>
          <tr>
            {columns.map(({ key, label }) => {
              const active = sort.key === key;
              const Arrow = sort.ascending ? ArrowUp : ArrowDown;
              return (
                <th
                  key={key}
                  scope="col"
                  aria-sort={
                    active
                      ? sort.ascending
                        ? "ascending"
                        : "descending"
                      : undefined
                  }
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSort({
                        key,
                        ascending: active ? !sort.ascending : true,
                      })
                    }
                  >
                    {label}
                    {active && <Arrow aria-hidden="true" />}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((partner) => (
            <tr key={partner.organization_id}>
              <th scope="row">
                <Link to={profilePath(partner)}>{partner.business_name}</Link>
              </th>
              <td>{partnerType}</td>
              <td>{partnerPlace(partner)}</td>
              <td>{businessModelLabel(partner.business_model)}</td>
              <td>
                <Badge>{partner.participation_state}</Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const sheltersRescuesCategory = "shelters-rescues";

/** One directory, two categories: businesses with a published profile, and
 * shelters and rescues listed from public sources. */
function DirectoryCategoryNav({
  current,
}: {
  current: "businesses" | "welfare";
}) {
  return (
    <div
      className="dirCategoryNav"
      role="navigation"
      aria-label="Directory category"
    >
      <Link
        to="/directory"
        aria-current={current === "businesses" ? "page" : undefined}
      >
        Businesses
      </Link>
      <Link
        to={`/directory?category=${sheltersRescuesCategory}`}
        aria-current={current === "welfare" ? "page" : undefined}
      >
        Shelters and rescues
      </Link>
    </div>
  );
}

function ShelterRescueDirectory() {
  return (
    <section className="section shell dirPage">
      <PageHeader
        title="Michigan shelters and rescues"
        lead="Shelters and rescues listed from public sources. Each page is prepared from public sources, such as the state shelter list or the organization's own site, and the organization can claim it at any time."
      />
      <DirectoryCategoryNav current="welfare" />
      <AnimalWelfareDirectory />
    </section>
  );
}

export function PartnerDirectory() {
  const [params] = useSearchParams();
  const listingId = params.get("listing");
  if (params.get("browse") === "listings" && listingId !== null) {
    return <DirectoryListingDetail key={listingId} listingId={listingId} />;
  }
  if (params.get("browse") === "listings") return <DirectoryListings />;
  return params.get("category") === sheltersRescuesCategory ? (
    <ShelterRescueDirectory />
  ) : (
    <PublishedPartnerDirectory />
  );
}

function PublishedPartnerDirectory() {
  const [params, setParams] = useSearchParams();
  const view = directoryViewFromParam(params.get("view"));
  const query = params.get("q") ?? "";
  const [filters, setFilters] = useState(emptyFilters);
  const [result, setResult] = useState<{
    items: DirectoryPartner[];
    failed: boolean;
  }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void loadDirectory(filters).then(({ data, failed }) => {
        if (active) setResult({ items: data, failed });
      });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [filters, attempt]);

  const setParam = (name: string, value: string, fallback = "") => {
    const next = new URLSearchParams(params);
    if (value && value !== fallback) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true });
  };
  const setFilter = (name: keyof DirectoryFilters, value: string) =>
    setFilters((current) => ({ ...current, [name]: value }));

  const activeFilters = Object.values(filters).filter((value) =>
    value.trim(),
  ).length;
  const needle = query.trim().toLowerCase();
  const visible = (result?.items ?? []).filter(
    (partner) =>
      !needle || partner.business_name.toLowerCase().includes(needle),
  );

  return (
    <section className="section shell dirPage">
      <PageHeader
        title="Find businesses that support adopted pets."
        lead="Every business here published its own profile. A listing is not an endorsement or a verification."
      />

      <DirectoryCategoryNav current="businesses" />
      <p>
        <Link className="dirListingNavigation" to="/directory?browse=listings">
          Browse directory listings
        </Link>
      </p>
      <div className="dirToolbar">
        <label className="dirSearch">
          <Search aria-hidden="true" />
          <span className="srOnly">Search by business name</span>
          <input
            type="search"
            value={query}
            placeholder="Search by name"
            onChange={(event) => setParam("q", event.target.value)}
          />
        </label>
        <div className="dirViews" role="group" aria-label="Directory view">
          {viewChoices.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              aria-pressed={view === value}
              onClick={() => setParam("view", value, "tiles")}
            >
              <Icon aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      </div>

      <details className="dirFilters" open={activeFilters > 0 || undefined}>
        <summary>
          Filters{activeFilters > 0 ? ` (${activeFilters} active)` : ""}
        </summary>
        <div className="dirFilterFields">
          <Field label="Category">
            <input
              value={filters.category}
              onChange={(event) => setFilter("category", event.target.value)}
              placeholder="Grooming"
            />
          </Field>
          <Field label="City">
            <input
              value={filters.city}
              onChange={(event) => setFilter("city", event.target.value)}
              placeholder="Royal Oak"
              autoComplete="address-level2"
            />
          </Field>
          <Field label="State">
            <input
              value={filters.state}
              onChange={(event) => setFilter("state", event.target.value)}
              placeholder="MI"
              autoComplete="address-level1"
            />
          </Field>
          <Field label="Species served">
            <input
              value={filters.species}
              onChange={(event) => setFilter("species", event.target.value)}
              placeholder="dog"
            />
          </Field>
          <Field label="How they serve">
            <select
              value={filters.mode}
              onChange={(event) => setFilter("mode", event.target.value)}
            >
              <option value="">All</option>
              {Object.entries(businessModelLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          {activeFilters > 0 && (
            <Button
              variant="secondary"
              onClick={() => setFilters(emptyFilters)}
            >
              Clear filters
            </Button>
          )}
        </div>
      </details>

      {!result ? (
        <p className="dirCount" role="status">
          Loading the directory…
        </p>
      ) : result.failed ? (
        <div className="panel" role="alert">
          <p>The directory could not load. Check your connection and retry.</p>
          <Button
            variant="secondary"
            onClick={() => setAttempt((value) => value + 1)}
          >
            Retry
          </Button>
        </div>
      ) : (
        <>
          <p className="dirCount" role="status">
            {visible.length} {visible.length === 1 ? "business" : "businesses"}
          </p>
          {visible.length === 0 ? (
            <div className="panel">
              <p>
                No published businesses match{" "}
                {needle ? "that name" : "these filters"} yet.
              </p>
              {(filters.city || filters.state) && (
                <p>
                  Michigan in 2027, expanding in 2028. Sign up now. Clear City
                  and State to search every location.
                </p>
              )}
            </div>
          ) : view === "table" ? (
            <Table items={visible} />
          ) : view === "list" ? (
            <Rows items={visible} />
          ) : (
            <Tiles items={visible} />
          )}
        </>
      )}
    </section>
  );
}
