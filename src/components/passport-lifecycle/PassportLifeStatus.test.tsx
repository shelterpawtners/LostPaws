import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type {
  DeathReport,
  PassportLifecycle,
} from "../../lib/passport-lifecycle";
import { PassportLifeStatus } from "./PassportLifeStatus";

vi.mock("../../lib/supabase", () => ({ supabase: null }));

const data: PassportLifecycle = {
  pet: { life_status: "living", record_status: "active", status_revision: 0 },
  guardian: {
    id: "guardianship-1",
    guardian_id: "guardian-1",
    relationship: "primary",
    started_at: "2026-01-01T00:00:00Z",
  },
  coGuardians: [],
  invitations: [],
  report: undefined,
  transition: null,
  adoption: null,
  evidence: [],
};

const pendingReport: DeathReport = {
  id: "report-1",
  pet_id: "pet-1",
  death_date: "2026-02-01",
  reported_at: "2026-02-02T00:00:00Z",
  review_status: "pending",
  verified_at: null,
  guardian_note: null,
};

function renderStatus(overrides: Partial<PassportLifecycle> = {}) {
  return renderToStaticMarkup(
    <PassportLifeStatus
      data={{ ...data, ...overrides }}
      petId="pet-1"
      reload={vi.fn()}
      refreshing={false}
    />,
  );
}

describe("PassportLifeStatus", () => {
  it("offers to record a death for the primary Guardian of an active, living pet", () => {
    expect(renderStatus()).toContain("Submit death report");
  });

  it.each(["archived", "withdrawn"] as const)(
    "hides the reporting form for a %s pet profile",
    (record_status) => {
      const markup = renderStatus({ pet: { ...data.pet, record_status } });

      expect(markup).toContain("No death report is on this pet profile.");
      expect(markup).not.toContain("Submit death report");
    },
  );

  it("shows a pending report to both Guardians with withdrawal available to the primary Guardian", () => {
    const reported: Partial<PassportLifecycle> = {
      pet: { ...data.pet, life_status: "deceased" },
      report: pendingReport,
    };

    const primary = renderStatus(reported);
    const coGuardian = renderStatus({
      ...reported,
      guardian: { ...data.guardian, relationship: "co_guardian" },
    });

    expect(primary).toContain("awaiting review");
    expect(primary).toContain("Withdraw report");
    expect(primary).not.toContain("Submit death report");
    expect(coGuardian).toContain("awaiting review");
    expect(coGuardian).not.toContain("Withdraw report");
    expect(coGuardian).not.toContain("Submit death report");
  });
});
