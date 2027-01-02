import type { ReactNode } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { GiveBackSettlementReport } from "../giving/GiveBackSettlementReport";
import { ClaimReviewAdmin } from "../requests/ClaimReviewAdmin";
import { OrganizationAccessRequests } from "../requests/OrganizationAccessRequests";
import { StoreRequestsAdmin } from "../requests/StoreRequestsAdmin";
import { StoreOrdersAdmin } from "../store/StoreOrdersAdmin";
import { storeCheckoutEnabled } from "../../lib/store-cart";
import { WorkspaceShell } from "../workspace";
import { AdminReportQueue } from "../business-reports/AdminReportQueue";
import { createBusinessReportsApi } from "../business-reports/api";
import { PetMoves } from "../pet-transfers/PetMoves";
import { supabase } from "../../lib/supabase";
import "./admin-crm.css";
import { AdoptionsWorkspace } from "./AdoptionsWorkspace";
import { GuardianLeads } from "./leads/GuardianLeads";
import { OffersWorkspace } from "./OffersWorkspace";
import { PartnersWorkspace } from "./PartnersWorkspace";
import { PetsWorkspace } from "./pets/PetsWorkspace";
import { RecipientsWorkspace } from "./recipients/RecipientsWorkspace";
import { SaversWorkspace } from "./SaversWorkspace";
import { SignupsWorkspace } from "./signups/SignupsWorkspace";
import { SupportWorkspace } from "./support/SupportWorkspace";
import { TransactionsWorkspace } from "./TransactionsWorkspace";

const pages = [
  { id: "queues", label: "Work queues" },
  { id: "partners", label: "Partners" },
  { id: "offers", label: "Offers" },
  { id: "transactions", label: "Transactions" },
  { id: "pets", label: "Pets" },
  { id: "adoptions", label: "Adoptions" },
  { id: "leads", label: "Guardian leads" },
  { id: "moves", label: "Returns and rehoming" },
  { id: "savers", label: "Shelter Savers" },
  { id: "signups", label: "Sign-ups" },
  { id: "recipients", label: "Pledge recipients" },
  { id: "claims", label: "Claims" },
  { id: "access", label: "Access" },
  { id: "store", label: "Store" },
  { id: "support", label: "Support" },
  { id: "reports", label: "Reports" },
  { id: "disputes", label: "Report disputes" },
];

/** Links saved while these tools were sections of the work queues page. */
const oldAnchors: Record<string, string> = {
  "#claim-review": "claims",
  "#access-requests-admin": "access",
  "#store-requests": "store",
  "#admin-support": "support",
  "#give-back-report": "reports",
};

const reportsApi = supabase ? createBusinessReportsApi(supabase) : null;

const tools: Record<string, { title: string; body: ReactNode }> = {
  claims: { title: "Claims", body: <ClaimReviewAdmin /> },
  access: {
    title: "Access",
    body: <OrganizationAccessRequests scope="admin" />,
  },
  store: {
    title: "Store",
    body: (
      <>
        {storeCheckoutEnabled && <StoreOrdersAdmin />}
        <StoreRequestsAdmin />
      </>
    ),
  },
  reports: { title: "Reports", body: <GiveBackSettlementReport /> },
  moves: { title: "Returns and rehoming", body: <PetMoves /> },
  disputes: {
    title: "Report disputes",
    body: reportsApi && <AdminReportQueue api={reportsApi} />,
  },
};

/**
 * The founder's menu. The queues are the page Administration always had and
 * stay the arrival view, so their in-page links keep working.
 */
export function AdminWorkspace({
  admin,
  children,
}: {
  admin: boolean;
  children: ReactNode;
}) {
  const [params, setParams] = useSearchParams();
  const { hash } = useLocation();
  const asked =
    pages.find((p) => p.id === params.get("page"))?.id ?? oldAnchors[hash];
  const page = (admin && asked) || "queues";
  const tool = tools[page];
  return (
    <WorkspaceShell
      label="Administration pages"
      items={pages}
      current={page}
      menu={admin}
      onSelect={(id) => setParams(id === "queues" ? {} : { page: id })}
    >
      {page === "partners" ? (
        <PartnersWorkspace />
      ) : page === "offers" ? (
        <OffersWorkspace />
      ) : page === "transactions" ? (
        <TransactionsWorkspace />
      ) : page === "pets" ? (
        <PetsWorkspace />
      ) : page === "adoptions" ? (
        <AdoptionsWorkspace />
      ) : page === "support" ? (
        <SupportWorkspace />
      ) : page === "savers" ? (
        <SaversWorkspace />
      ) : page === "leads" ? (
        <GuardianLeads />
      ) : page === "signups" ? (
        <SignupsWorkspace />
      ) : page === "recipients" ? (
        <RecipientsWorkspace />
      ) : tool ? (
        <div className="section adminTool">
          <h1 className="workspacePageTitle">{tool.title}</h1>
          {tool.body}
        </div>
      ) : (
        children
      )}
    </WorkspaceShell>
  );
}
