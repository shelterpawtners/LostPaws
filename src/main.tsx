import { isPhone, usePhone } from "./lib/use-phone";
import {
  Suspense,
  lazy,
  Fragment,
  StrictMode,
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useNavigationType,
  useParams,
} from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Camera,
  HeartHandshake,
  MapPin,
  Menu,
  Music2,
  PawPrint,
  Search,
  ShieldCheck,
  Store,
  UserRound,
  X,
  ClipboardList,
} from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { accountRegistrationPath, legacyRegistrationTarget } from "./domain";
import {
  passwordRecoveryRedirectUrl,
  passwordUpdateStatus,
  recoveryRequestStatus,
} from "./lib/auth-recovery";
import { keepSignupCode } from "./lib/adoption-invite";
import { oauthReturnUrl } from "./lib/auth-oauth";
import {
  oauthCallbackAccessToken,
  rememberOAuthReturn,
  signInReturnPath,
  signInNavigationState,
  guardianSignupReturn,
  guardianJoinPath,
  takeOAuthReturn,
} from "./lib/sign-in-return";
import { clearEmailLinkFailed, emailLinkFailed } from "./lib/email-link";
import {
  adminSupabase,
  facebookAuthEnabled,
  getActingSupabase,
  googleAuthEnabled,
  restoreActingSupabase,
  supabase as db,
} from "./lib/supabase";
import {
  hasOrganizationMatchSignal,
  organizationMatchSummary,
} from "./lib/organization-matching";
import {
  roleLabels as phaseOneRoleLabels,
  type UserRole,
} from "./types/personas";
import "./styles.css";
import "./components/guardian-forms.css";
import "./site-header.css";
import { selectedOrgStorageKey } from "./lib/organization-selection";
import { businessCatalogPath } from "./lib/business-catalog";
import { structuredOfferPath } from "./lib/structured-offer";
import {
  footerColumns,
  headerGroupPaths,
  headerItems,
  isHeaderGroup,
  pathIsWithin,
  siteMapPath,
  visibleSiteMapGroups,
  withPetDirectory,
  type HeaderGroup,
  type NavLinkItem,
} from "./lib/site-navigation";
import { useDirectOffersOpen } from "./lib/direct-offers";
import { useDirectoryOpen } from "./lib/pet-directory";
import { DirectOfferNotice } from "./components/direct-offers/DirectOfferNotice";
import { PetDirectoryNotice } from "./components/pet-directory/PetDirectoryNotice";
import { PasswordField } from "./components/PasswordField";
import { FormStatus } from "./components/FormStatus";
import { CheckEmail } from "./components/CheckEmail";
import { botCheckMessage, useBotCheck } from "./lib/bot-check";
import {
  accountAlreadyExists,
  emailWaitSeconds,
  passwordMismatch,
  passwordRule,
  secondsUntilNextEmail,
  signupProblem,
} from "./lib/signup-messages";
import { ShelterOnboarding } from "./components/ShelterOnboarding";
import { AdoptedOutCard } from "./components/shelter-adoptions/AdoptedOutCard";
import {
  PartnerTypeField,
  PartnerTypeLinks,
} from "./components/PartnerTypeTiles";
import {
  findPartnerType,
  partnerTypeStorageKey,
  type PartnerTypeId,
} from "./lib/partner-types";
import { ShelterOfferPreview } from "./components/ShelterOfferPreview";
import { BrandTagline } from "./components/BrandTagline";
import { GuardianOnboarding } from "./components/GuardianOnboarding";
import { titleForPath } from "./lib/document-title";
import { findLearnArticle } from "./lib/learn-content";
import { HomePage } from "./components/HomePage";
import { SignupValue } from "./components/SignupValue";
import { ActiveRoleProvider, useActiveRole } from "./components/ActiveRole";
import {
  MobileRoleNavigation,
  PublicMobileNavigation,
  mobileNavigationRole,
} from "./components/MobileRoleNavigation";
import "./components/u1-shell.css";
import "./desktop-layout.css";
import { AccountSectionNav } from "./components/AccountSectionNav";
import { PawtnerChecklist } from "./components/PawtnerChecklist";
import { BusinessTermsStep } from "./components/BusinessTermsStep";
import { addBusinessCategory } from "./lib/business-approval";
import { OrganizationAccessRequests } from "./components/requests/OrganizationAccessRequests";
import {
  invitationPath,
  invitationToken,
} from "./lib/guardianship-invitation-link";
import { RouteFocus } from "./components/RouteFocus";
import { BackToTop } from "./components/BackToTop";
import { LoadingState } from "./components/LoadingState";
import { NotFoundPage } from "./components/NotFoundPage";
import { SiteMapPage } from "./components/SiteMapPage";
import {
  AdminQaMode,
  AdminQaNavLink,
  qaEnabled,
  QaBanner,
} from "./components/AdminQaMode";
import { BrandLockup, Button, Field, Notice } from "./design/ui";
import { needsCode, verifiedApps } from "./lib/two-step";
// Pilot page styles load after every other stylesheet so tokens win.
import "./design/pilot.css";
import { TermsPage } from "./components/TermsPage";
import { ProviderAgreement } from "./components/ProviderAgreement";
import { lazyPage } from "./lib/lazy-page";
import { isSupportAgent, supportDeskPath } from "./lib/support-desk";
// The support desk (issue 895): off unless the build asks for it, and then nothing
// of it is shipped.
const supportDesk =
  import.meta.env.VITE_SUPPORT_DESK === "true"
    ? {
        MemberHelp: lazy(() => import("./components/support-desk/MemberHelp")),
        Conversations: lazy(
          () => import("./components/support-desk/DeskConversations"),
        ),
        AgentInbox: lazyPage(() =>
          import("./components/support-desk/AgentInbox").then((m) => m.default),
        ),
      }
    : null;
const ShelterReportCardPage = lazyPage(() =>
  import("./components/future/ShelterReportCardPage").then(
    (m) => m.ShelterReportCardPage,
  ),
);
const ShelterCardPage = lazyPage(() =>
  import("./components/future/ShelterCardPage").then((m) => m.ShelterCardPage),
);
const PawsPortPage = lazyPage(() =>
  import("./components/pawsport/PawsPortPage").then((m) => m.PawsPortPage),
);
const MyCardRoute = lazyPage(() =>
  import("./components/saver-home/MyCardRoute").then((m) => m.MyCardRoute),
);
function MyCard() {
  const { session } = useAuth();
  return <MyCardRoute session={session} />;
}
const PetShelterCardPage = lazyPage(() =>
  import("./components/sheltercard/ShelterCardPage").then(
    (m) => m.PetShelterCardPage,
  ),
);
const PetBookPage = lazyPage(() =>
  import("./components/sheltercard-book/ShelterCardBook").then(
    (m) => m.PetBookPage,
  ),
);
const RoyalOakBookPage = lazyPage(() =>
  import("./components/sheltercard-book/ShelterCardBook").then(
    (m) => m.RoyalOakBookPage,
  ),
);
const ShelterAdoptionsPage = lazyPage(() =>
  import("./components/shelter-adoptions/ShelterAdoptionsPage").then(
    (m) => m.ShelterAdoptionsPage,
  ),
);
const AdoptionCodeClaim = lazyPage(() =>
  import("./components/shelter-adoptions/AdoptionCodeClaim").then(
    (m) => m.AdoptionCodeClaim,
  ),
);
const AdoptionInviteAccept = lazyPage(() =>
  import("./components/shelter-adoptions/AdoptionInviteAccept").then(
    (m) => m.AdoptionInviteAccept,
  ),
);
const StopAdoptionEmail = lazyPage(() =>
  import("./components/shelter-adoptions/StopAdoptionEmail").then(
    (m) => m.StopAdoptionEmail,
  ),
);
const ClaimPage = lazyPage(() =>
  import("./components/pawsport/ClaimPage").then((m) => m.ClaimPage),
);
const PublicShelterCardPage = lazyPage(() =>
  import("./components/sheltercard/PublicShelterCard").then(
    (m) => m.PublicShelterCardPage,
  ),
);
const HowItWorksPage = lazyPage(() =>
  import("./components/future/HowItWorksPage").then((m) => m.HowItWorksPage),
);
const ImpactPage = lazyPage(() =>
  import("./components/future/ImpactPage").then((m) => m.ImpactPage),
);
const LostFoundPage = lazyPage(() =>
  import("./components/future/LostFoundPage").then((m) => m.LostFoundPage),
);
const CareNetworkPage = lazyPage(() =>
  import("./components/future/CareNetworkPage").then((m) => m.CareNetworkPage),
);
const PressPage = lazyPage(() =>
  import("./components/future/PressPage").then((m) => m.PressPage),
);
const AccessibilityPage = lazyPage(() =>
  import("./components/future/AccessibilityPage").then(
    (m) => m.AccessibilityPage,
  ),
);
const GivePage = lazyPage(() =>
  import("./components/future/GivePage").then((m) => m.GivePage),
);
const ContactPage = lazyPage(() =>
  import("./components/future/ContactPage").then((m) => m.ContactPage),
);

// Route pages load on demand (CB19). Home and the shell stay in the entry chunk.
const NewsRoute = lazyPage(() =>
  import("./components/news/NewsRoute").then((m) => m.default),
);
const PartnerDirectory = lazyPage(() =>
  import("./components/PartnerDirectory").then((m) => m.PartnerDirectory),
);
const PartnerProfileEditor = lazyPage(() =>
  import("./components/PartnerProfileEditor").then(
    (m) => m.PartnerProfileEditor,
  ),
);
const BusinessCatalog = lazyPage(() =>
  import("./components/BusinessCatalog").then((m) => m.BusinessCatalog),
);
const StructuredOffers = lazyPage(() =>
  import("./components/StructuredOffers").then((m) => m.StructuredOffers),
);
const PublicPartnerProfile = lazyPage(() =>
  import("./components/PublicPartnerProfile").then(
    (m) => m.PublicPartnerProfile,
  ),
);
const OfferMarketplace = lazyPage(() =>
  import("./components/OfferMarketplace").then((m) => m.OfferMarketplace),
);
const ConnectedEcosystem = lazyPage(() =>
  import("./components/ConnectedEcosystem").then((m) => m.ConnectedEcosystem),
);
const LearnHub = lazyPage(() =>
  import("./components/learn/LearnHub").then((m) => m.LearnHub),
);
const LearnArticlePage = lazyPage(() =>
  import("./components/learn/LearnArticlePage").then((m) => m.LearnArticlePage),
);
const FaqPage = lazyPage(() =>
  import("./components/learn/FaqPage").then((m) => m.FaqPage),
);
const SavingsExplorer = lazyPage(() =>
  import("./components/learn/SavingsExplorer").then((m) => m.SavingsExplorer),
);
const AdoptionSavingsCalculator = lazyPage(() =>
  import("./components/AdoptionSavingsCalculator").then(
    (m) => m.AdoptionSavingsCalculator,
  ),
);
const HeroVendorProgram = lazyPage(() =>
  import("./components/learn/HeroVendorProgram").then(
    (m) => m.HeroVendorProgram,
  ),
);
const RedemptionFlow = lazyPage(() =>
  import("./components/RedemptionFlow").then((m) => m.RedemptionFlow),
);
const ShelterSaverHome = lazyPage(() =>
  import("./components/saver-home/ShelterSaverHome").then(
    (m) => m.ShelterSaverHome,
  ),
);
const GuardianPetPassport = lazyPage(() =>
  import("./components/GuardianPetPassport").then((m) => m.GuardianPetPassport),
);
const GuardianshipInvitation = lazyPage(() =>
  import("./components/passport-lifecycle/GuardianshipInvitation").then(
    (m) => m.GuardianshipInvitation,
  ),
);
const AdminPetReviews = lazyPage(() =>
  import("./components/passport-lifecycle/AdminPetReviews").then(
    (m) => m.AdminPetReviews,
  ),
);
const OrganizationsAndOffersAdmin = lazyPage(() =>
  import("./components/requests/OrganizationsAndOffersAdmin").then(
    (m) => m.OrganizationsAndOffersAdmin,
  ),
);
const ShelterDashboardPage = lazyPage(() =>
  import("./components/shelter-dashboard/ShelterDashboardPage").then(
    (m) => m.ShelterDashboardPage,
  ),
);
const ShelterReturnsPage = lazyPage(() =>
  import("./components/pet-transfers/ShelterReturnsPage").then(
    (m) => m.ShelterReturnsPage,
  ),
);
const BusinessReportsPage = lazyPage(() =>
  import("./components/business-reports/BusinessReportsPage").then(
    (m) => m.BusinessReportsPage,
  ),
);
const AdminWorkspace = lazyPage(() =>
  import("./components/admin-crm/AdminWorkspace").then((m) => m.AdminWorkspace),
);
const AdminWaitingCounts = lazyPage(() =>
  import("./components/requests/AdminWaitingCounts").then(
    (m) => m.AdminWaitingCounts,
  ),
);
const AdoptionConfirmationsAdmin = lazyPage(() =>
  import("./components/requests/AdoptionConfirmationsAdmin").then(
    (m) => m.AdoptionConfirmationsAdmin,
  ),
);
const SupportPage = lazyPage(() =>
  import("./components/SupportPage").then((m) => m.SupportPage),
);
const ParticipationPages = lazyPage(() =>
  import("./components/ParticipationPages").then((m) => m.ParticipationPages),
);
const EventsPage = lazyPage(() =>
  import("./components/events/EventsPage").then((m) => m.EventsPage),
);
const EventDetailPage = lazyPage(() =>
  import("./components/events/EventDetailPage").then((m) => m.EventDetailPage),
);
const RoyalOakShelterPage = lazyPage(() =>
  import("./components/RoyalOakPages").then((m) => m.RoyalOakShelterPage),
);
const CommunityPage = lazyPage(() =>
  import("./components/community/CommunityPage").then((m) => m.CommunityPage),
);
const CommunityRoute = lazyPage(() =>
  import("./components/community/CommunityPage").then((m) => m.CommunityRoute),
);
const StorePage = lazyPage(() =>
  import("./components/store/StorePage").then((m) => m.StorePage),
);
const StoreProductDetail = lazyPage(() =>
  import("./components/store/StoreProductDetail").then(
    (m) => m.StoreProductDetail,
  ),
);
const CartPage = lazyPage(() =>
  import("./components/store/CartPage").then((m) => m.CartPage),
);
const OrderReceivedPage = lazyPage(() =>
  import("./components/store/OrderReceivedPage").then(
    (m) => m.OrderReceivedPage,
  ),
);
const AdoptionVerificationResponder = lazyPage(() =>
  import("./components/AdoptionVerificationResponder").then(
    (m) => m.AdoptionVerificationResponder,
  ),
);
const RaveShelterMission = lazyPage(() =>
  import("./components/RaveShelterMission").then((m) => m.RaveShelterMission),
);
const SheltersPage = lazyPage(() =>
  import("./components/SheltersPage").then((m) => m.SheltersPage),
);
const SevenStarSheltersPage = lazyPage(() =>
  import("./components/SevenStarSheltersPage").then(
    (m) => m.SevenStarSheltersPage,
  ),
);
const TwoStepPage = lazyPage(() =>
  import("./components/TwoStepSignIn").then((m) => m.TwoStepPage),
);
const TwoStepGate = lazyPage(() =>
  import("./components/TwoStepSignIn").then((m) => m.TwoStepGate),
);
const ChangePasswordPage = lazyPage(() =>
  import("./components/ChangePasswordPage").then((m) => m.ChangePasswordPage),
);
type Kind = "guardian" | "shelter" | "petbiz" | "rave_vendor";
const choices: { kind: Kind; title: string; copy: string }[] = [
  {
    kind: "guardian",
    title: "Pet Guardian",
    copy: "Free for shelter pet Guardians. Ask your shelter to confirm the adoption and use ShelterCARD offers.",
  },
  {
    kind: "shelter",
    title: "Shelter or Rescue",
    copy: "Create a free organization profile, confirm adoptions and help pets carry their history forward.",
  },
  {
    kind: "petbiz",
    title: "Pet Business",
    copy: "Pet business Pawtner: publish ShelterCARD offers for shelter pet Guardians.",
  },
  {
    kind: "rave_vendor",
    title: "RAVE Shelter Vendor",
    copy: "Local business Pawtner: publish ShelterCARD offers for shelter pet Guardians through RAVE Shelter.",
  },
];
const icons = {
  guardian: PawPrint,
  shelter: HeartHandshake,
  petbiz: Store,
  rave_vendor: Music2,
};
const recoverySessionStorageKey = "shelterpawtners-password-recovery-user";
// Capture the initial callback before the Auth client removes its URL parameters.
let initialOAuthToken = oauthCallbackAccessToken(new URL(location.href));
type AuthState = {
  session: Session | null;
  loading: boolean;
  recoverySession: boolean;
};
const AuthContext = createContext<
  AuthState & {
    signingOut: boolean;
    signOutError: boolean;
    signOut: () => void;
  }
>({
  session: null,
  loading: true,
  recoverySession: false,
  signingOut: false,
  signOutError: false,
  signOut: () => {},
});
function hasRecoverySession(session: Session | null) {
  return (
    !!session &&
    window.sessionStorage.getItem(recoverySessionStorageKey) === session.user.id
  );
}
function clearRecoverySession() {
  window.sessionStorage.removeItem(recoverySessionStorageKey);
}
const signOutPendingStorageKey = "shelterpawtners-sign-out-pending";
/**
 * Completes a sign-out that a reload or new address interrupted. The pending
 * mark is cleared only once the logout succeeds, so a failed attempt is tried
 * again on the next load instead of quietly restoring the session.
 */
async function finishPendingSignOut() {
  try {
    const result = await db?.auth.signOut();
    if (!result?.error)
      window.localStorage.removeItem(signOutPendingStorageKey);
  } catch {
    // Keep the pending mark: the next load tries the sign-out again.
  }
}
function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({
    session: null,
    loading: true,
    recoverySession: false,
  });
  const [signingOutUser, setSigningOutUser] = useState<string | null>(null);
  const [signOutError, setSignOutError] = useState(false);
  const userId = state.session?.user.id;
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const signingOut = Boolean(
    signingOutUser && (!userId || signingOutUser === userId),
  );
  useEffect(() => {
    if (
      signingOutUser &&
      (userId ? signingOutUser !== userId : pathname === "/")
    ) {
      setSigningOutUser(null);
    }
  }, [pathname, signingOutUser, userId]);

  async function signOut() {
    if (!db || !userId || signingOut) return;
    setSignOutError(false);
    setSigningOutUser(userId);
    // The stored session is removed only after the logout call returns. Mark
    // the sign-out as pending so a reload in that gap finishes it first.
    window.localStorage.setItem(signOutPendingStorageKey, "1");
    navigate("/", { replace: true });
    try {
      const { error } = await db.auth.signOut();
      if (!error) {
        window.localStorage.removeItem(signOutPendingStorageKey);
        return;
      }
    } catch {
      // Handled below.
    }
    // Keep the pending mark. Leaving or reloading the page cancels the logout
    // call and lands here; the next load must still finish the sign-out. The
    // account stays usable on this page so the visitor can try again.
    setSigningOutUser((pending) => (pending === userId ? null : pending));
    setSignOutError(true);
  }
  useEffect(() => {
    if (!adminSupabase) {
      setState({ session: null, loading: false, recoverySession: false });
      return;
    }
    const persistedClient = adminSupabase;
    let refreshVersion = 0;
    // A sign-out still marked pending at page load was cut off by a reload.
    let resumeSignOut = Boolean(
      window.localStorage.getItem(signOutPendingStorageKey),
    );
    let pendingSignOut: Promise<void> | null = null;
    const refresh = async () => {
      const version = ++refreshVersion;
      if (!getActingSupabase()) await restoreActingSupabase();
      if (resumeSignOut) {
        resumeSignOut = false;
        pendingSignOut = finishPendingSignOut();
      }
      if (pendingSignOut) await pendingSignOut;
      const { data } = await (
        getActingSupabase() || persistedClient
      ).auth.getSession();
      if (version !== refreshVersion) return;
      setState({
        session: data.session,
        loading: false,
        recoverySession: hasRecoverySession(data.session),
      });
    };
    void refresh();
    window.addEventListener("sp-qa-changed", refresh);
    const { data } = persistedClient.auth.onAuthStateChange(
      (event, session) => {
        if (event === "PASSWORD_RECOVERY" && session) {
          takeOAuthReturn();
          window.sessionStorage.setItem(
            recoverySessionStorageKey,
            session.user.id,
          );
        }
        if (event === "SIGNED_OUT") clearRecoverySession();
        if (!getActingSupabase()) refresh();
      },
    );
    return () => {
      refreshVersion++;
      window.removeEventListener("sp-qa-changed", refresh);
      data.subscription.unsubscribe();
    };
  }, []);
  const roleUserId =
    !state.loading &&
    !state.recoverySession &&
    !signingOut &&
    !needsCode(state.session)
      ? userId
      : undefined;
  return (
    <AuthContext.Provider
      value={{ ...state, signingOut, signOutError, signOut }}
    >
      <ActiveRoleProvider userId={roleUserId}>{children}</ActiveRoleProvider>
    </AuthContext.Provider>
  );
}
function useAuth() {
  return useContext(AuthContext);
}
/**
 * Header link that marks where the visitor is: aria-current="page" on the
 * exact page, and aria-current="true" on a section link while a page inside
 * that section is open (for example Learn on /learn/savings-explorer), so a
 * screen reader never calls a different page the current one.
 */
function HeaderLink({
  to,
  children,
}: {
  to: string;
  children: React.ReactNode;
}) {
  const { pathname } = useLocation();
  const current =
    pathname === to
      ? "page"
      : pathname.startsWith(`${to}/`)
        ? "true"
        : undefined;
  return (
    <Link to={to} aria-current={current}>
      {children}
    </Link>
  );
}
/** A header menu (Community, Partner with us). It shows as current while
 * any page inside it is open. */
function HeaderMenu({ group }: { group: HeaderGroup }) {
  const location = useLocation();
  const current = headerGroupPaths(group).some((path) =>
    pathIsWithin(location.pathname, path),
  );
  const links = withPetDirectory(group.links, useDirectoryOpen());
  return (
    <details
      className="navGroup"
      key={location.pathname}
      data-current={current || undefined}
      onToggle={(event) => {
        // One header menu open at a time.
        const menu = event.currentTarget;
        if (!menu.open) return;
        menu.parentElement
          ?.querySelectorAll<HTMLDetailsElement>("details.navGroup[open]")
          .forEach((other) => {
            if (other !== menu) other.open = false;
          });
      }}
    >
      <summary>{group.label}</summary>
      <div className="navGroupPanel">
        {links.map((link, index) => (
          <Fragment key={link.to}>
            {group.divider?.before === index && (
              <span className="navGroupDivider">{group.divider.label}</span>
            )}
            <HeaderLink to={link.to}>{link.label}</HeaderLink>
          </Fragment>
        ))}
      </div>
    </details>
  );
}
function Header() {
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const { session, loading, signingOut, signOutError, signOut } = useAuth();
  const location = useLocation();
  useEffect(() => setOpen(false), [location.key, session?.user.id]);
  return (
    <header
      className="siteHeader u1Header sp-inverse"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        const target = event.target;
        const detail =
          target instanceof HTMLElement
            ? target.closest("details[open]")
            : null;
        if (detail instanceof HTMLDetailsElement) {
          detail.open = false;
          detail.querySelector("summary")?.focus();
          event.stopPropagation();
          return;
        }
        if (open) {
          setOpen(false);
          menuButton.current?.focus();
          event.stopPropagation();
        }
      }}
    >
      <div className="shell head">
        <Link className="brand spBrandLink" to="/">
          <BrandLockup tone="dark" size={40} />
        </Link>
        <button
          className="menu"
          type="button"
          ref={menuButton}
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="primary-navigation"
          aria-label={open ? "Close menu" : "Open menu"}
        >
          {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
        </button>
        <nav
          id="primary-navigation"
          className={open ? "open" : ""}
          aria-label="Primary navigation"
        >
          {headerItems.map((item) =>
            isHeaderGroup(item) ? (
              <HeaderMenu key={item.label} group={item} />
            ) : (
              <HeaderLink key={item.to} to={item.to}>
                {item.label}
              </HeaderLink>
            ),
          )}
          {session && !signingOut && <AdminQaNavLink />}
          {session && !signingOut ? (
            <>
              <HeaderLink to="/dashboard">My dashboard</HeaderLink>
              <GuardianAccountMenu
                key={session.user.id}
                session={session}
                onSignOut={signOut}
              />
            </>
          ) : !loading && !signingOut ? (
            <>
              <Link to="/register">Get started</Link>
              <Button variant="secondary" to="/login">
                Sign in
              </Button>
            </>
          ) : null}
        </nav>
      </div>
      {signOutError && (
        <p className="siteSignOutError" role="alert">
          Couldn’t sign out. Please try again.
        </p>
      )}
    </header>
  );
}
function FooterLink({ link }: { link: NavLinkItem }) {
  if (!link.external) return <Link to={link.to}>{link.label}</Link>;
  // Static pages (the privacy policy) are served beside the app, so they keep
  // the deployment base path; mail links pass through unchanged.
  const href = link.to.startsWith("/")
    ? `${import.meta.env.BASE_URL}${link.to.slice(1)}`
    : link.to;
  return <a href={href}>{link.label}</a>;
}
function Footer({ hasDock }: { hasDock: boolean }) {
  const directoryOpen = useDirectoryOpen();
  return (
    <footer className="u1Footer" data-role-dock={hasDock || undefined}>
      {/* A div with the navigation role, not <nav>: the global nav rule in
          styles.css turns every nav into the collapsible header menu below
          900px, which pushed the footer off the side of a tablet screen. */}
      <div className="shell foot" role="navigation" aria-label="Footer">
        <div className="footBrand">
          <BrandLockup tone="dark" size={36} responsive={false} />
          <BrandTagline />
        </div>
        {footerColumns.map((column) => (
          <div key={column.heading}>
            <span className="footHeading">{column.heading}</span>
            {withPetDirectory(column.links, directoryOpen).map((link) => (
              <FooterLink key={link.label} link={link} />
            ))}
          </div>
        ))}
      </div>
      <div className="shell footBase">
        <p>© {new Date().getFullYear()} ShelterPawtners</p>
        <p>
          Offers come from participating businesses and follow each offer’s
          terms.
        </p>
      </div>
    </footer>
  );
}
function Page({ children }: { children: React.ReactNode }) {
  const { activeRole } = useActiveRole();
  const { session, loading, signingOut } = useAuth();
  const { pathname } = useLocation();
  // Administration has its own menu, so the Guardian dock stays out of it.
  const mobileRole = pathname.startsWith("/administration")
    ? null
    : mobileNavigationRole(activeRole);
  // Visitors who are not signed in get the public dock (R5.16); it waits for
  // the session check so a signed-in visitor never sees it flash.
  const publicDock = !session && !loading && !signingOut;
  return (
    <>
      <Header />
      <QaBanner />
      {session && !signingOut && (
        <PetDirectoryNotice userId={session.user.id} />
      )}
      {session && !signingOut && <DirectOfferNotice userId={session.user.id} />}
      <main id="main" className="min-h-screen" tabIndex={-1}>
        {children}
      </main>
      {mobileRole && <MobileRoleNavigation role={mobileRole} />}
      {!mobileRole && publicDock && <PublicMobileNavigation />}
      <Footer hasDock={Boolean(mobileRole) || publicDock} />
    </>
  );
}
// headingLevel keeps the document outline sequential: the cards sit under an
// h2 on home but directly under the h1 on /register.
function Cards({ headingLevel = 3 }: { headingLevel?: 2 | 3 }) {
  const CardHeading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div className="cards">
      {choices.map((c) => {
        const I = icons[c.kind];
        return (
          <Link
            className="card"
            key={c.kind}
            to={accountRegistrationPath(c.kind)}
          >
            <I />
            <CardHeading>{c.title}</CardHeading>
            <p>{c.copy}</p>
            <b>
              Get started <ArrowRight />
            </b>
          </Link>
        );
      })}
    </div>
  );
}
function RaveMissionPage() {
  const { session, loading } = useAuth();
  return (
    <Page>
      <RaveShelterMission session={session} authLoading={loading} />
    </Page>
  );
}
/** On a phone the pitch folds away so the form is on the first screen. */
function SignupPitch({ children }: { children: React.ReactNode }) {
  return usePhone() ? (
    <details className="signupPitch">
      <summary>What you get</summary>
      {children}
    </details>
  ) : (
    <>{children}</>
  );
}
function Register() {
  const k = new URLSearchParams(useLocation().search).get(
      "type",
    ) as Kind | null,
    c = choices.find((x) => x.kind === k);
  return (
    <Page>
      <section className="section shell narrow">
        {!c ? (
          <>
            <div className="center">
              <span className="eyebrow">Create your account</span>
              <h1>How would you like to participate?</h1>
              <p>Choose a starting point. You can add another role later.</p>
              <p>
                Not sure yet?{" "}
                <Link className="registerExplore" to="/participate">
                  See what each role gets
                </Link>
              </p>
            </div>
            <Cards headingLevel={2} />
            <div className="partnerTileSection">
              <h2>Join as a Pawtner</h2>
              <PartnerTypeLinks />
            </div>
          </>
        ) : (
          <Signup c={c} />
        )}
      </section>
    </Page>
  );
}
const signupRoleLabel: Record<Kind, string> = {
  guardian: "a shelter pet Guardian",
  shelter: "a shelter or rescue",
  petbiz: "a pet business Pawtner",
  rave_vendor: "a RAVE Shelter Pawtner",
};
function Signup({ c }: { c: (typeof choices)[number] }) {
  // A claim on a listed shelter or business sends people here with `next`:
  // after they confirm their email they go back to that claim, not to a new
  // organization's setup (which would duplicate the listing).
  const requestedNext = new URLSearchParams(useLocation().search).get("next");
  const claimReturn =
    requestedNext &&
    requestedNext.startsWith("/directory?") &&
    signInReturnPath(requestedNext) === requestedNext
      ? requestedNext
      : null;
  const partner = findPartnerType(
    new URLSearchParams(useLocation().search).get("partner"),
  );
  const onboardingPath = partner
    ? `onboarding/${c.kind}?partner=${partner.id}`
    : `onboarding/${c.kind}`;
  // A Guardian who came from an offer goes back to it, not to onboarding.
  const { hash } = useLocation();
  const guardianBack =
    c.kind === "guardian" ? guardianSignupReturn(requestedNext, hash) : null;
  const afterSignup = claimReturn ?? guardianBack ?? `/${onboardingPath}`;
  // Google and Facebook return to the home page, which then follows this.
  const oauthTarget = guardianBack ? "" : onboardingPath;
  function rememberPartnerType() {
    if (partner) localStorage.setItem(partnerTypeStorageKey, partner.id);
  }
  const [status, setStatus] = useState("");
  const [statusIsError, setStatusIsError] = useState(false);
  const navigate = useNavigate();
  const [sent, setSent] = useState<{ email: string; wait: number }>();
  const [taken, setTaken] = useState(false);
  const takenNotice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (taken) takenNotice.current?.focus();
  }, [taken]);
  // The fragment is lost on the way back, so a code waits in the browser.
  const emailRedirectTo = `${location.origin}${afterSignup.split("#")[0]}`;
  const { botCheckRef, getBotToken, checking } = useBotCheck("signup");
  function fail(message: string) {
    setStatus(message);
    setStatusIsError(true);
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (checking) return;
    setStatusIsError(false);
    if (!db) {
      fail("The development connection will be added during deployment.");
      return;
    }
    rememberPartnerType();
    if (guardianBack?.includes("#")) keepSignupCode(hash);
    const fd = new FormData(e.currentTarget);
    // Guardians enter two names; other roles still enter one.
    const names =
      c.kind === "guardian"
        ? {
            first_name: String(fd.get("first_name")).trim(),
            last_name: String(fd.get("last_name")).trim(),
          }
        : null;
    if (names && !(names.first_name && names.last_name))
      return fail("Enter your first and last name.");
    const email = String(fd.get("email")).trim();
    if (fd.get("password") !== fd.get("confirm_password"))
      return fail(passwordMismatch);
    setStatus("");
    setTaken(false);
    const captchaToken = await getBotToken();
    const { data, error } = await db.auth.signUp({
      email,
      password: String(fd.get("password")),
      options: {
        captchaToken,
        emailRedirectTo,
        data: {
          full_name: names
            ? `${names.first_name} ${names.last_name}`
            : fd.get("name"),
          ...names,
          onboarding_type: c.kind,
        },
      },
    });
    if (accountAlreadyExists(data, error)) return setTaken(true);
    // A refusal that names a wait means this address was emailed moments ago.
    const wait = secondsUntilNextEmail(error);
    if (error && wait === undefined) return fail(signupProblem(error));
    if (data.session) navigate(afterSignup);
    else setSent({ email, wait: wait ?? emailWaitSeconds });
  }
  async function google() {
    setStatusIsError(false);
    if (!db)
      return fail(
        "The development connection will be added during deployment.",
      );
    localStorage.setItem("sp_kind", c.kind);
    rememberPartnerType();
    if (guardianBack) rememberOAuthReturn(guardianBack);
    else takeOAuthReturn();
    const { error } = await db.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: oauthReturnUrl(
          location.origin,
          import.meta.env.BASE_URL,
          oauthTarget,
        ),
      },
    });
    if (error) fail(error.message);
  }
  async function facebook() {
    setStatusIsError(false);
    if (!db)
      return fail(
        "The development connection will be added during deployment.",
      );
    localStorage.setItem("sp_kind", c.kind);
    rememberPartnerType();
    if (guardianBack) rememberOAuthReturn(guardianBack);
    else takeOAuthReturn();
    const { error } = await db.auth.signInWithOAuth({
      provider: "facebook",
      options: {
        redirectTo: oauthReturnUrl(
          location.origin,
          import.meta.env.BASE_URL,
          oauthTarget,
        ),
      },
    });
    if (error) fail("Facebook sign-in couldn't start. Please try again.");
  }
  const I = icons[c.kind];
  return (
    <div className="signup">
      <aside>
        <I />
        <h1>
          {c.kind === "guardian"
            ? "Join free as a shelter pet Guardian"
            : `Join as a ${partner ? `${partner.label} Pawtner` : c.title}`}
        </h1>
        <p>{c.copy}</p>
        {c.kind === "guardian" && (
          <small>
            <ShieldCheck /> Free for Guardians, with no payment card. Next, add
            your pet and ask your shelter to confirm the adoption.
          </small>
        )}
        <SignupPitch>
          <SignupValue kind={c.kind} />
          {(c.kind === "petbiz" || c.kind === "rave_vendor") && (
            <small>
              <ShieldCheck /> Add your company name, then make your first offer.
            </small>
          )}
          {c.kind === "shelter" && (
            <small>
              <ShieldCheck /> Already listed here? You can find your page and
              claim it next.
            </small>
          )}
          <small>
            <ShieldCheck /> One login can support multiple roles.
          </small>
          <small className="launchFocus">
            <MapPin />
            <span>
              {c.kind === "guardian"
                ? "Sign up from anywhere in the United States."
                : c.kind === "shelter"
                  ? "Shelters and rescues nationwide can register."
                  : "Businesses nationwide can join."}{" "}
              Michigan in 2027, expanding in 2028. Sign up now.
            </span>
          </small>
        </SignupPitch>
      </aside>
      {sent && db ? (
        <CheckEmail
          client={db}
          email={sent.email}
          wait={sent.wait}
          redirectTo={emailRedirectTo}
          next={
            claimReturn
              ? "Open it to confirm your account and finish your claim."
              : guardianBack
                ? "Open it to confirm your account and go back to where you were."
                : "Open it to confirm your account and continue."
          }
          onChangeEmail={() => setSent(undefined)}
        />
      ) : (
        <form onSubmit={submit}>
          <Link to="/register">
            <ArrowLeft aria-hidden="true" /> Choose another account type
          </Link>
          <h2>Create your free account</h2>
          <p className="signupRole">
            You&apos;re signing up as{" "}
            {partner ? `a ${partner.label} Pawtner` : signupRoleLabel[c.kind]}.
            Type your password twice so a typo can&apos;t lock you out.
          </p>
          {claimReturn && (
            <p>
              After you confirm your email, you’ll come back to the listing to
              finish your claim.
            </p>
          )}
          {c.kind === "guardian" ? (
            <>
              <Field label="First name">
                <input
                  name="first_name"
                  required
                  maxLength={80}
                  autoComplete="given-name"
                  enterKeyHint="next"
                />
              </Field>
              <Field label="Last name">
                <input
                  name="last_name"
                  required
                  maxLength={80}
                  autoComplete="family-name"
                  enterKeyHint="next"
                />
              </Field>
            </>
          ) : (
            <Field label="Full name">
              <input
                name="name"
                required
                autoComplete="name"
                enterKeyHint="next"
              />
            </Field>
          )}
          <Field label="Email address">
            <input
              name="email"
              required
              type="email"
              autoComplete="email"
              inputMode="email"
              enterKeyHint="next"
              onChange={() => setTaken(false)}
            />
          </Field>
          <PasswordField
            label="Password"
            name="password"
            required
            minLength={8}
            autoComplete="new-password"
            enterKeyHint="next"
          />
          <p className="signupRole">{passwordRule}</p>
          <PasswordField
            label="Confirm password"
            name="confirm_password"
            toggleName="confirmation"
            required
            minLength={8}
            autoComplete="new-password"
            enterKeyHint="go"
          />
          <label className="check">
            <input required type="checkbox" />
            <span>
              I agree to the{" "}
              <a href="/terms" target="_blank" rel="noreferrer">
                Terms
              </a>{" "}
              and acknowledge the{" "}
              <a href="/privacy.html" target="_blank" rel="noreferrer">
                Privacy Notice
              </a>
              .
            </span>
          </label>
          <div ref={botCheckRef} />
          <Button type="submit" block aria-disabled={checking}>
            Create account
          </Button>
          <FormStatus message={status} isError={statusIsError} />
          {taken && (
            <div
              ref={takenNotice}
              className="formStatus formStatusError"
              role="alert"
              tabIndex={-1}
            >
              <p>
                You already have an account with this email.{" "}
                <Link to={`/login?next=${encodeURIComponent(afterSignup)}`}>
                  Sign in
                </Link>{" "}
                or <Link to="/forgot-password">reset your password</Link>.
              </p>
            </div>
          )}
          <hr />
          {(googleAuthEnabled || facebookAuthEnabled) && <ProviderAgreement />}
          <Button
            variant="secondary"
            block
            onClick={google}
            disabled={!googleAuthEnabled}
          >
            {googleAuthEnabled
              ? "Continue with Google"
              : "Google sign-in coming soon"}
          </Button>
          <Button
            variant="secondary"
            block
            onClick={facebook}
            disabled={!facebookAuthEnabled}
          >
            {facebookAuthEnabled
              ? "Continue with Facebook"
              : "Facebook sign-in coming soon"}
          </Button>
        </form>
      )}
    </div>
  );
}
type PartnerKind = "petbiz" | "rave_vendor";
type PartnerForm = {
  name: string;
  legalName: string;
  website: string;
  phone: string;
  email: string;
  instagram: string;
  relationship: "independent" | "corporate_child" | "franchise";
  partnerType?: PartnerTypeId;
  parentId: string;
  street: string;
  city: string;
  state: string;
  postal: string;
  additionalLocations: {
    street: string;
    city: string;
    state: string;
    postal: string;
  }[];
};
type OrganizationCandidate = {
  organization_id: string;
  public_name: string;
  city: string | null;
  state_province: string | null;
  match_score: number;
  match_reasons: string[];
};
const emptyPartnerForm: PartnerForm = {
  name: "",
  legalName: "",
  website: "",
  phone: "",
  email: "",
  instagram: "",
  relationship: "independent",
  parentId: "",
  street: "",
  city: "",
  state: "",
  postal: "",
  additionalLocations: [],
};
function PartnerOrganizationOnboarding({ kind }: { kind: PartnerKind }) {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState<PartnerForm>(emptyPartnerForm);
  const [matches, setMatches] = useState<OrganizationCandidate[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [parents, setParents] = useState<{ id: string; public_name: string }[]>(
    [],
  );
  const [draftId, setDraftId] = useState("");
  const [resolvedOrganizationId, setResolvedOrganizationId] = useState("");
  const [status, setStatus] = useState("");
  const [reviewedMatches, setReviewedMatches] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [createdOrgId, setCreatedOrgId] = useState("");
  // Undefined for organizations without business terms.
  const [businessStatus, setBusinessStatus] = useState<string | undefined>(
    "checking",
  );
  const waiting = !!businessStatus && businessStatus !== "active";
  const choice = choices.find((item) => item.kind === kind)!;
  const chosenType = findPartnerType(
    new URLSearchParams(useLocation().search).get("partner") ??
      localStorage.getItem(partnerTypeStorageKey),
  );
  // Set at once on a click, so the radio does not wait for the URL to change.
  const [pickedType, setPickedType] = useState<PartnerTypeId>();
  const partnerType =
    findPartnerType(pickedType) ??
    (chosenType?.kind === kind ? chosenType : undefined) ??
    findPartnerType(form.partnerType) ??
    findPartnerType(
      kind === "rave_vendor" ? "local_business" : "pet_business",
    )!;
  // Switching type can switch the onboarding kind the server expects.
  function selectPartnerType(next: PartnerTypeId) {
    const type = findPartnerType(next)!;
    setPickedType(next);
    update("partnerType", next);
    localStorage.setItem(partnerTypeStorageKey, next);
    navigate(`/onboarding/${type.kind}?partner=${next}`, { replace: true });
  }
  const offersHref =
    kind === "rave_vendor" ? "/partner/offers?channel=rave" : "/partner/offers";
  const update = (key: keyof PartnerForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setReviewedMatches(false);
  };
  async function saveDraft() {
    if (!db || !session) return "";
    if (resolvedOrganizationId && draftId) {
      setStatus("This onboarding is already linked to an organization.");
      return draftId;
    }
    const { data, error } = await db
      .from("organization_onboarding_drafts")
      .upsert(
        {
          created_by: session.user.id,
          partner_kind: kind,
          form_data: { ...form, partnerType: partnerType.id },
        },
        { onConflict: "created_by" },
      )
      .select("id")
      .single();
    if (error || !data) {
      setStatus(error?.message || "Unable to save this private draft.");
      return "";
    }
    setDraftId(data.id);
    return data.id;
  }
  useEffect(() => {
    if (!db || !session) return;
    db.from("organizations")
      .select("id, public_name")
      .eq("created_by", session.user.id)
      .order("public_name")
      .then(({ data }) => setParents(data || []));
    db.from("organization_onboarding_drafts")
      .select("id, form_data, status, resolved_organization_id")
      .eq("created_by", session.user.id)
      .maybeSingle()
      .then(async ({ data }) => {
        if (!data) return;
        setDraftId(data.id);
        if (
          (data.status === "resolved_new" ||
            data.status === "resolved_existing") &&
          data.resolved_organization_id
        ) {
          setResolvedOrganizationId(data.resolved_organization_id);
          setStatus("This onboarding is already linked to an organization.");
        }
        if (data.form_data && Object.keys(data.form_data).length)
          setForm((current) => ({
            ...current,
            ...(data.form_data as PartnerForm),
          }));
        const { data: priorDismissals } = await db!
          .from("organization_candidate_dismissals")
          .select("organization_id")
          .eq("draft_id", data.id);
        setDismissed(
          (priorDismissals || []).map((item) => item.organization_id),
        );
      });
  }, [session]);
  useEffect(() => {
    if (!db || !session) return;
    const hasSignals = hasOrganizationMatchSignal({
      publicName: form.name,
      legalName: form.legalName,
      website: form.website,
      phone: form.phone,
      street: form.street,
    });
    if (!hasSignals) return setMatches([]);
    const timer = window.setTimeout(async () => {
      const { data, error } = await db!.rpc("partner_organization_candidates", {
        p_public_name: form.name || null,
        p_legal_name: form.legalName || null,
        p_website_url: form.website || null,
        p_phone: form.phone || null,
        p_street: form.street || null,
        p_city: form.city || null,
        p_state_province: form.state || null,
      });
      if (error) return setStatus(error.message);
      setMatches((data || []) as OrganizationCandidate[]);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    form.name,
    form.legalName,
    form.website,
    form.phone,
    form.street,
    form.city,
    form.state,
    session,
  ]);
  useEffect(() => {
    if (!db || !session || resolvedOrganizationId) return;
    const hasContent = Object.values(form).some(
      (value) => typeof value === "string" && value.trim().length > 0,
    );
    if (!hasContent) return;
    const timer = window.setTimeout(() => {
      saveDraft();
    }, 800);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, session, resolvedOrganizationId]);
  async function request(
    candidate: OrganizationCandidate,
    type: "membership" | "ownership_claim",
  ) {
    if (!db || !session) return;
    const id = await saveDraft();
    if (!id) return;
    const { error } = await db.from("organization_access_requests").insert({
      organization_id: candidate.organization_id,
      requester_id: session.user.id,
      request_type: type,
      requester_snapshot: form,
      reason:
        type === "membership"
          ? "Requested during partner onboarding."
          : "Ownership claim submitted during partner onboarding.",
    });
    setStatus(
      error
        ? error.code === "23505"
          ? "That request is already pending."
          : error.message
        : type === "membership"
          ? "Access request submitted. The organization can review it."
          : "Ownership claim submitted for platform review.",
    );
  }
  async function dismiss(candidate: OrganizationCandidate) {
    if (!db || !session) return;
    if (
      !window.confirm(
        `Mark "${candidate.public_name}" as not your business? You can request access to it again later if this was a mistake.`,
      )
    )
      return;
    const id = draftId || (await saveDraft());
    if (!id) return;
    const { error } = await db.from("organization_candidate_dismissals").upsert(
      {
        draft_id: id,
        organization_id: candidate.organization_id,
        dismissed_by: session.user.id,
      },
      { onConflict: "draft_id,organization_id" },
    );
    if (error) return setStatus(error.message);
    setDismissed((current) => [...current, candidate.organization_id]);
    setStatus("Marked as not my business. Your entry remains saved privately.");
  }
  // The category is how the chosen type shows on the profile. It stays
  // editable there, so a failure here never blocks the new business.
  async function assignCategory(organizationId: string) {
    if (!db || !session) return;
    const { data: category } = await db
      .from("partner_categories")
      .select("id")
      .eq("code", partnerType.category)
      .maybeSingle();
    if (!category) return;
    await addBusinessCategory(organizationId, category.id).catch(
      () => undefined,
    );
  }
  async function createOrganization() {
    if (!db || !session || submitting) return;
    if (!form.name.trim())
      return setStatus("Enter the public business name first.");
    const visibleMatches = matches.filter(
      (item) => !dismissed.includes(item.organization_id),
    );
    if (visibleMatches.length && !reviewedMatches) {
      setReviewedMatches(true);
      return setStatus(
        "Review the possible matches first. If this is genuinely separate, choose Create a separate business again.",
      );
    }
    // Always save first: the draft must carry the kind of the chosen type.
    const id = await saveDraft();
    if (!id) return;
    setSubmitting(true);
    setStatus("Creating your organization…");
    const { data: newOrganizationId, error } = await db.rpc(
      "create_partner_organization",
      {
        p_partner_kind: kind,
        p_form: { ...form, partnerType: partnerType.id },
        p_draft_id: id,
      },
    );
    if (error) {
      setSubmitting(false);
      return setStatus(error.message);
    }
    // Offers and the profile editor open the stored business, so select the
    // new one before offering those links.
    localStorage.setItem(
      selectedOrgStorageKey(session.user.id),
      String(newOrganizationId),
    );
    await assignCategory(String(newOrganizationId));
    setStatus("Organization created.");
    setCreatedOrgId(String(newOrganizationId));
  }
  const visibleMatches = matches.filter(
    (item) => !dismissed.includes(item.organization_id),
  );
  if (resolvedOrganizationId) {
    return (
      <Page>
        <section className="section shell narrow">
          <Link to="/dashboard">← Back to your dashboard</Link>
          <span className="eyebrow">{partnerType.label} setup</span>
          <h1>This onboarding is already complete.</h1>
          <p className="lead">
            Your saved onboarding is already linked to an organization. Continue
            to your business profile instead of creating a duplicate entry.
          </p>
          <BusinessTermsStep organizationId={resolvedOrganizationId} />
          <button className="btn" onClick={() => navigate("/business")}>
            Continue to business profile
          </button>
          <p role="status" aria-live="polite" aria-atomic="true">
            {status}
          </p>
        </section>
      </Page>
    );
  }
  if (createdOrgId) {
    return (
      <Page>
        <section className="section shell narrow partnerOnboardingDone">
          <span className="eyebrow">{partnerType.label} setup</span>
          <h1>
            {waiting
              ? "Your organization is saved."
              : "Your organization is ready."}
          </h1>
          <p className="lead">
            {waiting
              ? "One step is left before it goes live."
              : partnerType.offersFirst
                ? "Make your first offer now, or finish your profile later."
                : "Finish your profile so people can find you."}
          </p>
          <BusinessTermsStep
            organizationId={createdOrgId}
            onStatus={setBusinessStatus}
          />
          <div className="actions">
            {waiting ? (
              <Link className="textButton" to="/business">
                Finish your profile while you wait
              </Link>
            ) : partnerType.offersFirst ? (
              <>
                <Link className="btn full" to={offersHref}>
                  Make your first offer
                </Link>
                <Link className="textButton" to="/business">
                  Finish your profile later
                </Link>
              </>
            ) : (
              <>
                <Link className="btn full" to="/business">
                  Finish your profile
                </Link>
                <Link className="textButton" to={offersHref}>
                  Make an offer
                </Link>
              </>
            )}
          </div>
          <div className="notice publishChecklist">
            <b>Still to add, whenever you're ready:</b>
            <ul>
              <li>Address or service area</li>
              <li>Business hours</li>
              <li>Logo and social links</li>
              <li>Description and categories</li>
            </ul>
          </div>
        </section>
      </Page>
    );
  }
  return (
    <Page>
      <section className="section shell narrow partnerOnboarding">
        <Link className="textButton" to="/dashboard">
          Back to your dashboard
        </Link>
        <h1>Start with your business details.</h1>
        <p className="lead">
          Just the business name to start — add the rest whenever you're ready.
        </p>
        <div className="partnerOnboardingForm">
          <PartnerTypeField
            value={partnerType.id}
            onChange={selectPartnerType}
          />
          <form
            className="detail"
            onSubmit={(event) => {
              event.preventDefault();
              createOrganization();
            }}
          >
            <Field label="Public business name">
              <input
                value={form.name}
                onChange={(event) => update("name", event.target.value)}
                required
                autoComplete="organization"
                enterKeyHint="done"
              />
            </Field>
            <div className="sp-visually-hidden" aria-live="polite">
              {visibleMatches.length > 0 &&
                "Possible matches found. Review them before creating a new business."}
            </div>
            {visibleMatches.length > 0 && (
              <section
                className="panel matchPanel"
                aria-label="Possible organization matches"
              >
                <h2>Possible matches</h2>
                <p>Review these before creating a new business.</p>
                {visibleMatches.map((candidate) => (
                  <article
                    className="candidate"
                    key={candidate.organization_id}
                  >
                    <h3>{candidate.public_name}</h3>
                    {(candidate.city || candidate.state_province) && (
                      <p>
                        {[candidate.city, candidate.state_province]
                          .filter(Boolean)
                          .join(", ")}
                      </p>
                    )}
                    <small>
                      {organizationMatchSummary(candidate.match_reasons)}
                    </small>
                    <div className="candidateActions">
                      <Button
                        variant="secondary"
                        onClick={() => request(candidate, "membership")}
                      >
                        Request access
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => request(candidate, "ownership_claim")}
                      >
                        Claim review
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => dismiss(candidate)}
                      >
                        Not my business
                      </Button>
                    </div>
                  </article>
                ))}
              </section>
            )}
            <details className="offerOptionalDetails">
              <summary>Add more business details now (optional)</summary>
              <div className="fields">
                <label>
                  Legal name or DBA
                  <input
                    value={form.legalName}
                    onChange={(event) =>
                      update("legalName", event.target.value)
                    }
                  />
                </label>
                <label>
                  Website
                  <input
                    type="url"
                    value={form.website}
                    onChange={(event) => update("website", event.target.value)}
                    placeholder="https://"
                    autoComplete="url"
                    inputMode="url"
                  />
                </label>
                <label>
                  Business phone
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(event) => update("phone", event.target.value)}
                    autoComplete="tel"
                    inputMode="tel"
                  />
                </label>
                <label>
                  Contact email
                  <input
                    type="email"
                    value={form.email}
                    onChange={(event) => update("email", event.target.value)}
                    autoComplete="email"
                    inputMode="email"
                  />
                </label>
                <label>
                  Instagram
                  <input
                    value={form.instagram}
                    onChange={(event) =>
                      update("instagram", event.target.value)
                    }
                    placeholder="@username"
                  />
                </label>
              </div>
              <h2>Primary location</h2>
              <p>
                Use a physical location when you have one. Add every location
                you manage now, or continue with an online-only business.
              </p>
              <div className="fields">
                <label>
                  Street address
                  <input
                    value={form.street}
                    onChange={(event) => update("street", event.target.value)}
                    autoComplete="street-address"
                  />
                </label>
                <label>
                  City
                  <input
                    value={form.city}
                    onChange={(event) => update("city", event.target.value)}
                    autoComplete="address-level2"
                  />
                </label>
                <label>
                  State
                  <input
                    value={form.state}
                    onChange={(event) => update("state", event.target.value)}
                    autoComplete="address-level1"
                  />
                </label>
                <label>
                  Postal code
                  <input
                    value={form.postal}
                    onChange={(event) => update("postal", event.target.value)}
                    autoComplete="postal-code"
                    inputMode="numeric"
                  />
                </label>
              </div>
              {form.additionalLocations.map((location, index) => (
                <div className="fields inset" key={index}>
                  <label>
                    Additional street address
                    <input
                      value={location.street}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          additionalLocations: current.additionalLocations.map(
                            (item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, street: event.target.value }
                                : item,
                          ),
                        }))
                      }
                    />
                  </label>
                  <label>
                    Additional city
                    <input
                      value={location.city}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          additionalLocations: current.additionalLocations.map(
                            (item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, city: event.target.value }
                                : item,
                          ),
                        }))
                      }
                    />
                  </label>
                  <label>
                    Additional state
                    <input
                      value={location.state}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          additionalLocations: current.additionalLocations.map(
                            (item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, state: event.target.value }
                                : item,
                          ),
                        }))
                      }
                    />
                  </label>
                  <label>
                    Additional postal code
                    <input
                      value={location.postal}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          additionalLocations: current.additionalLocations.map(
                            (item, itemIndex) =>
                              itemIndex === index
                                ? { ...item, postal: event.target.value }
                                : item,
                          ),
                        }))
                      }
                    />
                  </label>
                </div>
              ))}
              <button
                type="button"
                className="textButton"
                onClick={() =>
                  setForm((current) => ({
                    ...current,
                    additionalLocations: [
                      ...current.additionalLocations,
                      { street: "", city: "", state: "", postal: "" },
                    ],
                  }))
                }
              >
                Add another location
              </button>
              <h2>
                Is this a new business, or part of one you already manage?
              </h2>
              <div className="relationshipOptions">
                <label>
                  <input
                    type="radio"
                    checked={form.relationship === "independent"}
                    onChange={() => update("relationship", "independent")}
                  />
                  Independent business
                </label>
                <label>
                  <input
                    type="radio"
                    checked={form.relationship === "corporate_child"}
                    onChange={() => update("relationship", "corporate_child")}
                  />
                  A location or child of an organization I already manage
                </label>
                <label>
                  <input
                    type="radio"
                    checked={form.relationship === "franchise"}
                    onChange={() => update("relationship", "franchise")}
                  />
                  An independent franchise or brand relationship
                </label>
              </div>
              {form.relationship !== "independent" && (
                <label className="relationshipSelect">
                  {form.relationship === "corporate_child"
                    ? "Organization you manage"
                    : "Brand or organization to relate"}
                  <select
                    value={form.parentId}
                    onChange={(event) => update("parentId", event.target.value)}
                  >
                    <option value="">Choose after reviewing matches</option>
                    {form.relationship === "corporate_child"
                      ? parents.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.public_name}
                          </option>
                        ))
                      : visibleMatches.map((item) => (
                          <option
                            key={item.organization_id}
                            value={item.organization_id}
                          >
                            {item.public_name}
                            {item.city ? ` — ${item.city}` : ""}
                          </option>
                        ))}
                  </select>
                </label>
              )}
            </details>
            <div className="partnerOnboardingSticky">
              <Button type="submit" block disabled={submitting}>
                {submitting
                  ? "Creating your business…"
                  : visibleMatches.length
                    ? "Create a separate business"
                    : "Create my business"}
              </Button>
              <p role="status" aria-live="polite" aria-atomic="true">
                {status}
              </p>
            </div>
          </form>
        </div>
      </section>
    </Page>
  );
}
function Onboard() {
  const k = useLocation().pathname.split("/").pop() as Kind;
  const { session } = useAuth();
  if (k === "petbiz" || k === "rave_vendor")
    return <PartnerOrganizationOnboarding kind={k} />;
  if (k === "shelter")
    return (
      <Page>
        <ShelterOnboarding session={session} />
      </Page>
    );
  return (
    <Page>
      <GuardianOnboarding session={session} />
    </Page>
  );
}
function Marketplace() {
  return (
    <Page>
      <OfferMarketplace />
    </Page>
  );
}
const publicFoundations: Record<
  string,
  {
    eyebrow: string;
    title: string;
    copy: string;
    points: string[];
    learn: { label: string; to: string };
    primary: { label: string; to: string };
  }
> = {
  passport: {
    eyebrow: "ShelterCARD",
    title: "A private record that can grow with your pet.",
    copy: "Identity, guardianship, adoption history, and future care records stay connected without making private information public.",
    points: [
      "Health records and contact details stay private. Following an organization never grants access to pet profile information.",
      "A shelter confirms the adoption; until it does, the pet is shown as self-reported rather than shelter-confirmed.",
      "Verified shelter adoption is what some participating offers use to decide eligibility.",
    ],
    learn: { label: "How the ShelterCARD works", to: "/learn/passport" },
    primary: {
      label: "Start your pet's profile",
      to: "/register?type=guardian",
    },
  },
  partners: {
    eyebrow: "Pet business and community Pawtners",
    title: "Give guardians practical value after adoption.",
    copy: "Create an organization profile, locations, and offers using one account that can support multiple team members.",
    points: [
      "Registration and publishing offers are free.",
      "Register by December 31, 2027 and your founding account is intended to stay free of subscription fees. Final terms are still being confirmed.",
      "You write your own terms, eligibility, and timing, and can unpublish at any time.",
      "Pet businesses are not shown festival concepts unless they choose that audience.",
    ],
    learn: { label: "How vendor accounts work", to: "/learn/vendors" },
    primary: {
      label: "Create a business profile",
      to: "/register?type=petbiz",
    },
  },
  shelters: {
    eyebrow: "Shelters and rescues",
    title: "Help each adoption carry trusted history forward.",
    copy: "ShelterPawtners is free for shelters. The foundation supports adoption confirmation, report cards, transfers, and future imports.",
    points: [
      "Free for shelters and rescues, with no subscription.",
      "Confirmation requests arrive as a secure, single-purpose link that opens only that request.",
      "Registered is shown as registered, never as verified.",
    ],
    learn: { label: "How confirmation works", to: "/learn/shelters" },
    primary: { label: "Register a shelter", to: "/register?type=shelter" },
  },
  about: {
    eyebrow: "Care. Savings. Community.",
    title: "Built to support the full life after adoption.",
    copy: "ShelterPawtners connects guardians, shelters, providers, and businesses around better continuity of care and support we can show.",
    points: [
      "Guardian accounts are free, and always will be. The point is to lower the cost of owning a pet.",
      "Participating businesses, not Guardians, are asked to fund shelter support.",
      "We say plainly what is live and what is still planned, and publish no savings figure we have not researched.",
    ],
    learn: { label: "Read how it all works", to: "/learn" },
    primary: { label: "Choose how to participate", to: "/register" },
  },
};
function FoundationPage({ name }: { name: keyof typeof publicFoundations }) {
  const page = publicFoundations[name];
  return (
    <Page>
      <section className="section shell infoPage">
        <h1>{page.title}</h1>
        <p className="lead">{page.copy}</p>
        <ul className="foundationPoints">
          {page.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
        <div className="actions">
          <Link className="btn" to={page.primary.to}>
            {page.primary.label}
          </Link>
          <Link className="btn quiet" to={page.learn.to}>
            {page.learn.label}
          </Link>
        </div>
      </section>
    </Page>
  );
}
const legalPlaceholders: Record<
  string,
  { eyebrow: string; title: string; needs: string[] }
> = {
  "data-deletion": {
    eyebrow: "Legal",
    title: "Data deletion instructions",
    needs: [
      "Step-by-step instructions a user can follow to request deletion of their account and associated data, independent of which sign-in method (including Facebook, once enabled) they used.",
      "What is deleted immediately versus retained for a defined period for security, fraud-prevention, or legal-recordkeeping reasons, and why.",
      "How a request is verified before it is honored.",
      "The specific confirmation a requester receives once deletion completes.",
      "This page's URL is what a Meta/Facebook Login app review checks for a Data Deletion Instructions URL, so its content must be finalized before Facebook sign-in is enabled publicly.",
    ],
  },
};
function LegalPlaceholderPage({
  name,
}: {
  name: keyof typeof legalPlaceholders;
}) {
  const page = legalPlaceholders[name];
  return (
    <Page>
      <section className="section shell infoPage">
        <h1>{page.title}</h1>
        <p className="lead">
          This page is a placeholder. The {page.title.toLowerCase()} will be
          fully drafted and published in a future phase, after the Lost Lands
          launch, once legal review is complete.
        </p>
        <p>What the finished page needs to cover:</p>
        <ul className="foundationPoints">
          {page.needs.map((need) => (
            <li key={need}>{need}</li>
          ))}
        </ul>
        <p>Questions in the meantime:</p>
        <div className="actions">
          <a className="btn quiet" href="mailto:contact@shelterpawtners.com">
            contact@shelterpawtners.com
          </a>
        </div>
      </section>
    </Page>
  );
}
function Login() {
  const [status, setStatus] = useState("");
  const [statusIsError, setStatusIsError] = useState(false);
  const navigate = useNavigate();
  const { botCheckRef, getBotToken, checking } = useBotCheck("login");
  const { search, hash } = useLocation();
  const next = signInReturnPath(new URLSearchParams(search).get("next"), hash);
  const joinBack = guardianSignupReturn(next);
  useEffect(() => {
    takeOAuthReturn();
    function clearRestoredIntent(event: PageTransitionEvent) {
      if (event.persisted) takeOAuthReturn();
    }
    window.addEventListener("pageshow", clearRestoredIntent);
    return () => window.removeEventListener("pageshow", clearRestoredIntent);
  }, []);
  function fail(message: string) {
    setStatus(message);
    setStatusIsError(true);
  }
  async function login(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (checking) return;
    takeOAuthReturn();
    setStatusIsError(false);
    if (!db) return fail("Development connection is unavailable.");
    const f = new FormData(e.currentTarget);
    const captchaToken = await getBotToken();
    const { error } = await db.auth.signInWithPassword({
      email: String(f.get("email")),
      password: String(f.get("password")),
      options: { captchaToken },
    });
    if (error) return fail(botCheckMessage(error) ?? error.message);
    clearEmailLinkFailed();
    // The dashboard sends platform administrators on to Administration (W-056).
    navigate(next, { replace: true, state: signInNavigationState(next) });
  }
  async function google() {
    setStatusIsError(false);
    if (!db) return fail("Development connection is unavailable.");
    rememberOAuthReturn(next);
    const { error } = await db.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: oauthReturnUrl(location.origin, import.meta.env.BASE_URL),
      },
    });
    if (error) {
      takeOAuthReturn();
      fail(error.message);
    }
  }
  async function facebook() {
    setStatusIsError(false);
    if (!db) return fail("Development connection is unavailable.");
    rememberOAuthReturn(next);
    const { error } = await db.auth.signInWithOAuth({
      provider: "facebook",
      options: {
        redirectTo: oauthReturnUrl(location.origin, import.meta.env.BASE_URL),
      },
    });
    if (error) {
      takeOAuthReturn();
      fail("Facebook sign-in couldn't start. Please try again.");
    }
  }
  return (
    <Page>
      <section className="section shell narrow">
        <div className="signup">
          <aside>
            <span className="eyebrow">Welcome back</span>
            <h1>Sign in to ShelterPawtners</h1>
            <p>One login for Guardians, shelters and rescues, and Pawtners.</p>
          </aside>
          <form onSubmit={login}>
            {emailLinkFailed() && (
              <p className="formStatus" role="status">
                That email link has already been used or has expired. If you
                have confirmed your email, sign in to continue. If not, sign up
                again to get a new link.
              </p>
            )}
            <Field label="Email address">
              <input
                name="email"
                required
                type="email"
                autoComplete="email"
                inputMode="email"
                enterKeyHint="next"
              />
            </Field>
            <PasswordField
              label="Password"
              name="password"
              required
              autoComplete="current-password"
              enterKeyHint="go"
            />
            <div ref={botCheckRef} />
            <Button type="submit" block aria-disabled={checking}>
              Sign in
            </Button>
            <FormStatus message={status} isError={statusIsError} />
            <Link to="/forgot-password">Forgot your password?</Link>
            {joinBack && (
              <Link to={guardianJoinPath(joinBack)}>
                New here? Join free and come back to this page
              </Link>
            )}
            <hr />
            {(googleAuthEnabled || facebookAuthEnabled) && (
              <ProviderAgreement />
            )}
            <Button
              variant="secondary"
              block
              onClick={google}
              disabled={!googleAuthEnabled}
            >
              {googleAuthEnabled
                ? "Continue with Google"
                : "Google sign-in coming soon"}
            </Button>
            <Button
              variant="secondary"
              block
              onClick={facebook}
              disabled={!facebookAuthEnabled}
            >
              {facebookAuthEnabled
                ? "Continue with Facebook"
                : "Facebook sign-in coming soon"}
            </Button>
          </form>
        </div>
      </section>
      <section className="section shell narrow">
        <div className="center">
          <span className="eyebrow">New here?</span>
          <h2>Choose an account type</h2>
        </div>
        <Cards headingLevel={3} />
      </section>
    </Page>
  );
}
function ForgotPassword() {
  const [status, setStatus] = useState("");
  const [statusIsError, setStatusIsError] = useState(false);
  const { botCheckRef, getBotToken, checking } = useBotCheck("recover");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (checking) return;
    if (!db) {
      setStatus("Development connection is unavailable.");
      setStatusIsError(true);
      return;
    }
    const email = String(new FormData(e.currentTarget).get("email"));
    const captchaToken = await getBotToken();
    const { error } = await db.auth.resetPasswordForEmail(email, {
      captchaToken,
      redirectTo: passwordRecoveryRedirectUrl(
        location.origin,
        import.meta.env.BASE_URL,
      ),
    });
    // A named wait means a recovery email went out moments ago.
    const failed = !!error && secondsUntilNextEmail(error) === undefined;
    setStatus(botCheckMessage(error) ?? recoveryRequestStatus(failed));
    setStatusIsError(failed);
  }
  return (
    <Page>
      <section className="section shell formPage">
        <form className="panel" onSubmit={submit}>
          <span className="eyebrow">Account recovery</span>
          <h1>Reset your password</h1>
          <p>Enter the email used for your ShelterPawtners account.</p>
          <Field label="Email address">
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              enterKeyHint="go"
            />
          </Field>
          <div ref={botCheckRef} />
          <Button type="submit" block aria-disabled={checking}>
            Send recovery email
          </Button>
          <FormStatus message={status} isError={statusIsError} />
          <Link to="/login">Back to sign in</Link>
        </form>
      </section>
    </Page>
  );
}
function ResetPassword() {
  const [status, setStatus] = useState("");
  const [statusIsError, setStatusIsError] = useState(false);
  const navigate = useNavigate();
  const { session, loading, recoverySession } = useAuth();
  useEffect(() => {
    takeOAuthReturn();
  }, []);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!db) {
      setStatus("Development connection is unavailable.");
      setStatusIsError(true);
      return;
    }
    const fd = new FormData(e.currentTarget);
    const password = String(fd.get("password"));
    if (password !== fd.get("confirm_password")) {
      setStatus(passwordMismatch);
      setStatusIsError(true);
      return;
    }
    const { error } = await db.auth.updateUser({ password });
    if (error) {
      setStatus(passwordUpdateStatus(true));
      setStatusIsError(true);
      return;
    }
    clearRecoverySession();
    setStatus(passwordUpdateStatus(false));
    setStatusIsError(false);
    await db.auth.signOut();
    window.setTimeout(() => navigate("/login", { replace: true }), 700);
  }
  if (loading)
    return (
      <Page>
        <section className="section shell formPage">
          <div className="panel">
            <p role="status">Checking recovery link…</p>
          </div>
        </section>
      </Page>
    );
  if (!session || !recoverySession)
    return (
      <Page>
        <section className="section shell formPage">
          <div className="panel">
            <span className="eyebrow">Account recovery</span>
            <h1>Recovery link unavailable</h1>
            <p>
              This recovery link is invalid, expired, or has already been used.
              Request a new email to continue securely.
            </p>
            <Link to="/forgot-password">Request a new recovery email</Link>
          </div>
        </section>
      </Page>
    );
  return (
    <Page>
      <section className="section shell formPage">
        <form className="panel" onSubmit={submit}>
          <span className="eyebrow">Account recovery</span>
          <h1>Choose a new password</h1>
          <PasswordField
            label="New password"
            name="password"
            required
            minLength={8}
            autoComplete="new-password"
            enterKeyHint="next"
          />
          <PasswordField
            label="Confirm new password"
            name="confirm_password"
            toggleName="confirmation"
            required
            minLength={8}
            autoComplete="new-password"
            enterKeyHint="go"
          />
          <Button type="submit" block>
            Update password
          </Button>
          <FormStatus message={status} isError={statusIsError} />
        </form>
      </section>
    </Page>
  );
}
function Protected({ children }: { children: React.ReactNode }) {
  const { session, loading, signingOut } = useAuth();
  const { pathname, search } = useLocation();
  if (loading || signingOut)
    return (
      <Page>
        <section className="section shell">
          <p>Loading your account…</p>
        </section>
      </Page>
    );
  if (session) return children;
  // Setup pages are where email links land, so sign-in comes back to them.
  const back = pathname.startsWith("/onboarding/")
    ? `?next=${encodeURIComponent(pathname + search)}`
    : "";
  return <Navigate to={`/login${back}`} replace />;
}
const onboardingRole: Record<Kind, UserRole> = {
  guardian: "guardian",
  shelter: "shelter_member",
  petbiz: "partner_member",
  rave_vendor: "partner_member",
};
// Reachable signed in or out: signed-out visitors get the email routes and a
// sign-in prompt rather than a dead end.
function EventsRoute() {
  const { session } = useAuth();
  return (
    <Page>
      <EventsPage session={session} />
    </Page>
  );
}
function EventDetailRoute() {
  const { session } = useAuth();
  return (
    <Page>
      <EventDetailPage session={session} />
    </Page>
  );
}
function SupportRoute() {
  const { session } = useAuth();
  return (
    <Page>
      <SupportPage
        session={session}
        desk={
          supportDesk && session ? (
            <Suspense fallback={null}>
              <supportDesk.Conversations />
            </Suspense>
          ) : undefined
        }
      />
    </Page>
  );
}
function TwoStepRoute() {
  return (
    <Page>
      <TwoStepPage />
    </Page>
  );
}
function ChangePasswordRoute() {
  const { session } = useAuth();
  return <Page>{session && <ChangePasswordPage session={session} />}</Page>;
}
function GuardianAccountMenu({
  session,
  onSignOut,
}: {
  session: Session | null;
  onSignOut: () => void;
}) {
  const name =
    session?.user.user_metadata.full_name ||
    session?.user.email?.split("@")[0] ||
    "Member";
  const initial = name.trim().charAt(0).toUpperCase() || "S";
  const [avatarUrl, setAvatarUrl] = useState("");
  const { roles } = useActiveRole();

  useEffect(() => {
    const client = db;
    if (!client || !session) {
      setAvatarUrl("");
      return;
    }
    let cancelled = false;
    void client
      .from("profiles")
      .select("avatar_path")
      .eq("id", session.user.id)
      .single()
      .then(async ({ data }) => {
        if (cancelled || !data?.avatar_path) return;
        const { data: signed } = await client.storage
          .from("profile-avatars")
          .createSignedUrl(data.avatar_path, 3600);
        if (!cancelled) setAvatarUrl(signed?.signedUrl || "");
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  return (
    <details className="guardianAccountMenu">
      <summary aria-label="Open account menu">
        <span
          className="guardianAvatar"
          aria-hidden="true"
          data-initial={avatarUrl ? undefined : initial}
        >
          {avatarUrl && <img src={avatarUrl} alt="" />}
        </span>
        <span>Account</span>
      </summary>
      <div className="guardianAccountPanel">
        <div>
          <b>{name}</b>
          <p>ShelterPawtners account</p>
        </div>
        <Link to="/dashboard">My dashboard</Link>
        {roles.includes("platform_admin") && (
          <Link to="/administration">Administration</Link>
        )}
        <Link to="/account/password">Change password</Link>
        {/* Staff access follows the code; Guardian pages do not need one. */}
        {roles.some((role) => role !== "guardian") && (
          <Link to="/account/two-step">Two-step sign-in</Link>
        )}
        <Link to="/support">Help &amp; support</Link>
        <button type="button" className="accountSignOut" onClick={onSignOut}>
          Sign out
        </button>
      </div>
    </details>
  );
}
function Dashboard() {
  const { session } = useAuth();
  const { state } = useLocation();
  const {
    roles,
    activeRole,
    roleError,
    rolePending,
    selectRole,
    refreshRoles,
  } = useActiveRole();
  const [status, setStatus] = useState("");
  const [phone] = useState(isPhone);
  const navigate = useNavigate();
  // Right after sign-in, platform administrators go to Administration (W-056).
  const fromSignIn =
    (state as { fromSignIn?: boolean } | null)?.fromSignIn === true;
  useEffect(() => {
    if (fromSignIn && roles.includes("platform_admin"))
      navigate("/administration", { replace: true });
  }, [fromSignIn, roles, navigate]);
  // Switching role swaps the whole page; keep keyboard focus on the control.
  const switchedRole = useRef(false);
  useEffect(() => {
    if (!switchedRole.current) return;
    switchedRole.current = false;
    if (document.activeElement && document.activeElement !== document.body)
      return;
    const controls = document.querySelectorAll<HTMLElement>(
      ".dashboardRoleNav button:is([aria-expanded], [aria-current])",
    );
    const visible = [...controls].find((control) => control.offsetParent);
    (visible ?? document.getElementById("main"))?.focus();
  }, [activeRole]);
  const [hasOrg, setHasOrg] = useState<boolean | null>(null);
  const needsOrganization =
    !!activeRole &&
    !activeRole.startsWith("partner") &&
    activeRole !== "platform_admin";
  useEffect(() => {
    if (!db || !session || !needsOrganization) return;
    let current = true;
    void db
      .from("organization_memberships")
      .select("organization_id")
      .eq("user_id", session.user.id)
      .eq("status", "active")
      .limit(1)
      .then(({ data }) => {
        if (current) setHasOrg(Boolean(data && data.length));
      });
    return () => {
      current = false;
    };
  }, [needsOrganization, session]);

  async function addRole(kind: Kind) {
    if (!db || !session) return;
    const { error } = await db
      .from("user_roles")
      .insert({ user_id: session.user.id, role_code: onboardingRole[kind] });
    if (error && error.code !== "23505") return setStatus(error.message);
    const role = onboardingRole[kind];
    refreshRoles(role);
    navigate(`/onboarding/${kind}`);
  }
  const active = activeRole as UserRole;
  const kind: Kind | "platform_admin" = active.startsWith("shelter")
    ? "shelter"
    : active.startsWith("partner")
      ? "petbiz"
      : active === "platform_admin"
        ? "platform_admin"
        : "guardian";
  const name =
    session?.user.user_metadata.full_name ||
    session?.user.email?.split("@")[0] ||
    "there";
  const addRoleChoices = choices.filter(
    (c) => !roles.includes(onboardingRole[c.kind]),
  );
  const roleNav = !rolePending && !roleError && roles.length > 0 && (
    <div className="dashboardRoleNav">
      <AccountSectionNav
        label="Your roles"
        activeId={activeRole}
        onSelect={(role) => {
          switchedRole.current = role !== activeRole;
          selectRole(role);
        }}
        items={roles.map((role) => ({
          id: role,
          label: phaseOneRoleLabels[role as UserRole] || role,
          icon: <UserRound aria-hidden="true" />,
        }))}
        footer={
          addRoleChoices.length > 0 ? (
            <details className="accountSectionNavAddRole">
              <summary>Add another role</summary>
              {addRoleChoices.map((c) => (
                <button
                  type="button"
                  className="accountSectionNavAddRoleOption"
                  key={c.kind}
                  onClick={() => addRole(c.kind)}
                >
                  {c.title}
                </button>
              ))}
            </details>
          ) : undefined
        }
      />
    </div>
  );
  const message =
    status ||
    roleError ||
    (state?.leftGuardianship === true ? "You left the guardianship." : "");
  if (activeRole && kind === "guardian")
    return (
      <Page>
        <ShelterSaverHome
          key={session?.user.id}
          session={session}
          fallbackName={name}
          roleLabel={phaseOneRoleLabels[active]}
          roleCount={roles.length}
          roleNav={roleNav}
          admin={roles.includes("platform_admin")}
          status={message}
        />
      </Page>
    );
  // On a phone the tasks come first and the role picker follows them: with one
  // role there is nothing to switch, and a business is usually here to redeem
  // a code or check an offer. Switching roles is still on the page, below.
  const pickerLast =
    phone &&
    !!activeRole &&
    (roles.length === 1 || mobileNavigationRole(activeRole) === "business");
  const roleIntro = (
    <p>
      Choose the role you are using today. Your login and private information
      stay the same.
    </p>
  );
  return (
    <Page>
      <section className="dashboardHero">
        <div className="shell dashboardTitle">
          <div>
            <span className="eyebrow">Your ShelterPawtners home</span>
            <h1>Welcome, {name}</h1>
            {!pickerLast && roleIntro}
          </div>
        </div>
      </section>
      <section className="section shell dashboardWorkspace">
        {!pickerLast && roleNav}
        <div className="dashboardMain">
          {!activeRole ? (
            rolePending ? (
              <LoadingState>Loading your roles…</LoadingState>
            ) : (
              <fieldset className="roleChoice">
                <legend>
                  <h2>Choose a role to get started</h2>
                </legend>
                <p className="roleChoiceLead">
                  Pick how you take part. You can add another role later, and
                  your login stays the same.
                </p>
                <div className="roleChoiceGrid">
                  {choices.map((c) => {
                    const I = icons[c.kind];
                    return (
                      <button
                        type="button"
                        className="next roleChoiceOption"
                        key={c.kind}
                        onClick={() => addRole(c.kind)}
                      >
                        <I aria-hidden="true" />
                        <span>
                          <b>{c.title}</b>
                          <span className="roleChoiceCopy">{c.copy}</span>
                        </span>
                        <ArrowRight aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
                <div className="roleChoiceOther">
                  <b>Not one of these?</b>
                  <p>
                    Veterinary practices, sponsors, technology providers,
                    networks and volunteers join as Pawtners too. See{" "}
                    <Link to="/participate">ways to participate</Link> or{" "}
                    <Link to="/support">start a conversation with us</Link>.
                  </p>
                  <button
                    type="button"
                    className="textButton"
                    onClick={() => addRole("petbiz")}
                  >
                    Choose your Pawtner type
                  </button>
                </div>
              </fieldset>
            )
          ) : (
            <>
              <span className="eyebrow">{phaseOneRoleLabels[active]}</span>
              <h2>
                {kind === "shelter"
                  ? "Build your shelter presence"
                  : kind === "platform_admin"
                    ? "Platform administration"
                    : "Manage your organization"}
              </h2>
              {(kind === "petbiz" || (kind === "shelter" && hasOrg)) &&
                session && (
                  <OrganizationAccessRequests
                    key={`access-${session.user.id}`}
                    scope="manager"
                  />
                )}
              {kind === "petbiz" && session && (
                <PawtnerChecklist
                  key={session.user.id}
                  userId={session.user.id}
                />
              )}
              <div
                className={
                  kind === "shelter"
                    ? "nextCards shelterDashboard"
                    : "nextCards"
                }
              >
                {roles.includes("platform_admin") && (
                  <Link
                    className={
                      kind === "platform_admin" ? "next primary" : "next"
                    }
                    to="/administration"
                  >
                    <ShieldCheck aria-hidden="true" />
                    <div>
                      <b>Administration</b>
                      <p>
                        Review pet records, access requests and Store requests.
                      </p>
                    </div>
                    <ArrowRight aria-hidden="true" />
                  </Link>
                )}
                {kind === "petbiz" ||
                kind === "platform_admin" ? null : hasOrg ? (
                  <>
                    {session && <AdoptedOutCard userId={session.user.id} />}
                    <Link className="next" to="/shelter/dashboard">
                      <ClipboardList aria-hidden="true" />
                      <div>
                        <b>Shelter to-do list and reports</b>
                        <p>See what needs doing today, and your results.</p>
                      </div>
                      <ArrowRight aria-hidden="true" />
                    </Link>
                    <Link className="next" to="/business">
                      <Store />
                      <div>
                        <b>Manage shelter profile</b>
                        <p>
                          Edit the public profile adopters and Pawtners see.
                        </p>
                      </div>
                      <ArrowRight />
                    </Link>
                    <Link className="next" to="/events">
                      <CalendarDays />
                      <div>
                        <b>Manage events</b>
                        <p>Create, edit, and publish your events.</p>
                      </div>
                      <ArrowRight />
                    </Link>
                    <Link className="next" to={`/onboarding/${kind}`}>
                      <HeartHandshake aria-hidden="true" />
                      <div>
                        <b>Add another shelter or rescue</b>
                        <p>Set up a separate organization you also run.</p>
                      </div>
                      <ArrowRight />
                    </Link>
                  </>
                ) : hasOrg === false ? (
                  <Link className="next primary" to={`/onboarding/${kind}`}>
                    <HeartHandshake aria-hidden="true" />
                    <div>
                      <b>Complete your organization</b>
                      <p>
                        Add the details people need to understand your work.
                      </p>
                    </div>
                    <ArrowRight />
                  </Link>
                ) : null}
                <Link className="next" to="/marketplace">
                  <Search />
                  <div>
                    <b>
                      {kind === "shelter"
                        ? "See the offers your adopters can use"
                        : "View the Shelter Saver Marketplace"}
                    </b>
                    <p>
                      {kind === "shelter"
                        ? "Pawtner offers for shelter pet Guardians once you confirm an adoption."
                        : "Explore current Pawtner offers."}
                    </p>
                  </div>
                  <ArrowRight />
                </Link>
              </div>
              {kind === "shelter" && <ShelterOfferPreview />}
            </>
          )}
          <p role="status" aria-live="polite" aria-atomic="true">
            {message}
          </p>
        </div>
        {pickerLast && (
          <>
            {roleIntro}
            {roleNav}
          </>
        )}
      </section>
    </Page>
  );
}
function AdoptionCodeRoute() {
  const { session, loading, signingOut } = useAuth();
  return (
    <Page>
      <section className="section shell">
        {loading || signingOut ? (
          <p role="status">Loading your account…</p>
        ) : (
          <AdoptionCodeClaim
            key={session?.user.id ?? "anonymous"}
            signedIn={!!session}
          />
        )}
      </section>
    </Page>
  );
}
function ShelterDashboardRoute() {
  const { session } = useAuth();
  return (
    <Page>
      <section className="section shell">
        {session && (
          <ShelterDashboardPage
            key={session.user.id}
            userId={session.user.id}
          />
        )}
      </section>
    </Page>
  );
}
function ShelterReturnsRoute() {
  const { session } = useAuth();
  return (
    <Page>
      <section className="section shell">
        {session && (
          <ShelterReturnsPage key={session.user.id} userId={session.user.id} />
        )}
      </section>
    </Page>
  );
}
function BusinessReportsRoute() {
  const { session } = useAuth();
  return (
    <Page>
      <section className="section shell">
        {session && (
          <BusinessReportsPage key={session.user.id} userId={session.user.id} />
        )}
      </section>
    </Page>
  );
}
function ShelterAdoptionsRoute() {
  const { session } = useAuth();
  return (
    <Page>
      <section className="section shell">
        {session && (
          <ShelterAdoptionsPage
            key={session.user.id}
            userId={session.user.id}
          />
        )}
      </section>
    </Page>
  );
}
function StopAdoptionEmailRoute() {
  return (
    <Page>
      <section className="section shell">
        <StopAdoptionEmail />
      </section>
    </Page>
  );
}
function AdoptionInviteRoute() {
  const { session, loading, signingOut } = useAuth();
  return (
    <Page>
      <section className="section shell">
        {loading || signingOut ? (
          <p role="status">Loading your account…</p>
        ) : (
          <AdoptionInviteAccept
            key={session?.user.id ?? "anonymous"}
            email={session?.user.email ?? null}
            signedIn={!!session}
          />
        )}
      </section>
    </Page>
  );
}
function GuardianshipInvitationRoute() {
  const { session, loading, signingOut } = useAuth();
  const { hash } = useLocation();
  return (
    <Page>
      <GuardianshipInvitation
        key={session?.user.id ?? "anonymous"}
        token={invitationToken(hash)}
        signedIn={!!session}
        loading={loading || signingOut}
      />
    </Page>
  );
}
function AdministrationRoute() {
  const { session } = useAuth();
  const { roles, userId } = useActiveRole();
  // The queues below are admin-only in the database too; this keeps
  // requesters from seeing their own Store requests in an admin layout.
  const platformAdmin =
    !!session && userId === session.user.id && roles.includes("platform_admin");
  return (
    <Page>
      <AdminWorkspace
        key={session?.user.id ?? "signed-out"}
        admin={platformAdmin}
      >
        {session && (
          <AdminPetReviews key={session.user.id} userId={session.user.id}>
            {platformAdmin && verifiedApps(session).length === 0 && (
              <Notice tone="warning" role="note">
                Protect this account:{" "}
                <Link to="/account/two-step">set up two-step sign-in</Link>.
              </Notice>
            )}
            <AdminWaitingCounts />
            <AdoptionConfirmationsAdmin />
          </AdminPetReviews>
        )}
        {platformAdmin && (
          <OrganizationsAndOffersAdmin key={`orgs-${session.user.id}`} />
        )}
      </AdminWorkspace>
    </Page>
  );
}
function GuardianPetDetail() {
  const { session } = useAuth();
  const { petId } = useParams();
  return (
    <Page>
      <GuardianPetPassport
        key={String(session?.user.id) + ":" + petId}
        session={session}
        petId={petId || ""}
      />
    </Page>
  );
}
function PartnerProfileRoute() {
  const { session } = useAuth();
  return (
    <Page>
      <PartnerProfileEditor session={session} />
    </Page>
  );
}
function BusinessCatalogRoute() {
  const { session } = useAuth();
  return (
    <Page>
      {session && (
        <BusinessCatalog key={session.user.id} userId={session.user.id} />
      )}
    </Page>
  );
}
function StructuredOffersRoute() {
  const { session } = useAuth();
  return (
    <Page>
      {session && (
        <StructuredOffers key={session.user.id} userId={session.user.id} />
      )}
    </Page>
  );
}
function DocumentTitle() {
  const { pathname } = useLocation();
  useEffect(() => {
    const slug = pathname.startsWith("/learn/")
      ? pathname.slice("/learn/".length)
      : undefined;
    document.title = titleForPath(pathname, findLearnArticle(slug)?.title);
  }, [pathname]);
  return null;
}
function HomeAfterSignIn() {
  const { session, loading, recoverySession } = useAuth();
  const { activeRole } = useActiveRole();
  const navigate = useNavigate();
  useEffect(() => {
    if (loading) return;
    if (
      !initialOAuthToken ||
      session?.access_token !== initialOAuthToken ||
      recoverySession ||
      !adminSupabase
    ) {
      initialOAuthToken = null;
      takeOAuthReturn();
      return;
    }
    let current = true;
    void adminSupabase.auth.initialize().then(({ error }) => {
      if (!current) return;
      initialOAuthToken = null;
      const next = takeOAuthReturn();
      // Google and Facebook sign-ins get the same admin redirect (W-056).
      if (!error && next)
        navigate(next, { replace: true, state: signInNavigationState(next) });
    });
    return () => {
      current = false;
    };
  }, [session, loading, recoverySession, navigate]);
  return (
    <Page>
      <HomePage
        petPath={
          activeRole === "guardian"
            ? "/pets/new"
            : accountRegistrationPath("guardian")
        }
      />
    </Page>
  );
}
function SiteMapRoute() {
  const { session, signingOut } = useAuth();
  const { roles } = useActiveRole();
  const signedIn = Boolean(session) && !signingOut;
  const directoryOpen = useDirectoryOpen();
  const directOffersOpen = useDirectOffersOpen(signedIn);
  return (
    <Page>
      <SiteMapPage
        groups={visibleSiteMapGroups({
          signedIn,
          roles: signedIn ? roles : [],
          adminQaEnabled: qaEnabled,
          petDirectoryOpen: directoryOpen,
          directOffersOpen,
        })}
      />
    </Page>
  );
}
const PetDirectoryPage = lazyPage(() =>
  import("./components/pet-directory/PetDirectoryPage").then(
    (m) => m.PetDirectoryPage,
  ),
);
const BusinessDirectOffersPage = lazyPage(() =>
  import("./components/direct-offers/BusinessDirectOffersPage").then(
    (m) => m.BusinessDirectOffersPage,
  ),
);
function BusinessDirectOffersRoute() {
  const { session } = useAuth();
  return (
    <Page>
      {session && (
        <BusinessDirectOffersPage
          key={session.user.id}
          userId={session.user.id}
        />
      )}
    </Page>
  );
}
function OfferDetailRoute() {
  const { session, loading, recoverySession } = useAuth();
  return (
    <Page>
      <OfferMarketplace
        claimUserId={session?.user.id}
        authLoading={loading}
        recoverySession={recoverySession}
      />
    </Page>
  );
}
function App() {
  const { session, signingOut, signOut } = useAuth();
  const { pathname: path } = useLocation();
  // Both screens already hold the conversations, so the button would repeat them.
  const onSupportDesk =
    path.startsWith(supportDeskPath) || path.replace(/\/$/, "") === "/support";
  if (session && !signingOut && needsCode(session))
    return (
      <>
        <DocumentTitle />
        <Page>
          <TwoStepGate session={session} onSignOut={signOut} />
        </Page>
      </>
    );
  return (
    <>
      <DocumentTitle />
      <RouteFocus />
      <BackToTop />
      {supportDesk && session && !signingOut && !onSupportDesk && (
        <Suspense fallback={null}>
          <supportDesk.MemberHelp />
        </Suspense>
      )}
      <Routes>
        {supportDesk && isSupportAgent(session) && (
          <Route
            path={`${supportDeskPath}/*`}
            element={
              <Page>
                <supportDesk.AgentInbox />
              </Page>
            }
          />
        )}
        <Route path="/" element={<HomeAfterSignIn />} />
        <Route
          path="/ecosystem"
          element={
            <Page>
              <ConnectedEcosystem />
            </Page>
          }
        />
        <Route path="/rave" element={<RaveMissionPage />} />
        <Route
          path="/sevenstars"
          element={
            <Page>
              <SevenStarSheltersPage />
            </Page>
          }
        />
        <Route path="/rave-shelter" element={<Navigate to="/rave" replace />} />
        <Route path="/passport" element={<FoundationPage name="passport" />} />
        <Route path="/partners" element={<FoundationPage name="partners" />} />
        <Route
          path="/partners/:id"
          element={
            <Page>
              <PublicPartnerProfile />
            </Page>
          }
        />
        <Route
          path="/shelters"
          element={
            <Page>
              <SheltersPage foundation={publicFoundations.shelters} />
            </Page>
          }
        />
        <Route path="/lostpaws" element={<RaveMissionPage />} />
        <Route path="/about" element={<FoundationPage name="about" />} />
        <Route
          path="/terms"
          element={
            <Page>
              <TermsPage />
            </Page>
          }
        />
        <Route
          path="/data-deletion"
          element={<LegalPlaceholderPage name="data-deletion" />}
        />
        <Route
          path="/participate/:persona?"
          element={
            <Page>
              <ParticipationPages />
            </Page>
          }
        />
        <Route path="/register" element={<Register />} />
        <Route
          path="/register.html"
          element={<Navigate to={legacyRegistrationTarget} replace />}
        />
        <Route path="/login" element={<Login />} />
        <Route path="/sign-in" element={<Navigate to="/login" replace />} />
        <Route path="/sign-up" element={<Navigate to="/register" replace />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route
          path={invitationPath}
          element={<GuardianshipInvitationRoute />}
        />
        <Route
          path="/administration"
          element={
            <Protected>
              <AdministrationRoute />
            </Protected>
          }
        />
        <Route
          path="/verify/adoption/:token"
          element={
            <Page>
              <AdoptionVerificationResponder />
            </Page>
          }
        />
        <Route
          path="/dashboard"
          element={
            <Protected>
              <Dashboard />
            </Protected>
          }
        />
        <Route
          path="/account/password"
          element={
            <Protected>
              <ChangePasswordRoute />
            </Protected>
          }
        />
        <Route
          path="/account/two-step"
          element={
            <Protected>
              <TwoStepRoute />
            </Protected>
          }
        />
        <Route
          path="/admin-qa"
          element={
            <Protected>
              <Page>
                <AdminQaMode />
              </Page>
            </Protected>
          }
        />
        <Route
          path="/onboarding/:type"
          element={
            <Protected>
              <Onboard />
            </Protected>
          }
        />
        <Route
          path="/pets"
          element={
            <Page>
              <PetDirectoryPage />
            </Page>
          }
        />
        <Route
          path="/pets/new"
          element={
            <Protected>
              <Navigate to="/onboarding/guardian" />
            </Protected>
          }
        />
        <Route
          path="/pets/:petId"
          element={
            <Protected>
              <GuardianPetDetail />
            </Protected>
          }
        />
        <Route
          path="/verify/:code"
          element={
            <Page>
              <PublicShelterCardPage />
            </Page>
          }
        />
        <Route
          path="/my-card"
          element={
            <Protected>
              <Page>
                <MyCard />
              </Page>
            </Protected>
          }
        />
        <Route
          path="/pets/:petId/card"
          element={
            <Page>
              <PetShelterCardPage />
            </Page>
          }
        />
        <Route
          path="/pets/:petId/pawsport"
          element={
            <Protected>
              <Page>
                <PawsPortPage />
              </Page>
            </Protected>
          }
        />
        <Route
          path="/pets/:petId/book"
          element={
            <Protected>
              <Page>
                <PetBookPage />
              </Page>
            </Protected>
          }
        />
        <Route
          path="/pets/:petId/offers/:claimCode"
          element={
            <Protected>
              <Page>
                <ClaimPage />
              </Page>
            </Protected>
          }
        />
        <Route path="/marketplace" element={<Marketplace />} />
        <Route
          path="/store"
          element={
            <Page>
              <StorePage />
            </Page>
          }
        />
        <Route
          path="/store/cart"
          element={
            <Page>
              <CartPage />
            </Page>
          }
        />
        <Route
          path="/store/order-received"
          element={
            <Page>
              <OrderReceivedPage />
            </Page>
          }
        />
        <Route
          path="/store/:slug"
          element={
            <Page>
              <StoreProductDetail />
            </Page>
          }
        />
        <Route
          path="/learn"
          element={
            <Page>
              <LearnHub />
            </Page>
          }
        />
        <Route
          path="/learn/adoption-savings"
          element={
            <Page>
              <AdoptionSavingsCalculator />
            </Page>
          }
        />
        <Route
          path="/learn/savings-explorer"
          element={
            <Page>
              <SavingsExplorer />
            </Page>
          }
        />
        <Route
          path="/learn/:slug"
          element={
            <Page>
              <LearnArticlePage />
            </Page>
          }
        />
        <Route
          path="/faq"
          element={
            <Page>
              <FaqPage />
            </Page>
          }
        />
        <Route path="/support" element={<SupportRoute />} />
        <Route path="/events" element={<EventsRoute />} />
        <Route path="/events/:id" element={<EventDetailRoute />} />
        <Route
          path="/news/:slug?"
          element={
            <Page>
              <NewsRoute />
            </Page>
          }
        />
        <Route
          path="/royal-oak"
          element={
            <Page>
              <CommunityPage slug="royal-oak" />
            </Page>
          }
        />
        <Route
          path="/communities/royal-oak"
          element={<Navigate to="/royal-oak" replace />}
        />
        <Route
          path="/communities/:slug"
          element={
            <Page>
              <CommunityRoute />
            </Page>
          }
        />
        <Route path="/adopted" element={<AdoptionCodeRoute />} />
        <Route path="/adopted/invite" element={<AdoptionInviteRoute />} />
        <Route
          path="/adopted/stop-email"
          element={<StopAdoptionEmailRoute />}
        />
        <Route
          path="/shelter/dashboard"
          element={
            <Protected>
              <ShelterDashboardRoute />
            </Protected>
          }
        />
        <Route
          path="/shelter/returns"
          element={
            <Protected>
              <ShelterReturnsRoute />
            </Protected>
          }
        />
        <Route
          path="/business/direct-offers"
          element={
            <Protected>
              <BusinessDirectOffersRoute />
            </Protected>
          }
        />
        <Route
          path="/business/reports"
          element={
            <Protected>
              <BusinessReportsRoute />
            </Protected>
          }
        />
        <Route
          path="/shelter/adoptions"
          element={
            <Protected>
              <ShelterAdoptionsRoute />
            </Protected>
          }
        />
        <Route
          path="/royal-oak/book"
          element={
            <Page>
              <RoyalOakBookPage />
            </Page>
          }
        />
        <Route
          path="/royal-oak/animal-shelter"
          element={
            <Page>
              <RoyalOakShelterPage />
            </Page>
          }
        />
        <Route
          path="/hero-vendor"
          element={
            <Page>
              <HeroVendorProgram />
            </Page>
          }
        />
        <Route
          path="/hero-vendors"
          element={<Navigate to="/hero-vendor" replace />}
        />
        <Route path="/offers/:offerId" element={<OfferDetailRoute />} />
        <Route
          path="/offers/structured/:structuredOfferId"
          element={<OfferDetailRoute />}
        />
        <Route
          path={structuredOfferPath}
          element={
            <Protected>
              <StructuredOffersRoute />
            </Protected>
          }
        />
        <Route
          path="/partner/offers/structured"
          element={<Navigate to={structuredOfferPath} replace />}
        />
        <Route
          path="/redeem"
          element={
            <Protected>
              <Page>
                <RedemptionFlow />
              </Page>
            </Protected>
          }
        />
        <Route
          path="/redeem/:code"
          element={
            <Protected>
              <Page>
                <RedemptionFlow />
              </Page>
            </Protected>
          }
        />
        <Route
          path="/business"
          element={
            <Protected>
              <PartnerProfileRoute />
            </Protected>
          }
        />
        <Route
          path={businessCatalogPath}
          element={
            <Protected>
              <BusinessCatalogRoute />
            </Protected>
          }
        />
        <Route
          path="/directory"
          element={
            <Page>
              <PartnerDirectory />
            </Page>
          }
        />
        {/* Retired placeholder pages (issue 845). vercel.json redirects
            them too; these cover links followed inside the app. */}
        {[
          "/my-pets",
          "/savings",
          "/community",
          "/offers",
          "/locations",
          "/adoptions",
          "/transfers",
        ].map((path) => (
          <Route
            key={path}
            path={path}
            element={<Navigate to="/dashboard" replace />}
          />
        ))}
        <Route path="/rave-vendors" element={<Navigate to="/rave" replace />} />
        <Route
          path="/shelter-report-card"
          element={
            <Page>
              <ShelterReportCardPage />
            </Page>
          }
        />
        <Route
          path="/sheltercard"
          element={
            <Page>
              <ShelterCardPage />
            </Page>
          }
        />
        <Route
          path="/how-it-works"
          element={
            <Page>
              <HowItWorksPage />
            </Page>
          }
        />
        <Route
          path="/impact"
          element={
            <Page>
              <ImpactPage />
            </Page>
          }
        />
        <Route
          path="/lost-and-found"
          element={
            <Page>
              <LostFoundPage />
            </Page>
          }
        />
        <Route
          path="/care-network"
          element={
            <Page>
              <CareNetworkPage />
            </Page>
          }
        />
        <Route
          path="/press"
          element={
            <Page>
              <PressPage />
            </Page>
          }
        />
        <Route
          path="/accessibility"
          element={
            <Page>
              <AccessibilityPage />
            </Page>
          }
        />
        <Route
          path="/give"
          element={
            <Page>
              <GivePage />
            </Page>
          }
        />
        <Route path={siteMapPath} element={<SiteMapRoute />} />
        <Route
          path="/contact"
          element={
            <Page>
              <ContactPage />
            </Page>
          }
        />
        <Route
          path="*"
          element={
            <Page>
              <NotFoundPage />
            </Page>
          }
        />
      </Routes>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
