import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { WorkspaceShell } from "../workspace";

const pages = [
  { id: "dashboard", label: "Dashboard", to: "/shelter/dashboard" },
  { id: "pets", label: "Pets", to: "/shelter/adoptions" },
  { id: "returns", label: "Returns and rehoming", to: "/shelter/returns" },
];

/** The shelter staff menu, shared by every shelter page (issue 607). */
export function ShelterWorkspace({
  current,
  onCurrent,
  children,
}: {
  current: "dashboard" | "pets" | "returns";
  /** Choosing the page already shown, such as leaving an open record. */
  onCurrent?: () => void;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <WorkspaceShell
      label="Shelter pages"
      items={pages}
      current={current}
      onSelect={(id) => {
        if (id === current) return onCurrent?.();
        const page = pages.find((p) => p.id === id);
        if (page) void navigate(page.to);
      }}
    >
      {children}
    </WorkspaceShell>
  );
}
