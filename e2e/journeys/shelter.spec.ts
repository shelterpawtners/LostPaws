import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../../supabase/types/database";

const appOrigin = "http://127.0.0.1:5366";
const backend = "http://127.0.0.1:56821";
const claimantAuth = { persistSession: false, autoRefreshToken: false };

test.beforeEach(({}, info) => {
  test.skip(
    info.config.metadata.disposableJourneys !== true ||
      info.project.use.baseURL !== appOrigin ||
      process.env.STRUCTURED_OFFER_LOCAL_URL !== backend ||
      !process.env.STRUCTURED_OFFER_LOCAL_PUBLIC_KEY ||
      !process.env.STRUCTURED_OFFER_LOCAL_FIXTURE_KEY,
    "Run only with e2e/journeys-local.config.ts on the disposable stack.",
  );
});

function agePinFixtures(listingId: string, claimantId: string) {
  const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
  if (!uuid.test(listingId) || !uuid.test(claimantId)) {
    throw new Error("Expected IDs for the new disposable fixtures.");
  }

  // Simulate elapsed time for the two synthetic rows. The production
  // verification rules still run in the Edge Function and database.
  execFileSync(
    "psql",
    [
      "--no-psqlrc",
      "--no-password",
      "--set=ON_ERROR_STOP=1",
      "--host=127.0.0.1",
      "--port=56822",
      "--username=supabase_admin",
      "--dbname=postgres",
    ],
    {
      input: `
        begin;
        do $fixture$
        begin
          update auth.users set created_at = now() - interval '2 days'
            where id = '${claimantId}';
          if not found then raise exception 'Disposable claimant is missing'; end if;

          perform set_config('session_replication_role', 'replica', true);
          update public.organization_directory_listings
            set contact_changed_at = now() - interval '60 days'
            where id = '${listingId}';
          if not found then raise exception 'Disposable listing is missing'; end if;
        end $fixture$;
        commit;
      `,
      timeout: 10_000,
      windowsHide: true,
      env: { ...process.env, PGHOSTADDR: "127.0.0.1" },
    },
  );
}

for (const method of ["email PIN", "manual review"] as const) {
  test(`Shelter reaches its profile after ${method} and administrator approval`, async ({
    page,
  }, info) => {
    const publicKey = process.env.STRUCTURED_OFFER_LOCAL_PUBLIC_KEY;
    const fixtureKey = process.env.STRUCTURED_OFFER_LOCAL_FIXTURE_KEY;
    if (!publicKey || !fixtureKey)
      throw new Error("Missing local fixture keys.");

    const suffix = randomUUID().slice(0, 8);
    const name = `Fern Animal Shelter ${suffix}`;
    const street = `${100 + Number.parseInt(suffix, 16)} Sample Road`;
    const zip = "48067";
    const emailPin = method === "email PIN";
    const credentials = {
      email: `journey-shelter-${suffix}@example.invalid`,
      password: `LocalShelter${randomUUID()}!`,
    };
    const fixtures = createClient<Database>(backend, fixtureKey, {
      auth: claimantAuth,
    });
    const reviewer = createClient<Database>(backend, publicKey, {
      auth: claimantAuth,
    });

    const listingId =
      await test.step("Prepare a claimable Shelter listing and claimant", async () => {
        const reviewSession = await reviewer.auth.signInWithPassword({
          email: "platform-admin@example.invalid",
          password: "Demo-only-Platform!",
        });
        expect(reviewSession.error).toBeNull();
        const listing = await reviewer.rpc("upsert_directory_listing", {
          p_listing: {
            display_name: name,
            organization_type_code: "shelter",
            street_address_1: street,
            postal_code: zip,
            city: "Royal Oak",
            state_province: "MI",
            // Without a code, the claimant's own email must be the listed one.
            public_email: emailPin
              ? `adopt@fern-${suffix}.test`
              : credentials.email,
          },
        });
        if (listing.error || !listing.data) {
          throw new Error(
            `Could not prepare the disposable listing: ${listing.error?.message}`,
          );
        }
        const claimant = await fixtures.auth.admin.createUser({
          ...credentials,
          email_confirm: true,
          user_metadata: {
            full_name: "Shelter Journey Claimant",
            onboarding_type: "guardian",
          },
        });
        if (claimant.error || !claimant.data.user) {
          throw new Error(
            `Could not prepare the disposable claimant: ${claimant.error?.message}`,
          );
        }
        if (emailPin) agePinFixtures(listing.data, claimant.data.user.id);
        return listing.data;
      });

    await page.context().route("**/*", (route) => {
      const origin = new URL(route.request().url()).origin;
      return origin === appOrigin || origin === backend
        ? route.continue()
        : route.abort("blockedbyclient");
    });
    const listingPath = `/directory?browse=listings&listing=${listingId}`;
    const manage = page.getByRole("link", { name: "Manage this page" });
    const verification = page.getByRole("region", { name: "Verify by email" });
    const requestId =
      await test.step("Submit a claim from the public listing", async () => {
        await page.goto(listingPath);
        await expect(
          page.getByRole("heading", { name, level: 1 }),
        ).toBeVisible();
        await page.screenshot({
          path: info.outputPath("01-claimable-listing.png"),
          fullPage: true,
        });
        await page
          .getByRole("link", {
            name: "Is this your organization? Claim this page",
          })
          .click();
        await page.getByRole("link", { name: "Sign in to claim" }).click();
        await page
          .getByLabel("Email address", { exact: true })
          .fill(credentials.email);
        await page.getByLabel(/^Password/).fill(credentials.password);
        await page
          .getByRole("button", { name: "Sign in", exact: true })
          .click();
        await expect(page).toHaveURL(`${listingPath}&claim=${listingId}`);
        await page
          .getByLabel("Your role at the organization")
          .fill("Shelter director");
        const submitted = page.waitForResponse(
          (response) =>
            response.url() ===
              `${backend}/rest/v1/rpc/submit_organization_claim` &&
            response.request().method() === "POST",
        );
        await page.getByRole("button", { name: "Submit claim" }).click();
        const response = await submitted;
        expect(response.ok()).toBe(true);
        const [{ request_id: id }] = await response.json();
        expect(id).toBeTruthy();
        await expect(
          page.getByText("Claim submitted for review."),
        ).toBeVisible();
        return id as string;
      });

    await test.step("Verify the email or enter the manual review queue", async () => {
      await verification.getByLabel("Business or organization name").fill(name);
      await verification.getByLabel("Street address").fill(street);
      await verification.getByLabel("Postal code").fill(zip);
      const started = page.waitForResponse(
        (response) =>
          response.url() ===
            `${backend}/functions/v1/claim-verification/start` &&
          response.request().method() === "POST",
      );
      await verification
        .getByRole("button", { name: "Send verification code" })
        .click();
      const response = await started;
      expect(response.ok()).toBe(true);
      if (emailPin) {
        const codeField = verification.getByLabel("Six-digit code");
        await expect(codeField).toBeVisible();
        await codeField.scrollIntoViewIfNeeded();
        await page.screenshot({
          path: info.outputPath("02-awaiting-pin.png"),
          mask: [codeField],
        });
        const pin = await response.headerValue("x-fake-pin");
        if (!pin || !/^\d{6}$/.test(pin)) {
          throw new Error(
            "The disposable claim function did not return a fake PIN.",
          );
        }
        await codeField.fill(pin);
        await verification.getByRole("button", { name: "Verify code" }).click();
        await expect(
          verification.getByText(
            "Email verified. An administrator will review your claim.",
          ),
        ).toBeVisible();
      } else {
        expect(await response.headerValue("x-fake-pin")).toBeNull();
        await expect(
          verification.getByText("Your claim will be reviewed manually."),
        ).toBeVisible();
        await expect(verification.getByLabel("Six-digit code")).toHaveCount(0);
      }
      await expect(manage).toHaveCount(0);
      await verification.scrollIntoViewIfNeeded();
      await page.screenshot({ path: info.outputPath("03-pending-review.png") });
    });

    await test.step("Approve as an administrator and open the Shelter profile", async () => {
      const queue = await reviewer.rpc("claim_review_queue");
      expect(queue.error).toBeNull();
      expect(
        queue.data?.find((claim) => claim.request_id === requestId),
      ).toMatchObject({
        queue: "pending",
        verification_status: emailPin ? "verified" : "manual_required",
      });
      const approval = await reviewer.rpc("review_organization_claim", {
        p_request_id: requestId,
        p_decision: "approve",
        p_verification_method: emailPin ? "email_pin" : "document_review",
        p_note: "Reviewed synthetic Shelter evidence on the disposable stack.",
      });
      expect(approval.error).toBeNull();
      const approved = approval.data?.[0];
      expect(approved?.status).toBe("approved");
      expect(approved?.organization_id).toBeTruthy();

      await page.goto(listingPath);
      await manage.click();
      await expect(page).toHaveURL(
        `/business?organization=${approved?.organization_id}`,
      );
      await expect(
        page.getByLabel("Organization").locator("option:checked"),
      ).toHaveText(name);
      const description = page.getByLabel("Public description");
      const about = "We provide adoption services for local shelter pets.";
      await description.fill(about);
      await page.getByRole("button", { name: "Save draft" }).click();
      await expect(page.getByText("Saved as a private draft.")).toBeVisible();
      await page.reload();
      await expect(description).toHaveValue(about);
      await description.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: info.outputPath("04-shelter-profile.png"),
      });
    });
  });
}
