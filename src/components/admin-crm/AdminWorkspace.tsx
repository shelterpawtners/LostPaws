import type { ReactNode } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { GiveBackSettlementReport } from "../giving/GiveBackSettlementReport";
import { ClaimReviewAdmin } from "../requests/ClaimReviewAdmin";
import { OrganizationAccessRequests } from "../requests/OrganizationAccessRequests";
import { SupportRequests } from "../requests/OrganizationsAndOffersAdmin";
import { StoreRequestsAdmin } from "../requests/StoreRequestsAdmin";
import { WorkspaceShell } from "../workspace";
import "./admin-crm.css";
import { AdoptionsWorkspace } from "./AdoptionsWorkspace";
import { OffersWorkspace } from "./OffersWorkspace";
import { PartnersWorkspace } from "./PartnersWorkspace";
import { SaversWorkspace } from "./SaversWorkspace";
import { TransactionsWorkspace } from "./TransactionsWorkspace";

const pages = [
  { id: "queues", label: "Work queues" },
  { id: "partners", label: "Partners" },
  { id: "offers", label: "Offers" },
  { id: "transactions", label: "Transactions" },
  { id: "adoptions", label: "Adoptions" },
  { id: "savers", label: "Shelter Savers" },
  { id: "claims", label: "Claims" },
  { id: "access", label: "Access" },
  { id: "store", label: "Store" },
  { id: "support", label: "Support" },
  { id: "reports", label: "Reports" },
];

/** Links saved while these tools were sections of the work queues page. */
const oldAnchors: Record<string, string> = {
  "#claim-review": "claims",
  "#access-requests-admin": "access",
  "#store-requests": "store",
  "#admin-support": "support",
  "#give-back-report": "reports",
};

const tools: Record<string, { title: string; body: ReactNode }> = {
  claims: { title: "Claims", body: <ClaimReviewAdmin /> },
  access: {
    title: "Access",
    body: <OrganizationAccessRequests scope="admin" />,
  },
  store: { title: "Store", body: <StoreRequestsAdmin /> },
  support: { title: "Support", body: <SupportRequests /> },
  reports: { title: "Reports", body: <GiveBackSettlementReport /> },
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
      ) : page === "adoptions" ? (
        <AdoptionsWorkspace />
      ) : page === "savers" ? (
        <SaversWorkspace />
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
