import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  MapPin,
  SearchX,
  SlidersHorizontal,
  Store,
} from "lucide-react";
import { supabase as db } from "../lib/supabase";
import "./partner-directory.css";

type Partner = {
  organization_id: string;
  business_name: string;
  description: string;
  city: string | null;
  state: string | null;
  business_model: string;
  participation_state: string;
};

function partnerInitials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words
    .slice(0, 2)
    .map((word) => word[0])
    .join("");
  return (letters || "?").toUpperCase();
}

export function PartnerDirectory() {
  const [items, setItems] = useState<Partner[]>([]);
  const [category, setCategory] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [mode, setMode] = useState("");
  const [species, setSpecies] = useState("");
  useEffect(() => {
    if (!db) return;
    db.rpc("public_partner_directory", {
      p_category: category || null,
      p_city: city || null,
      p_state: state || null,
      p_mode: mode || null,
      p_species: species || null,
    }).then(({ data }) => setItems((data || []) as Partner[]));
  }, [category, city, state, mode, species]);
  const hasFilters = Boolean(category || city || state || mode || species);
  const clearFilters = () => {
    setCategory("");
    setCity("");
    setState("");
    setMode("");
    setSpecies("");
  };
  return (
    <section className="section shell">
      <div className="pdHeader">
        <span className="eyebrow">Partner directory</span>
        <h1>Find businesses supporting pets and people.</h1>
        <p className="lead">
          Browse local, online, national, and RAVE community Partners. A listing
          is not an endorsement or verification.
        </p>
      </div>
      <div className="pdFilters" role="search">
        <div className="pdFiltersHead">
          <h2>
            <SlidersHorizontal aria-hidden="true" /> Filter partners
          </h2>
          <p className="pdCount" aria-live="polite">
            {items.length === 1 ? "1 partner" : `${items.length} partners`}
          </p>
          {hasFilters && (
            <button type="button" className="pdClear" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
        <div className="filters">
          <label>
            Category{" "}
            <input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Grooming"
            />
          </label>
          <label>
            City{" "}
            <input
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Detroit"
            />
          </label>
          <label>
            State{" "}
            <input
              value={state}
              onChange={(e) => setState(e.target.value)}
              placeholder="MI"
            />
          </label>
          <label>
            Species{" "}
            <input
              value={species}
              onChange={(e) => setSpecies(e.target.value)}
              placeholder="dog"
            />
          </label>
          <label>
            Business model{" "}
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="">All</option>
              <option value="physical">Physical location</option>
              <option value="online">Online</option>
              <option value="mobile">Mobile</option>
              <option value="service_area">Service area</option>
              <option value="national">National</option>
            </select>
          </label>
        </div>
      </div>
      {items.length > 0 && (
        <div className="pdGrid">
          {items.map((item) => (
            <Link
              className="card pdCard"
              key={item.organization_id}
              to={`/partners/${item.organization_id}`}
            >
              <div className="pdCardTop">
                <span className="pdLogo" aria-hidden="true">
                  {partnerInitials(item.business_name)}
                </span>
                <h2>{item.business_name}</h2>
              </div>
              <p>{item.description}</p>
              <ul className="pdChips">
                {item.city && item.state && (
                  <li className="pdChip">
                    <MapPin aria-hidden="true" />
                    {`${item.city}, ${item.state}`}
                  </li>
                )}
                <li className="pdChip">
                  <Store aria-hidden="true" />
                  {item.business_model.replaceAll("_", " ")}
                </li>
                <li className="pdChip state">{item.participation_state}</li>
              </ul>
              <span className="pdCardCta">
                View profile <ArrowRight aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      )}
      {!items.length && (
        <div className="panel pdEmpty">
          <SearchX aria-hidden="true" />
          <div>
            <p>No published Partners match these filters yet.</p>
            {(city || state) && (
              <p>
                Our current focus is Metro Detroit and the state of Michigan.
                Clear City and State to search every location.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
