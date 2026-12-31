import { pledgeTagline } from "../lib/giveback";
import "./brand-tagline.css";

/**
 * The approved ShelterPawtners line (D-047, amended 2026-12-15). "Donations
 * coming soon" stays visible until give-back is live (OD-007).
 */
export function BrandTagline() {
  return (
    <p className="brandTagline">
      <strong>Exclusive Shelter Pet Discounts &amp; Donations!</strong>
      <span>{pledgeTagline} · powered by ShelterCARD</span>
    </p>
  );
}
