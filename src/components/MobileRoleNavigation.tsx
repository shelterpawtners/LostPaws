import {
  BadgePercent,
  CreditCard,
  LogIn,
  PawPrint,
  ScanLine,
  Store,
  Tag,
  UserRound,
  Users,
} from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { saverTab } from "../lib/saver-home";

const guardianLinks = [
  { label: "My card", to: "/my-card", icon: CreditCard },
  { label: "My pets", to: "/dashboard#guardian-pets", icon: PawPrint },
  { label: "Marketplace", to: "/marketplace", icon: Store },
  { label: "Community", to: "/events", icon: Users },
  { label: "Account", to: "/dashboard", icon: UserRound },
];

const businessLinks = [
  { label: "Offers", to: "/partner/offers", icon: Tag },
  { label: "Redeem", to: "/redeem", icon: ScanLine },
  { label: "Business", to: "/business", icon: Store },
];

export function mobileNavigationRole(activeRole: string) {
  if (activeRole === "guardian") return "guardian";
  if (activeRole === "partner_member" || activeRole === "partner_admin")
    return "business";
  return null;
}

export function MobileRoleNavigation({
  role,
}: {
  role: NonNullable<ReturnType<typeof mobileNavigationRole>>;
}) {
  const { pathname, search, hash } = useLocation();
  const guardian = role === "guardian";
  const current =
    pathname === "/dashboard" && saverTab(search, hash) === "pets"
      ? "/dashboard#guardian-pets"
      : /^\/pets\/[^/]+\/card$/.test(pathname)
        ? "/my-card"
        : pathname;

  return (
    <nav
      className="u1RoleNav"
      data-side={guardian ? "pets" : "business"}
      aria-label={guardian ? "Guardian navigation" : "Business navigation"}
    >
      {(guardian ? guardianLinks : businessLinks).map(
        ({ label, to, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            aria-current={to === current ? "page" : undefined}
          >
            <Icon aria-hidden="true" />
            {label}
          </Link>
        ),
      )}
    </nav>
  );
}

/**
 * The phone dock for visitors who are not signed in (R5.16 home polish): the
 * core pages one tap away, the offers and Guardians first; the logo goes home. Signed-in Guardians
 * and businesses get their own role dock above instead.
 */
const publicLinks = [
  { label: "Offers", to: "/marketplace", icon: BadgePercent },
  { label: "ShelterCARD", to: "/sheltercard", icon: CreditCard },
  { label: "Guardians", to: "/participate/guardians", icon: PawPrint },
  { label: "Sign in", to: "/login", icon: LogIn },
];

export function PublicMobileNavigation() {
  const { pathname } = useLocation();
  return (
    <nav className="u1PublicNav" data-side="pets" aria-label="Quick links">
      {publicLinks.map(({ label, to, icon: Icon }) => (
        <Link
          key={to}
          to={to}
          aria-current={to === pathname ? "page" : undefined}
        >
          <Icon aria-hidden="true" />
          {label}
        </Link>
      ))}
    </nav>
  );
}
