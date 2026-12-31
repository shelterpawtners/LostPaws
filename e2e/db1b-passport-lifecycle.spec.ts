import { expect, test, type Page, type Route } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type {
  AdoptionEvidence,
  CreatedInvitation,
  DeathReport,
  LifecycleRpcArgs,
  OpenInvitation,
} from "../src/lib/passport-lifecycle";
import { invitationReturn } from "../src/lib/guardianship-invitation-link";
import { APP_ORIGIN } from "./helpers/intercepted-backend";
import {
  blocked,
  blockEverythingElse,
  json,
  mockBackend,
  requireInterceptedConfig,
  resetBlocked,
  userId,
  type Handler,
} from "./helpers/intercepted-harness";
import {
  applySitePolicy,
  expectImageLoads,
} from "./helpers/site-content-policy";

const petId = "30000000-0000-4000-8000-000000000311";
const guardianId = "31000000-0000-4000-8000-000000000311";
const coGuardianId = "32000000-0000-4000-8000-000000000311";
const inviteId = "33000000-0000-4000-8000-000000000311";
const reportId = "34000000-0000-4000-8000-000000000311";
const evidenceId = "35000000-0000-4000-8000-000000000311";
const token = "ab".repeat(32);
const now = "2026-01-08T17:00:00Z";
const expires = "2099-01-22T17:00:00Z";
const invitePath = invitationReturn(token);
const petPath = `/pets/${petId}`;
const pastDate = "2026-01-03";
const pet = {
  id: petId,
  name: "Clover",
  species: "Dog",
  breed: null,
  birth_date: "2020-01-01",
  altered_status: "unknown",
  adopted_self_reported: null,
  weight_minor: null,
  weight_unit: null,
};
const pendingReport: DeathReport = {
  id: reportId,
  pet_id: petId,
  death_date: pastDate,
  reported_at: now,
  verified_at: null,
  review_status: "pending",
  guardian_note: "Date confirmed by the Guardian.",
};
const pendingEvidence: AdoptionEvidence = {
  id: evidenceId,
  pet_id: petId,
  shelter_name: "County Shelter",
  evidence_kind: "adoption_contract",
  claimed_adoption_date: "2025-01-02",
  evidence_path: `${userId}/fixture.pdf`,
  guardian_note: null,
  review_note: null,
  review_status: "pending",
  created_at: now,
};

type State = {
  role: "primary" | "co_guardian" | "none";
  admin: boolean;
  hasCoGuardian: boolean;
  invites: OpenInvitation[];
  reports: DeathReport[];
  evidence: AdoptionEvidence[];
  adoption: { shelter_name: string; adoption_date: string } | null;
  record: "active" | "archived" | "withdrawn";
  revision: number;
};

function fixture(overrides: Partial<State> = {}): State {
  return {
    role: "primary",
    admin: false,
    hasCoGuardian: false,
    invites: [],
    reports: [],
    evidence: [],
    adoption: null,
    record: "active",
    revision: 0,
    ...overrides,
  };
}

async function install(
  page: Page,
  state: State,
  handler: Handler = async () => false,
  signIn = false,
) {
  await mockBackend(
    page,
    async (route, path, method) => {
      if (await handler(route, path, method)) return true;
      if (
        state.role === "none" &&
        method === "POST" &&
        path.endsWith("/rpc/guardian_activity_feed")
      ) {
        expect(route.request().postDataJSON()).toEqual({ p_limit: 25 });
        await json(route, []);
        return true;
      }
      if (method !== "GET") return false;
      const url = new URL(route.request().url());
      if (path.endsWith("/user_roles")) {
        await json(
          route,
          state.admin
            ? [{ role_code: "platform_admin" }]
            : [{ role_code: "guardian" }].filter(
                () => !url.searchParams.has("role_code"),
              ),
        );
      } else if (state.role === "none" && path.endsWith("/donation_intents")) {
        expect(url.searchParams.get("guardian_id")).toBe("eq." + userId);
        await json(route, []);
      } else if (path.endsWith("/organization_memberships")) {
        await json(route, []);
      } else if (path.endsWith("/guardianships")) {
        const base =
          state.role === "none"
            ? []
            : [
                {
                  id: guardianId,
                  guardian_id: userId,
                  relationship: state.role,
                  started_at: now,
                },
              ];
        if ((url.searchParams.get("select") ?? "").includes("pets(")) {
          await json(
            route,
            base.map((row) => ({
              relationship: row.relationship,
              pets: { ...pet, record_status: state.record },
            })),
          );
        } else {
          await json(
            route,
            state.hasCoGuardian
              ? [
                  ...base,
                  {
                    id: coGuardianId,
                    guardian_id: "40000000-0000-4000-8000-000000000311",
                    relationship: "co_guardian",
                    started_at: now,
                  },
                ]
              : base,
          );
        }
      } else if (path.endsWith("/pets")) {
        await json(route, {
          record_status: state.record,
          status_revision: state.revision,
          life_status: state.reports.length ? "deceased" : "living",
        });
      } else if (path.endsWith("/guardianship_invitations")) {
        await json(route, state.invites);
      } else if (path.endsWith("/pet_death_records")) {
        expect(url.searchParams.get("review_status")).toBe(
          url.searchParams.has("pet_id")
            ? "in.(pending,verified)"
            : "eq.pending",
        );
        await json(route, state.reports);
      } else if (path.endsWith("/pet_compassionate_transitions")) {
        expect(url.searchParams.get("guardian_id")).toBe(`eq.${userId}`);
        expect(url.searchParams.get("death_record_id")).toBe(`eq.${reportId}`);
        await json(route, [{ starts_on: pastDate, ends_on: "2027-01-03" }]);
      } else if (path.endsWith("/pet_adoption_records")) {
        await json(route, state.adoption ? [state.adoption] : []);
      } else if (path.endsWith("/adoption_evidence_reviews")) {
        await json(route, state.evidence);
      } else return false;
      return true;
    },
    { mockPasswordSignIn: signIn },
  );
}

async function openPassport(page: Page) {
  await page.goto(petPath);
  await page
    .getByText("Manage guardianship and records", { exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Guardianship", exact: true }),
  ).toBeVisible();
}

function rpc(route: Route, name: string) {
  return new URL(route.request().url()).pathname.endsWith(`/rpc/${name}`);
}

test.beforeEach(requireInterceptedConfig);
test.beforeEach(async ({ page, baseURL }) => {
  expect(baseURL).toBe(APP_ORIGIN);
  resetBlocked();
  await blockEverythingElse(page);
});
test.afterEach(() => expect(blocked).toEqual([]));

test("primary creates and copies a share link, transfers by invitation, revokes and removes", async ({
  page,
  context,
}) => {
  const state = fixture({ hasCoGuardian: true });
  let creations = 0;
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await install(page, state, async (route) => {
    if (rpc(route, "create_guardianship_invitation")) {
      const args = route
        .request()
        .postDataJSON() as LifecycleRpcArgs<"create_guardianship_invitation">;
      expect(args.p_pet_id).toBe(petId);
      expect(args.p_invitation_kind).toBe(
        creations === 0 ? "co_guardian" : "primary_transfer",
      );
      const id = creations++ === 0 ? inviteId : reportId;
      const kind = args.p_invitation_kind as OpenInvitation["invitation_kind"];
      state.invites.push({
        id,
        invitation_kind: kind,
        expires_at: expires,
        created_at: now,
      });
      await json(route, [
        {
          invitation_id: id,
          invitation_token: token,
          expires_at: expires,
        } satisfies CreatedInvitation,
      ]);
    } else if (rpc(route, "revoke_guardianship_invitation")) {
      expect(route.request().postDataJSON()).toEqual({
        p_invitation_id: reportId,
      });
      state.invites = state.invites.filter((invite) => invite.id !== reportId);
      await json(route, [{ invitation_status: "revoked", changed: true }]);
    } else if (rpc(route, "end_guardianship")) {
      expect(route.request().postDataJSON()).toEqual({
        p_guardianship_id: coGuardianId,
      });
      state.hasCoGuardian = false;
      await json(route, [{ guardianship_status: "ended", changed: true }]);
    } else return false;
    return true;
  });

  await page.setViewportSize({ width: 390, height: 820 });
  await openPassport(page);
  const panel = page.getByRole("region", { name: "Guardianship", exact: true });
  const invite = panel.getByRole("button", { name: "Invite a co-Guardian" });
  await invite.focus();
  await invite.press("Enter");
  await expect(panel.getByLabel("Co-Guardian invitation link")).toHaveValue(
    APP_ORIGIN + invitePath,
  );
  await panel.getByRole("button", { name: "Copy invitation link" }).click();
  await expect(
    panel.getByRole("status").filter({ hasText: "Invitation link copied." }),
  ).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    APP_ORIGIN + invitePath,
  );
  await expect(
    panel.locator(`time[datetime="${expires}"]`).first(),
  ).toBeVisible();

  const transfer = panel.getByText("Transfer primary guardianship", {
    exact: true,
  });
  await transfer.focus();
  await transfer.press("Enter");
  await panel.getByRole("button", { name: "Create transfer link" }).click();
  await expect(panel.getByLabel("Transfer invitation link")).toBeVisible();
  const transferRow = panel
    .getByRole("listitem")
    .filter({ hasText: "Transfer invitation" });
  await transferRow.getByText("Revoke invitation", { exact: true }).click();
  await transferRow.getByRole("button", { name: "Confirm revoke" }).click();
  await expect(transferRow).toHaveCount(0);
  await expect(panel.getByLabel("Transfer invitation link")).toHaveCount(0);
  await panel.getByText("Remove co-Guardian", { exact: true }).click();
  await panel.getByRole("button", { name: "Confirm removal" }).click();
  await expect(panel.getByText("No active co-Guardians.")).toBeVisible();

  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({ width, height: 820 });
    await panel.evaluate((el) => {
      window.scrollTo({
        top: el.getBoundingClientRect().top + window.scrollY - 96,
        behavior: "instant",
      });
    });
    await page.screenshot({
      path: test.info().outputPath("guardianship-" + width + ".png"),
      animations: "disabled",
    });
    expect(await panel.evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(
      await panel.evaluate((el) => el.clientWidth),
    );
  }
  const audit = await new AxeBuilder({ page })
    .include(".passportLifecycle")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(audit.violations).toEqual([]);
});

test("invitation survives password sign-in, previews and accepts a transfer", async ({
  page,
}) => {
  let previews = 0;
  await install(
    page,
    fixture(),
    async (route) => {
      if (rpc(route, "guardianship_invitation_by_token")) {
        previews++;
        expect(route.request().postDataJSON()).toEqual({ p_token: token });
        await json(route, [
          {
            invitation_kind: "primary_transfer",
            pet_name: pet.name,
            pet_species: "Dog",
            expires_at: expires,
          },
        ]);
      } else if (rpc(route, "accept_guardianship_invitation")) {
        expect(route.request().postDataJSON()).toEqual({ p_token: token });
        await json(route, [
          {
            result: "accepted",
            pet_id: petId,
            relationship: "primary",
            guardianship_id: guardianId,
          },
        ]);
      } else return false;
      return true;
    },
    true,
  );
  await page.goto(invitePath);
  await expect(page.getByText(pet.name, { exact: true })).toHaveCount(0);
  expect(previews).toBe(0);
  await page.getByRole("link", { name: "Sign in to see invitation" }).click();
  expect(new URL(page.url()).search).not.toContain(token);
  await page.getByLabel("Email address").fill("recipient@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("fixture-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: pet.name })).toBeVisible();
  await page.getByRole("button", { name: "Accept invitation" }).click();
  await expect(
    page.getByRole("heading", { name: "Invitation accepted." }),
  ).toBeFocused();
  await page.getByRole("link", { name: "Open pet profile" }).click();
  await expect(page).toHaveURL(APP_ORIGIN + petPath);
});

test("invitation can be declined after a self-accept refusal, and an unavailable link gives no pet details", async ({
  page,
}) => {
  let open = true;
  let races = false;
  await install(page, fixture(), async (route) => {
    if (rpc(route, "guardianship_invitation_by_token")) {
      await json(
        route,
        open
          ? [
              {
                invitation_kind: "co_guardian",
                pet_name: pet.name,
                pet_species: "Dog",
                expires_at: expires,
              },
            ]
          : [],
      );
    } else if (rpc(route, "accept_guardianship_invitation")) {
      if (races) await json(route, [{ result: "unavailable", pet_id: null }]);
      else
        await json(
          route,
          { code: "23514", message: "You cannot accept your own invitation" },
          400,
        );
    } else if (rpc(route, "decline_guardianship_invitation")) {
      open = false;
      await json(route, "declined");
    } else return false;
    return true;
  });
  await page.goto(invitePath);
  await page.getByRole("button", { name: "Accept invitation" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "You cannot accept your own invitation",
  );
  await page.getByRole("button", { name: "Decline invitation" }).click();
  await expect(
    page.getByRole("heading", { name: "Invitation declined." }),
  ).toBeFocused();
  await page.reload();
  await expect(
    page.getByText("This invitation is unavailable.", { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: pet.name })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Accept invitation" }),
  ).toHaveCount(0);

  open = true;
  races = true;
  await page.reload();
  await page.getByRole("button", { name: "Accept invitation" }).click();
  await expect(
    page.getByRole("heading", { name: /This invitation is unavailable/ }),
  ).toBeFocused();
  await expect(page.getByRole("heading", { name: pet.name })).toHaveCount(0);
});

test("co-Guardian acceptance and existing access both open the pet profile", async ({
  page,
}) => {
  const state = fixture({ role: "none" });
  await install(page, state, async (route) => {
    if (rpc(route, "guardianship_invitation_by_token")) {
      await json(route, [
        {
          invitation_kind: "co_guardian",
          pet_name: pet.name,
          pet_species: "Dog",
          expires_at: expires,
        },
      ]);
    } else if (rpc(route, "accept_guardianship_invitation")) {
      const result = state.role === "none" ? "accepted" : "already_guardian";
      state.role = "co_guardian";
      await json(route, [
        {
          result,
          pet_id: petId,
          relationship: "co_guardian",
          guardianship_id: guardianId,
        },
      ]);
    } else return false;
    return true;
  });
  for (const outcome of [
    "Invitation accepted.",
    "You already have access to this pet profile.",
  ]) {
    await page.goto(invitePath);
    await page.getByRole("button", { name: "Accept invitation" }).click();
    await expect(page.getByRole("heading", { name: outcome })).toBeFocused();
    await page.getByRole("link", { name: "Open pet profile" }).click();
    await expect(
      page.getByRole("heading", { name: pet.name, exact: true }),
    ).toBeVisible();
  }
});

test("co-Guardian can view a verified report and leave, with primary-only actions absent", async ({
  page,
}) => {
  const state = fixture({
    role: "co_guardian",
    reports: [
      { ...pendingReport, verified_at: now, review_status: "verified" },
    ],
  });
  await install(page, state, async (route) => {
    if (!rpc(route, "end_guardianship")) return false;
    expect(route.request().postDataJSON()).toEqual({
      p_guardianship_id: guardianId,
    });
    state.role = "none";
    await json(route, [{ guardianship_status: "ended", changed: true }]);
    return true;
  });
  await openPassport(page);
  await expect(
    page.getByText("COPY REVIEW · Verified", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Invite a co-Guardian" }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Report a pet’s death", { exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText("Withdraw report", { exact: true })).toHaveCount(
    0,
  );
  await expect(
    page.getByText("Submit adoption evidence", { exact: true }),
  ).toHaveCount(0);
  await page.getByText("Leave as co-Guardian", { exact: true }).click();
  await page.getByRole("button", { name: "Confirm leave" }).click();
  await expect(page).toHaveURL(APP_ORIGIN + "/dashboard#guardian-pets");
  await expect(
    page.getByText("You left the guardianship.", { exact: true }),
  ).toBeVisible();
});

test("primary can report and withdraw with distinct dates and informational transition", async ({
  page,
}) => {
  const state = fixture();
  let reports = 0;
  await install(page, state, async (route) => {
    if (rpc(route, "report_pet_death")) {
      const args = route
        .request()
        .postDataJSON() as LifecycleRpcArgs<"report_pet_death">;
      expect(args.p_pet_id).toBe(petId);
      if (++reports === 1) {
        expect(args.p_death_date).toBe("2019-01-01");
        await json(
          route,
          {
            code: "22023",
            message: "The date of death is before the pet's birth date",
          },
          400,
        );
      } else {
        expect(args.p_death_date).toBe(pastDate);
        state.reports = [pendingReport];
        await json(route, [
          {
            death_record_id: reportId,
            review_status: "pending",
            life_status: "deceased",
            status_revision: 1,
            changed: true,
          },
        ]);
      }
    } else if (rpc(route, "withdraw_pet_death_report")) {
      expect(route.request().postDataJSON()).toEqual({
        p_death_record_id: reportId,
      });
      state.reports = [];
      await json(route, [
        {
          review_status: "withdrawn",
          life_status: "living",
          status_revision: 2,
          changed: true,
        },
      ]);
    } else return false;
    return true;
  });
  await openPassport(page);
  const life = page.getByRole("region", { name: /Life status/ });
  await life.getByText("Report a pet’s death", { exact: false }).click();
  const date = life.getByLabel("Date of death", { exact: true });
  await date.fill("2019-01-01");
  await life.getByRole("button", { name: /Submit death report/ }).click();
  await expect(life.getByRole("alert")).toHaveText(
    "The date of death is before the pet's birth date",
  );
  await expect(date).toHaveValue("2019-01-01");
  await date.fill(pastDate);
  await life.getByRole("button", { name: /Submit death report/ }).click();
  await expect(life.getByText(/Reported · awaiting review/)).toBeVisible();
  await expect(life.locator(`time[datetime="${pastDate}"]`)).toHaveCount(2);
  await expect(life.locator(`time[datetime="${now}"]`)).toBeVisible();
  await expect(life.locator(`time[datetime="2027-01-03"]`)).toBeVisible();
  await expect(life.getByText(/for information only/)).toBeVisible();
  await expect(page.getByText(/transfer is unavailable/)).toBeVisible();
  await life.getByText(/Withdraw report/).click();
  await life.getByRole("button", { name: /Confirm withdrawal/ }).click();
  await expect(life.getByText("Report withdrawn.")).toBeVisible();
  await expect(life.getByText(/Compassionate transition/)).toHaveCount(0);
  await expect(life.getByText(/Report a pet’s death/)).toBeVisible();
});

test("primary asks the shelter to take the pet back, once", async ({
  page,
}) => {
  const moves: Record<string, unknown>[] = [];
  const starts: unknown[] = [];
  await install(page, fixture(), async (route) => {
    if (rpc(route, "list_pet_moves")) await json(route, moves);
    else if (rpc(route, "start_pet_move")) {
      starts.push(route.request().postDataJSON());
      moves.push({
        move_id: reportId,
        pet_id: petId,
        pet_name: "Pepper",
        move_kind: "return",
        move_status: "requested",
        started_side: "guardian",
        shelter_name: "Synthetic Shelter",
        reason: "Moving abroad",
        new_guardian_name: null,
        new_guardian_email: null,
        requested_at: now,
        decided_at: null,
        can_confirm: false,
        can_close: true,
        can_review: false,
      });
      await json(route, []);
    } else return false;
    return true;
  });
  await page.setViewportSize({ width: 390, height: 820 });
  await openPassport(page);
  const section = page.getByRole("region", { name: "Return or rehome" });
  await section
    .getByRole("button", { name: "Start a return or rehome" })
    .click();
  await section.getByRole("button", { name: "Ask the shelter" }).click();
  await expect(section.getByRole("alert")).toHaveText("Add a short reason.");
  await section.getByLabel("Reason").fill("Moving abroad");
  await section.getByRole("button", { name: "Ask the shelter" }).click();
  await expect(section.getByText("Waiting for the shelter")).toBeVisible();
  await expect(
    section.getByRole("button", { name: "Start a return or rehome" }),
  ).toHaveCount(0);
  await expect(
    section.getByRole("button", { name: "Cancel move" }),
  ).toBeVisible();
  expect(starts).toEqual([
    {
      p_pet_id: petId,
      p_move_kind: "return",
      p_reason: "Moving abroad",
      p_new_guardian: null,
    },
  ]);
});

test("primary archives behind a confirm, the dashboard hides the pet, and restore brings it back", async ({
  page,
}) => {
  const state = fixture();
  const calls: unknown[] = [];
  await install(page, state, async (route) => {
    if (!rpc(route, "set_pet_record_status")) return false;
    const args = route
      .request()
      .postDataJSON() as LifecycleRpcArgs<"set_pet_record_status">;
    calls.push(args);
    state.record = args.p_action === "archive" ? "archived" : "active";
    state.revision++;
    await json(route, [
      {
        record_status: state.record,
        status_revision: state.revision,
        changed: true,
      },
    ]);
    return true;
  });
  await page.setViewportSize({ width: 390, height: 820 });
  await openPassport(page);
  const record = page.getByRole("region", { name: "Pet record" });
  await expect(
    record.getByText("This pet shows on your dashboard."),
  ).toBeVisible();
  const archive = record.getByText("Archive this pet", { exact: true });
  await archive.focus();
  await archive.press("Enter");
  await record.getByRole("button", { name: "Cancel" }).press("Enter");
  await expect(archive).toBeFocused();
  expect(calls).toEqual([]);
  await archive.press("Enter");
  await record.getByRole("button", { name: "Confirm archive" }).press("Enter");
  await expect(
    record.getByText("Pet archived. It no longer shows on your dashboard."),
  ).toBeVisible();
  await expect(record.getByText(/This pet is archived/)).toBeVisible();
  expect(calls).toEqual([
    { p_pet_id: petId, p_action: "archive", p_expected_revision: 0 },
  ]);
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({ width, height: 820 });
    await record.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: test.info().outputPath("pet-archived-" + width + ".png"),
      animations: "disabled",
    });
    expect(await record.evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(
      await record.evaluate((el) => el.clientWidth),
    );
  }
  const audit = await new AxeBuilder({ page })
    .include(".passportLifecycle")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(audit.violations).toEqual([]);

  await record.getByRole("link", { name: "Go to your dashboard" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("link", { name: /Clover/ })).toHaveCount(0);

  await page.goto(petPath);
  await page
    .getByText("Manage guardianship and records", { exact: true })
    .click();
  await page
    .getByRole("region", { name: "Pet record" })
    .getByRole("button", { name: "Restore this pet" })
    .click();
  await expect(
    page.getByText("Pet restored. It shows on your dashboard again."),
  ).toBeVisible();
  expect(calls.at(-1)).toEqual({
    p_pet_id: petId,
    p_action: "restore",
    p_expected_revision: 1,
  });
  await page.goto("/dashboard");
  await expect(
    page.getByRole("link", { name: /Clover/ }).first(),
  ).toBeVisible();
});

test("co-Guardian sees the archive state without archive controls", async ({
  page,
}) => {
  await install(page, fixture({ role: "co_guardian" }));
  await openPassport(page);
  const record = page.getByRole("region", { name: "Pet record" });
  await expect(
    record.getByText(
      "Only the primary Guardian can archive or restore this pet.",
    ),
  ).toBeVisible();
  await expect(record.getByText("Archive this pet")).toHaveCount(0);
});

test("evidence upload validates files and reuses the private upload after a stale submission", async ({
  page,
}) => {
  const state = fixture();
  let uploads = 0;
  let submissions = 0;
  let objectPath = "";
  await install(page, state, async (route, path, method) => {
    if (
      method === "POST" &&
      path.startsWith("/storage/v1/object/adoption-evidence/")
    ) {
      objectPath = path.split("/adoption-evidence/")[1];
      expect(objectPath).toMatch(new RegExp(`^${userId}/[0-9a-f-]+\\.pdf$`));
      expect(route.request().headers()["x-upsert"]).toBe("false");
      uploads++;
      await json(route, { Key: `adoption-evidence/${objectPath}` });
    } else if (rpc(route, "submit_adoption_evidence")) {
      const args = route
        .request()
        .postDataJSON() as LifecycleRpcArgs<"submit_adoption_evidence">;
      expect(args).toEqual({
        p_pet_id: petId,
        p_shelter_name: "County Shelter",
        p_evidence_kind: "adoption_contract",
        p_evidence_path: objectPath,
        p_note: "From the adoption day.",
      });
      if (++submissions === 1)
        await json(route, { code: "40001", message: "stale" }, 409);
      else {
        state.evidence = [pendingEvidence];
        await json(route, [
          {
            evidence_review_id: evidenceId,
            review_status: "pending",
            changed: true,
          },
        ]);
      }
    } else return false;
    return true;
  });
  await openPassport(page);
  const section = page.getByRole("region", {
    name: "Adoption evidence",
    exact: true,
  });
  await section.getByText("Submit adoption evidence", { exact: true }).click();
  await section.getByLabel("Shelter or rescue name").fill("County Shelter");
  await section.getByLabel("Evidence type").selectOption("adoption_contract");
  await section
    .getByLabel("Note for the reviewer (optional)")
    .fill("From the adoption day.");
  const input = section.getByLabel("Evidence file", { exact: true });
  const save = section.getByRole("button", {
    name: "Upload and submit evidence",
  });
  await input.setInputFiles({
    name: "wrong.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("fixture"),
  });
  await save.click();
  await expect(section.getByRole("alert")).toHaveText(
    "Choose a PDF, JPEG or PNG file.",
  );
  expect(uploads).toBe(0);
  await input.setInputFiles({
    name: "proof.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-fixture"),
  });
  await save.click();
  await expect(section.getByRole("alert")).toContainText(
    "Your entries will stay here.",
  );
  await section.getByRole("button", { name: "Reload details" }).click();
  await expect(section.getByLabel("Shelter or rescue name")).toHaveValue(
    "County Shelter",
  );
  await save.click();
  await expect(
    section.getByText("Evidence pending review", { exact: true }),
  ).toBeVisible();
  await expect(
    section.getByRole("button", { name: "Upload and submit evidence" }),
  ).toHaveCount(0);
  expect(uploads).toBe(1);

  state.evidence = [
    {
      ...pendingEvidence,
      review_status: "rejected",
      review_note: "Please upload the signed contract.",
    },
  ];
  await openPassport(page);
  await expect(
    section.getByText("Evidence rejected", { exact: true }),
  ).toBeVisible();
  await expect(
    section.getByText("Please upload the signed contract."),
  ).toBeVisible();

  state.evidence = [{ ...pendingEvidence, review_status: "verified" }];
  state.adoption = {
    shelter_name: "County Shelter",
    adoption_date: "2025-01-02",
  };
  await openPassport(page);
  await expect(
    section.getByText("Adoption verified", { exact: true }),
  ).toBeVisible();
  await expect(
    section.getByText("Evidence verified", { exact: true }),
  ).toBeVisible();
  await expect(
    section.getByText("Submit adoption evidence", { exact: true }),
  ).toHaveCount(0);
});

test("administrator reviews both queues with required rejection notes and private evidence download", async ({
  page,
}) => {
  const secondReport: DeathReport = {
    ...pendingReport,
    id: coGuardianId,
    pet_id: guardianId,
  };
  const secondEvidence: AdoptionEvidence = {
    ...pendingEvidence,
    id: inviteId,
    shelter_name: "City Rescue",
    evidence_path: null,
  };
  const state = fixture({
    admin: true,
    reports: [pendingReport, secondReport],
    evidence: [pendingEvidence, secondEvidence],
  });
  let reportsReviewed = 0;
  let evidenceReviewed = 0;
  await install(page, state, async (route, path, method) => {
    if (rpc(route, "review_pet_death_report")) {
      const args = route
        .request()
        .postDataJSON() as LifecycleRpcArgs<"review_pet_death_report">;
      if (++reportsReviewed === 1) {
        expect(args).toEqual({
          p_death_record_id: reportId,
          p_decision: "verify",
          p_death_date: "2026-01-04",
        });
        await json(
          route,
          { code: "42501", message: "private backend details" },
          403,
        );
        return true;
      }
      expect(args).toEqual(
        reportsReviewed === 2
          ? {
              p_death_record_id: reportId,
              p_decision: "verify",
              p_death_date: "2026-01-04",
            }
          : {
              p_death_record_id: coGuardianId,
              p_decision: "reject",
              p_note: "Could not verify the report.",
            },
      );
      state.reports = state.reports.filter(
        (row) => row.id !== args.p_death_record_id,
      );
      await json(route, [
        {
          review_status: args.p_decision === "verify" ? "verified" : "rejected",
          changed: true,
        },
      ]);
    } else if (rpc(route, "review_adoption_evidence")) {
      const args = route
        .request()
        .postDataJSON() as LifecycleRpcArgs<"review_adoption_evidence">;
      expect(args).toEqual(
        ++evidenceReviewed === 1
          ? {
              p_evidence_review_id: evidenceId,
              p_decision: "reject",
              p_note: "A signature is missing.",
            }
          : { p_evidence_review_id: inviteId, p_decision: "verify" },
      );
      state.evidence = state.evidence.filter(
        (row) => row.id !== args.p_evidence_review_id,
      );
      await json(route, [
        {
          review_status: args.p_decision === "verify" ? "verified" : "rejected",
          changed: true,
        },
      ]);
    } else if (
      method === "GET" &&
      path.endsWith(`/adoption-evidence/${pendingEvidence.evidence_path}`)
    ) {
      await route.fulfill({
        status: 200,
        contentType: "application/pdf",
        headers: { "access-control-allow-origin": "*" },
        body: "%PDF-fixture",
      });
    } else return false;
    return true;
  });
  await page.goto("/administration");
  const death = page.getByRole("region", { name: /Pending death reports/ });
  const adoption = page.getByRole("region", {
    name: "Pending adoption evidence",
  });
  const deathRow = death.getByRole("listitem").filter({ hasText: petId });
  await deathRow.getByText(/Review death report/).click();
  await deathRow.getByLabel(/Review decision/).selectOption("verify");
  await deathRow.getByLabel(/Corrected date of death/).fill("2026-01-04");
  await deathRow.getByRole("button", { name: /Save review/ }).click();
  await expect(deathRow.getByRole("alert")).toHaveText(
    "Administrator access is required to save this review.",
  );
  await expect(deathRow.getByLabel(/Corrected date of death/)).toHaveValue(
    "2026-01-04",
  );
  await deathRow.getByRole("button", { name: /Save review/ }).click();
  await expect(
    death.getByText("COPY REVIEW · Death report verified."),
  ).toBeVisible();
  await expect(deathRow).toHaveCount(0);

  const secondDeathRow = death
    .getByRole("listitem")
    .filter({ hasText: guardianId });
  await secondDeathRow.getByText(/Review death report/).click();
  await secondDeathRow.getByLabel(/Review decision/).selectOption("reject");
  await secondDeathRow.getByLabel(/Review note/).fill("   ");
  await secondDeathRow.getByRole("button", { name: /Save review/ }).click();
  await expect(secondDeathRow.getByRole("alert")).toHaveText(
    "Enter a note to reject this submission.",
  );
  expect(reportsReviewed).toBe(2);
  await secondDeathRow
    .getByLabel(/Review note/)
    .fill("Could not verify the report.");
  await secondDeathRow.getByRole("button", { name: /Save review/ }).click();
  await expect(death.getByText("Death report rejected.")).toBeVisible();
  await expect(secondDeathRow).toHaveCount(0);

  const evidence = adoption
    .getByRole("listitem")
    .filter({ hasText: "County Shelter" });
  const downloaded = page.waitForEvent("download");
  await evidence
    .getByRole("button", { name: "Download evidence file" })
    .click();
  expect((await downloaded).suggestedFilename()).toBe("adoption-evidence.pdf");
  await evidence.getByText("Review adoption evidence", { exact: true }).click();
  await evidence.getByLabel("Review decision").selectOption("reject");
  await expect(evidence.getByLabel(/Review note/)).toHaveAttribute(
    "required",
    "",
  );
  await evidence.getByRole("button", { name: "Save review" }).click();
  expect(evidenceReviewed).toBe(0);
  await evidence.getByLabel(/Review note/).fill("A signature is missing.");
  await evidence.getByRole("button", { name: "Save review" }).click();
  await expect(adoption.getByText("Adoption evidence rejected.")).toBeVisible();
  await expect(evidence).toHaveCount(0);

  const second = adoption
    .getByRole("listitem")
    .filter({ hasText: "City Rescue" });
  await second.getByText("Review adoption evidence", { exact: true }).click();
  await second.getByLabel("Review decision").selectOption("verify");
  await second.getByRole("button", { name: "Save review" }).click();
  await expect(adoption.getByText("Adoption evidence verified.")).toBeVisible();
  await expect(second).toHaveCount(0);
});

test("non-administrator cannot read either pending queue", async ({ page }) => {
  let queueReads = 0;
  await install(page, fixture(), async (_route, path) => {
    if (/pet_death_records|adoption_evidence_reviews/.test(path)) queueReads++;
    return false;
  });
  await page.goto("/administration");
  await expect(
    page.getByText(
      "Only platform administrators can access these review queues.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: /Pending/ })).toHaveCount(0);
  expect(queueReads).toBe(0);
});

test("verification request finds a listed shelter and fills its public details", async ({
  page,
}) => {
  const listing = {
    listing_id: "36000000-0000-4000-8000-000000000311",
    display_name: "Royal Oak Animal Shelter",
    category: "Animal welfare",
    city: "Royal Oak",
    state_province: "MI",
    postal_code: "48067",
    website_url: "https://shelter.example.invalid/",
    public_phone: "248-555-0100",
    listing_status: "unclaimed",
    organization_id: null,
    is_participating: false,
    organization_type_code: "shelter",
  };
  const searches: unknown[] = [];
  const requests: unknown[] = [];
  await install(page, fixture(), async (route) => {
    if (rpc(route, "public_directory_listings")) {
      const args = route.request().postDataJSON() as { p_query: string };
      searches.push(args);
      await json(
        route,
        args.p_query.toLowerCase().startsWith("royal") ? [listing] : [],
      );
    } else if (rpc(route, "public_directory_listing")) {
      expect(route.request().postDataJSON()).toEqual({
        p_listing_id: listing.listing_id,
      });
      await json(route, [
        {
          ...listing,
          street_address_1: null,
          source_system: "public_research",
          source_reference: null,
          source_observed_at: null,
          public_email: "adopt@shelter.example.invalid",
        },
      ]);
    } else if (rpc(route, "request_adoption_verification")) {
      requests.push(route.request().postDataJSON());
      await json(route, null);
    } else return false;
    return true;
  });
  await page.goto(petPath);
  await page
    .locator("summary", { hasText: "Adoption verification" })
    .first()
    .click();
  const section = page.getByRole("region", {
    name: "Shelter-confirmed adoption",
  });
  const search = section.getByLabel("Find your shelter or rescue");

  await search.fill("zz");
  await expect(section.getByRole("status").first()).toHaveText(
    "No shelter or rescue named “zz” is listed yet. Type its details below.",
  );

  await search.fill("royal");
  // Enter in the search box searches; it never sends the request.
  await search.press("Enter");
  await section
    .getByRole("button", {
      name: "Use Royal Oak Animal Shelter, Shelter in Royal Oak, MI",
    })
    .click();
  await expect(section.getByLabel("Shelter or rescue name")).toHaveValue(
    "Royal Oak Animal Shelter",
  );
  await expect(section.getByLabel("Shelter email")).toHaveValue(
    "adopt@shelter.example.invalid",
  );
  await expect(section.getByLabel("Shelter phone")).toHaveValue("248-555-0100");
  await expect(section.getByLabel("Website or social profile")).toHaveValue(
    "https://shelter.example.invalid/",
  );
  await expect(section.getByRole("status").first()).toContainText(
    "Filled in the name, email, phone and website that Royal Oak Animal Shelter lists publicly.",
  );
  expect(requests).toEqual([]);

  await section.getByText("Shelter contact details").click();
  await section.getByLabel("Contact name (optional)").fill("Pat Rivera");
  await section.getByLabel(/I authorize ShelterPawtners/).check();
  await section
    .getByRole("button", { name: "Request shelter verification" })
    .click();
  await expect.poll(() => requests.length).toBe(1);
  expect(requests[0]).toEqual({
    p_pet_id: petId,
    p_shelter_name: "Royal Oak Animal Shelter",
    p_shelter_contact_name: "Pat Rivera",
    p_shelter_email: "adopt@shelter.example.invalid",
    p_shelter_phone: "248-555-0100",
    p_shelter_website_or_social: "https://shelter.example.invalid/",
    p_pet_name_at_adoption: "Clover",
    p_approximate_adoption_date: null,
  });
  expect(searches.length).toBeGreaterThan(0);
});

test("a waiting adoption request promises a follow-up and offers the upload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await install(page, fixture(), async (route, path, method) => {
    if (method !== "GET" || !path.endsWith("/adoption_verification_requests"))
      return false;
    await json(route, {
      id: "37000000-0000-4000-8000-000000000311",
      shelter_name: "County Shelter",
      status: "submitted",
      token_expires_at: null,
      reminder_count: 0,
    });
    return true;
  });
  await page.goto(petPath);
  await page
    .locator("summary", { hasText: "Adoption verification" })
    .first()
    .click();
  const section = page.getByRole("region", {
    name: "Shelter-confirmed adoption",
  });
  await expect(section).toContainText(
    "County Shelter. We’ll contact your shelter and update you here.",
  );
  const shots = process.env.ADOPTION_QUEUE_SHOTS;
  if (shots)
    await section.screenshot({ path: `${shots}/guardian-waiting-390.png` });
  await section
    .getByRole("link", { name: "upload your adoption papers" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Adoption evidence" }),
  ).toBeFocused();
});

const pixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
for (const [width, extension] of [
  [390, "jpg"],
  [1280, "pdf"],
] as const)
  test(`the adoption paper sits beside the main photo at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const paperPath = `shelter/${guardianId}/${inviteId}/${evidenceId}.${extension}`;
    const photo = (n: number, primary: boolean) => ({
      id: `3600000${n}-0000-4000-8000-000000000311`,
      media_type: "image",
      storage_bucket: null,
      storage_path: null,
      external_url: `data:image/png;base64,${pixel.toString("base64")}`,
      external_permalink: null,
      caption: null,
      alt_text: `Photo ${n}`,
      sort_order: n,
      is_primary: primary,
      provenance_code: "guardian_entered",
      captured_at: null,
      created_at: now,
    });
    await install(page, fixture(), async (route, path, method) => {
      if (path.endsWith("/rpc/my_adoption_paper")) {
        expect(route.request().postDataJSON()).toEqual({ p_pet_id: petId });
        await json(route, [
          {
            paper_path: paperPath,
            adoption_date: "2025-01-02",
            shelter_name: "County Shelter",
          },
        ]);
      } else if (method === "GET" && path.endsWith("/pet_media")) {
        await json(route, [photo(1, true), photo(2, false)]);
      } else if (
        method === "GET" &&
        path.endsWith(`/adoption-evidence/${paperPath}`)
      ) {
        await route.fulfill({
          status: 200,
          contentType: extension === "pdf" ? "application/pdf" : "image/png",
          headers: { "access-control-allow-origin": "*" },
          body: extension === "pdf" ? "%PDF-fixture" : pixel,
        });
      } else return false;
      return true;
    });
    await applySitePolicy(page);
    await page.goto(petPath);
    const cards = page.getByLabel("Pet photo gallery").getByRole("article");
    await expect(cards).toHaveCount(3);
    // Right after the primary photo, before the others.
    const paper = cards.nth(1);
    await expect(paper).toHaveAccessibleName("Adoption paper");
    await expect(paper.getByText("Private")).toBeVisible();
    await expect(paper.getByText("County Shelter · Jan 2, 2025")).toBeVisible();
    if (extension === "pdf") await expect(paper.getByText("PDF")).toBeVisible();
    else
      await expectImageLoads(
        paper.getByRole("img", { name: "Adoption paper" }),
      );
    await expect(paper.getByRole("button", { name: /primary/i })).toHaveCount(
      0,
    );
    const results = await new AxeBuilder({ page })
      .include(".petMediaPanel")
      .analyze();
    expect(results.violations).toEqual([]);
    await page
      .locator(".petMediaPanel")
      .screenshot({ path: test.info().outputPath("adoption-paper.png") });
    const downloaded = page.waitForEvent("download");
    await paper.getByRole("button", { name: "Download paper" }).click();
    expect((await downloaded).suggestedFilename()).toMatch(
      /^adoption-evidence\./,
    );
  });

test("the Guardian answers a return the shelter started, from their home", async ({
  page,
}) => {
  let agreed = false;
  const answers: unknown[] = [];
  await install(page, fixture(), async (route) => {
    if (rpc(route, "list_pet_moves"))
      await json(route, [
        {
          move_id: reportId,
          pet_id: petId,
          pet_name: "Pepper",
          move_kind: "return",
          move_status: "requested",
          started_side: "shelter",
          shelter_name: "Synthetic Shelter",
          reason: "Found as a stray",
          new_guardian_name: null,
          new_guardian_email: null,
          requested_at: now,
          decided_at: null,
          can_confirm: false,
          can_close: true,
          can_review: false,
          consent_state: agreed ? "agreed" : "waiting",
          can_agree: !agreed,
          can_decide: false,
          decision_opens_at: agreed ? null : now,
        },
      ]);
    else if (rpc(route, "agree_pet_return")) {
      answers.push(route.request().postDataJSON());
      agreed = true;
      await json(route, []);
    } else return false;
    return true;
  });
  await page.setViewportSize({ width: 390, height: 820 });
  await page.goto("/dashboard");
  await expect(
    page.getByText(/Synthetic Shelter started a return for Pepper/),
  ).toBeVisible();
  if (process.env.CRM_SHOTS)
    await page.screenshot({
      path: `${process.env.CRM_SHOTS}/guardian-home-390.png`,
      fullPage: true,
    });
  await page.getByRole("link", { name: "Answer for Pepper" }).click();
  const section = page.getByRole("region", { name: "Return or rehome" });
  await expect(section.getByText("Waiting for your answer")).toBeVisible();
  await expect(
    section.getByRole("heading", { name: "Return or rehome" }),
  ).toBeFocused();
  await expect(
    section.getByRole("button", { name: "Don’t agree: Pepper" }),
  ).toBeVisible();
  if (process.env.CRM_SHOTS)
    await section.screenshot({
      path: `${process.env.CRM_SHOTS}/guardian-answer-390.png`,
    });
  await section.getByRole("button", { name: "Agree to the return" }).click();
  await expect(section.getByText("The Guardian agreed.")).toBeVisible();
  expect(answers).toEqual([{ p_move_id: reportId }]);
});
