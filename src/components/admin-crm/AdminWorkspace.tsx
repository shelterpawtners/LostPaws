import type { ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { WorkspaceShell } from "../workspace";
import { OffersWorkspace } from "./OffersWorkspace";
import { PartnersWorkspace } from "./PartnersWorkspace";
import { TransactionsWorkspace } from "./TransactionsWorkspace";

const pages = [
  { id: "queues", label: "Work queues" },
  { id: "partners", label: "Partners" },
  { id: "offers", label: "Offers" },
  { id: "transactions", label: "Transactions" },
];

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
  const asked = pages.find((p) => p.id === params.get("page"))?.id;
  const page = (admin && asked) || "queues";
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
      ) : (
        children
      )}
    </WorkspaceShell>
  );
}
