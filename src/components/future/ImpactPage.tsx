import {
  BadgeCheck,
  Building2,
  CalendarClock,
  HeartHandshake,
  ScrollText,
  ShieldCheck,
} from "lucide-react";
import { FutureOutline } from "./FutureOutline";

/**
 * Outline for planned impact reporting. It explains how adoptions
 * supported, offers redeemed and business giving will be measured, and
 * that no figure is published until it has been verified.
 */
export function ImpactPage() {
  return (
    <FutureOutline
      eyebrow="Impact reporting"
      title="How we will measure and publish our impact"
      lead="We plan to report how ShelterPawtners supports shelter adoption, how Guardians use adoption-exclusive offers and how businesses give back. No figures are shown yet. Each number will be published only after it has been checked against its source records."
      status="Planned"
      sections={[
        {
          heading: "Adoptions supported",
          icon: HeartHandshake,
          summary:
            "Counted from verified shelter adoptions, not from sign-ups or page visits.",
          items: [
            "An adoption counts only when the shelter has confirmed it",
            "Each pet is counted once, using its single pet identity",
            "Reports show which shelters took part, with their permission",
          ],
        },
        {
          heading: "Offers redeemed",
          icon: BadgeCheck,
          summary:
            "Counted when a business confirms a Guardian used an offer, not when an offer is viewed or saved.",
          items: [
            "Redemptions are recorded by the business that honoured the offer",
            "Estimated savings stay separate from confirmed savings",
            "Offer value and terms are shown as the business set them",
          ],
        },
        {
          heading: "Business giving",
          icon: Building2,
          summary:
            "Gifts to shelters will be reported only when the business and the receiving shelter both confirm them.",
          items: [
            "Pledges and confirmed gifts are reported separately",
            "Amounts are recorded in whole cents to avoid rounding drift",
            "Business names appear only with the business's agreement",
          ],
        },
        {
          heading: "Verification before publishing",
          icon: ShieldCheck,
          items: [
            "Every published figure links back to its source records",
            "Demo and test data are excluded from all reports",
            "Corrections are added as new entries, so history is kept",
            "Figures that cannot be verified are left out, not estimated",
          ],
        },
        {
          heading: "Privacy in reporting",
          icon: ScrollText,
          items: [
            "Reports use totals, never individual Guardians or pets",
            "Small groups are combined so no one can be identified",
            "Pet health records are never used in impact reports",
          ],
        },
        {
          heading: "When reports will appear",
          icon: CalendarClock,
          items: [
            "Reporting starts once enough verified activity exists to be meaningful",
            "Each report states the period it covers and when it was checked",
            "Method changes are explained in the report where they apply",
          ],
        },
      ]}
      primary={{ label: "Register a shelter pet", to: "/register" }}
      secondary={{ label: "Learn how it works", to: "/learn" }}
      related={[
        { label: "Shelters", to: "/shelters" },
        { label: "Businesses", to: "/partners" },
        { label: "Marketplace", to: "/marketplace" },
        { label: "Support", to: "/support" },
      ]}
    />
  );
}
