import type { ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { WorkspaceShell } from "../workspace";
import { PartnersWorkspace } from "./PartnersWorkspace";

const pages = [
  { id: "queues", label: "Work queues" },
  { id: "partners", label: "Partners" },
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
  const page =
    admin && params.get("page") === "partners" ? "partners" : "queues";
  return (
    <WorkspaceShell
      label="Administration pages"
      items={pages}
      current={page}
      menu={admin}
      onSelect={(id) => setParams(id === "queues" ? {} : { page: id })}
    >
      {page === "partners" ? <PartnersWorkspace /> : children}
    </WorkspaceShell>
  );
}
