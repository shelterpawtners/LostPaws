import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import {
  expect,
  test,
  type Browser,
  type Locator,
  type Page,
} from "@playwright/test";
import { adoptionPaperwork } from "../helpers/adoption-paperwork";
import {
  fillStructuredOffer,
  publishStructuredOffer,
  saveStructuredOffer,
} from "../helpers/structured-offers";

// Issue 607 packet Q: the shelter, adopter, Guardian, business and
// administrator journeys joined up, on a real local backend, at phone and
// desktop widths. Every action is in the UI, except taking the queued
// invitation link, which stands in for the email sender.
const appOrigin = "http://127.0.0.1:5366";
const backend = "http://127.0.0.1:56821";
const shelterLogin = ["shelter-admin@example.invalid", "Demo-only-Shelter!"];
const founderLogin = ["platform-admin@example.invalid", "Demo-only-Platform!"];

test.use({ actionTimeout: 20_000 });

test.beforeEach(({}, info) => {
  test.skip(
    info.config.metadata.disposableJourneys !== true ||
      info.project.use.baseURL !== appOrigin ||
      process.env.STRUCTURED_OFFER_LOCAL_URL !== backend,
    "Run only with e2e/journeys-local.config.ts on the disposable stack.",
  );
});

/**
 * The seeded shelter is demo data, and demo pets only see demo offers. The
 * business here signs up as a real one, so the shelter is made real too.
 */
function setShelterDemo(value: boolean) {
  execFileSync(
    "psql",
    [
      "--no-psqlrc",
      "--set=ON_ERROR_STOP=1",
      "--host=127.0.0.1",
      "--port=56822",
      "--username=postgres",
      "--dbname=postgres",
      "--command",
      `update public.organizations set is_demo = ${value}
       where id = '20000000-0000-0000-0000-000000000002'`,
    ],
    { env: { ...process.env, PGPASSWORD: "postgres" }, stdio: "pipe" },
  );
}

test.beforeAll(({}, info) => {
  if (info.config.metadata.disposableJourneys === true) setShelterDemo(false);
});
test.afterAll(({}, info) => {
  if (info.config.metadata.disposableJourneys === true) setShelterDemo(true);
});

/**
 * The deployed site's image rule, read from vercel.json, so a picture the live
 * site would block is blocked here too. Production's backend is https, which
 * the rule allows; this local one is named for it. Other directives are left
 * out because the development server needs inline scripts.
 */
function deployedImageRule() {
  const config = readFileSync(
    new URL("../../vercel.json", import.meta.url),
    "utf8",
  );
  const rule = /img-src [^;"]+/.exec(config)?.[0];
  expect(rule, "img-src in vercel.json").toBeTruthy();
  return `${rule} ${backend}`;
}

async function newPerson(browser: Browser, width: number) {
  const context = await browser.newContext({
    baseURL: appOrigin,
    viewport: { width, height: width < 700 ? 844 : 950 },
    serviceWorkers: "block",
  });
  const imageRule = deployedImageRule();
  // A rewritten page counts as public to Chromium, which then asks before it
  // may call the local backend.
  await context.grantPermissions(["local-network-access"], {
    origin: appOrigin,
  });
  await context.route("**/*", async (route) => {
    const origin = new URL(route.request().url()).origin;
    if (origin !== appOrigin && origin !== backend)
      return route.abort("blockedbyclient");
    if (origin !== appOrigin || route.request().resourceType() !== "document")
      return route.continue();
    const response = await route.fetch();
    return route.fulfill({
      response,
      headers: {
        ...response.headers(),
        "content-security-policy": imageRule,
      },
    });
  });
  return context.newPage();
}

async function signIn(page: Page, [email, password]: string[]) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Fills the sign-up form the page is already on. */
async function createGuardian(page: Page, email: string) {
  await expect(page).toHaveURL(/\/register\?/);
  await page.getByLabel("First name").fill("Guardian");
  await page.getByLabel("Last name").fill("Journey");
  await page.getByLabel("Email address").fill(email);
  await page
    .getByLabel("Password", { exact: true })
    .fill(`LocalGuardian${randomUUID()}!`);
  await page.getByRole("checkbox", { name: /I agree to the Terms/ }).check();
  await page.getByRole("button", { name: "Create account" }).click();
}

/** A soft check, so one layout fault does not hide the rest of the journey. */
async function fits(page: Page, where: string) {
  const [scroll, inner] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    window.innerWidth,
  ]);
  expect.soft(scroll, `${where} scrolls sideways`).toBeLessThanOrEqual(inner);
}

async function openStep(page: Page, title: string) {
  const step = page
    .locator(".petSteps > li > details")
    .filter({ has: page.locator("summary b", { hasText: title }) });
  if ((await step.getAttribute("open")) === null)
    await step.locator("summary").first().click();
  return step;
}

async function openPet(page: Page, petName: string) {
  await page.goto("/shelter/adoptions");
  await page.getByRole("searchbox", { name: "Search" }).fill(petName);
  await page.getByRole("button", { name: petName, exact: true }).click();
  await expect(
    page.getByRole("heading", { name: petName, level: 1 }),
  ).toBeVisible();
}

async function addPet(page: Page, petName: string) {
  await page.goto("/shelter/adoptions");
  await page.getByRole("button", { name: "Add a pet" }).click();
  await page.getByLabel("Name", { exact: true }).fill(petName);
  await page
    .getByRole("button", { name: "Add pet and create ShelterCARD" })
    .click();
  await expect(page.getByText(`${petName} is added`)).toBeVisible();
}

/** Step 5 on an open pet: name the Guardian, by code or by email. */
async function nameGuardian(page: Page, email: string, send: RegExp) {
  await openStep(page, "Adopted");
  await page.getByLabel("Guardian’s name").fill("Pat Adopter");
  await page.getByLabel("Guardian’s email").fill(email);
  await page
    .getByLabel("Adoption paperwork")
    .first()
    .setInputFiles(adoptionPaperwork);
  await page
    .getByLabel("The Guardian asked for an invitation to add their pet.")
    .check();
  await page.getByRole("button", { name: send }).click();
  await expect(page.getByText(/^Guardian saved\./)).toBeVisible();
}

/** What the email sender would put in the message: the queued link's token. */
async function queuedInviteLink(email: string) {
  const sender = createClient(
    backend,
    process.env.STRUCTURED_OFFER_LOCAL_FIXTURE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { data, error } = await sender.rpc(
    "claim_adoption_activation_deliveries",
    { p_limit: 100 },
  );
  expect(error).toBeNull();
  const row = (
    data as { adopter_email: string; invitation_token: string }[]
  ).find((r) => r.adopter_email === email);
  expect(row, `queued invitation for ${email}`).toBeTruthy();
  return `/adopted/invite#token=${row!.invitation_token}`;
}

async function getCode(claim: Locator) {
  const code = claim.locator("code").first();
  await expect(code).toBeVisible();
  return code.innerText();
}

async function checkCode(business: Page, code: string) {
  await business.goto("/redeem");
  await business.getByLabel("Customer’s code").fill(code);
  await business.getByRole("button", { name: "Check code" }).click();
}

async function redeem(business: Page, code: string, title: string) {
  await checkCode(business, code);
  await expect(
    business.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  business.once("dialog", (dialog) => dialog.accept());
  await business
    .getByRole("button", { name: "Mark as used", exact: true })
    .click();
  await expect(business.getByText(/Marked as used\. Record/)).toBeVisible();
}

/** An administration page, narrowed to one row and opened on its record. */
async function adminRecord(page: Page, pageId: string, name: string) {
  await page.goto(`/administration?page=${pageId}`);
  await page.getByRole("searchbox", { name: "Search" }).fill(name);
  await page.getByRole("button", { name, exact: true }).first().click();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
}

test("Full journey: shelter, adopter, Guardian, business and administrator", async ({
  browser,
}, info) => {
  test.setTimeout(480_000);
  const width = info.project.use.viewport!.width;
  const suffix = `${width}-${randomUUID().slice(0, 6)}`;
  const businessName = `Journey Paws ${suffix}`;
  const title = `Journey grooming ${suffix}`;
  const pets = {
    code: `Biscuit ${suffix}`,
    accept: `Clover ${suffix}`,
    decline: `Domino ${suffix}`,
    review: `Echo ${suffix}`,
  };
  const email = (who: string) => `q-${who}-${suffix}@example.invalid`;
  const shot = (page: Page, name: string) =>
    page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true });
  const person = () => newPerson(browser, width);

  const business = await person();
  const shelter = await person();
  const founder = await person();

  await test.step("Business joins and publishes a pet offer", async () => {
    await business.goto("/register?type=petbiz");
    await business.getByLabel("Full name").fill("Journey Partner");
    await business.getByLabel("Email address").fill(email("partner"));
    await business
      .getByLabel("Password", { exact: true })
      .fill(`LocalPartner${randomUUID()}!`);
    await business
      .getByRole("checkbox", { name: /I agree to the Terms/ })
      .check();
    await business.getByRole("button", { name: "Create account" }).click();
    await business.getByLabel("Public business name").fill(businessName);
    await business.getByRole("button", { name: "Create my business" }).click();
    await business.getByRole("checkbox", { name: /I have read these/ }).check();
    await business.getByRole("button", { name: "Accept and go live" }).click();
    await expect(
      business.getByRole("heading", { name: "Your organization is ready." }),
    ).toBeVisible();

    await business.goto("/partner/offers");
    await business
      .getByRole("radio", { name: "Pets: care, food or supplies" })
      .check();
    const category = business.getByLabel("Business category");
    if (await category.isVisible()) await category.selectOption({ index: 1 });
    await business.getByLabel("Street address").fill("100 Test Street");
    await business.getByLabel("City", { exact: true }).fill("Royal Oak");
    await business.getByLabel("State", { exact: true }).fill("MI");
    await business.getByLabel("ZIP code").fill("48067");
    await business
      .getByRole("button", { name: "Continue to the offer" })
      .click();
    await expect(business.getByText(/^Step 1 of 6/)).toBeVisible();

    await business.goto("/partner/offers");
    await fillStructuredOffer(business, {
      side: "pets",
      title,
      terms: "Book before checkout.",
    });
    // The shelter takes a second code for the same pet further down.
    await business.getByRole("radio", { name: /^Unlimited/ }).check();
    await saveStructuredOffer(business);
    await publishStructuredOffer(business);
  });

  let cardPath = "";
  let reviewLink = "";
  await test.step("Shelter enters a pet, adds a photo and certifies it", async () => {
    await signIn(shelter, shelterLogin);
    await addPet(shelter, pets.code);

    const add = await openStep(shelter, "Add pet");
    const photo = await shelter.screenshot({
      clip: { x: 0, y: 0, width: 320, height: 320 },
    });
    await add.getByLabel(`Photo of ${pets.code}`).setInputFiles({
      name: "pet.png",
      mimeType: "image/png",
      buffer: photo,
    });
    await expect(shelter.getByText("Photo saved.")).toBeVisible();
    // Soft: a blocked picture should not stop the rest of the journey.
    await expect
      .soft(add.getByRole("img", { name: `${pets.code}’s photo` }))
      .toHaveJSProperty("complete", true);
    await expect
      .soft(add.getByRole("img", { name: `${pets.code}’s photo` }))
      .not.toHaveJSProperty("naturalWidth", 0);

    const certify = await openStep(shelter, "Certify");
    await certify.getByRole("checkbox", { name: /I confirm this pet/ }).check();
    await certify.getByRole("button", { name: "Certify", exact: true }).click();
    await expect(shelter.getByText(`${pets.code} is certified.`)).toBeVisible();
    await fits(shelter, "Shelter pet record");
    await shot(shelter, "01-shelter-certified");
  });

  const shelterCode =
    await test.step("Shelter staff use the pet's offer", async () => {
      await shelter.getByRole("tab", { name: "Offers" }).click();
      await shelter
        .getByRole("button", { name: `Get a code for ${title}` })
        .click();
      const card = shelter.locator(".petOffer").filter({ hasText: title });
      const code = await getCode(card);
      await fits(shelter, "Shelter offers tab");
      await shot(shelter, "02-shelter-code");
      await redeem(business, code, title);
      return code;
    });

  await test.step("A used shelter code is refused a second time", async () => {
    await checkCode(business, shelterCode);
    await expect(
      business.getByRole("button", { name: "Mark as used", exact: true }),
    ).toHaveCount(0);
  });

  await test.step("The pet is shared as adoptable", async () => {
    await openPet(shelter, pets.code);
    const step = await openStep(shelter, "Advertise");
    await step.getByRole("button", { name: "Mark as adoptable" }).click();
    await expect(
      shelter.getByText(`${pets.code} is marked adoptable.`).first(),
    ).toBeVisible();
    const share = (await openStep(shelter, "Advertise")).getByRole("link", {
      name: "View and share",
    });
    cardPath = (await share.getAttribute("href"))!;

    const visitor = await person();
    await visitor.goto(cardPath);
    await expect(
      visitor.getByRole("heading", { level: 1, name: new RegExp(pets.code) }),
    ).toBeVisible();
    const image = visitor.getByRole("img", { name: new RegExp(pets.code) });
    await expect.soft(image.first()).toBeVisible();
    await expect.soft
      .poll(() =>
        image.first().evaluate((i) => (i as HTMLImageElement).naturalWidth),
      )
      .toBeGreaterThan(0);
    await fits(visitor, "Adoptable page");
    await shot(visitor, "03-adoptable-page");
    await visitor.context().close();
  });

  const lateCode =
    await test.step("Staff hold an unused code before adoption", async () => {
      await openPet(shelter, pets.code);
      await shelter.getByRole("tab", { name: "Offers" }).click();
      await shelter
        .getByRole("button", { name: `Get a code for ${title}` })
        .click();
      return getCode(shelter.locator(".petOffer").filter({ hasText: title }));
    });

  const adopter = await person();
  await test.step("Adopter gets a sign-up code, joins and accepts", async () => {
    await openPet(shelter, pets.code);
    await nameGuardian(shelter, email("adopter"), /get sign-up code/);
    await openStep(shelter, "Adopted");
    await shelter.getByRole("button", { name: "Show QR code" }).click();
    const panel = shelter.getByTestId("signup-code");
    await expect(panel).toBeVisible();
    const signup = (await panel.locator("strong").innerText()).trim();
    await shot(shelter, "04-signup-code");

    await adopter.goto(`/adopted#code=${signup}`);
    await adopter.getByRole("link", { name: "Join free" }).click();
    await createGuardian(adopter, email("adopter"));
    await expect(adopter).toHaveURL(/\/adopted/);
    await adopter
      .getByRole("button", { name: `Add ${pets.code} to my account` })
      .click();
    await expect(adopter).toHaveURL(/\/pets\/[^/]+\/book$/);
    await fits(adopter, "Adopter's book after accepting");
    await shot(adopter, "05-adopter-book");
  });

  await test.step("The shelter's open code stops working after adoption", async () => {
    await checkCode(business, lateCode);
    await expect(
      business.getByRole("status").or(business.getByRole("alert")).first(),
    ).toBeVisible();
    await expect(
      business.getByRole("button", { name: "Mark as used", exact: true }),
    ).toHaveCount(0);
    await shot(business, "06-late-code-refused");
  });

  await test.step("Emailed invitation: a new adopter joins and accepts", async () => {
    await addPet(shelter, pets.accept);
    await nameGuardian(shelter, email("invited"), /email invitation/);
    const link = await queuedInviteLink(email("invited"));
    const invited = await person();
    await invited.goto(link);
    await invited.getByRole("link", { name: "Join free" }).click();
    await createGuardian(invited, email("invited"));
    await expect(invited).toHaveURL(/\/adopted\/invite$/);
    await fits(invited, "Invitation page");
    await shot(invited, "07-invitation");
    await invited
      .getByRole("button", { name: `Yes, add ${pets.accept}` })
      .click();
    await expect(invited).toHaveURL(/\/pets\/[^/]+\/book$/);
    await invited.context().close();
  });

  await test.step("Emailed invitation: a new adopter joins and declines", async () => {
    await addPet(shelter, pets.decline);
    await nameGuardian(shelter, email("declines"), /email invitation/);
    const link = await queuedInviteLink(email("declines"));
    const declines = await person();
    await declines.goto(link);
    await declines.getByRole("link", { name: "Join free" }).click();
    await createGuardian(declines, email("declines"));
    await declines.getByRole("button", { name: "This isn’t my pet" }).click();
    await declines
      .getByRole("button", { name: "Yes, this isn’t my pet" })
      .click();
    await expect(
      declines.getByRole("heading", { name: "Thanks for letting us know" }),
    ).toBeVisible();
    await declines.context().close();
    await openPet(shelter, pets.decline);
    await openStep(shelter, "Adopted");
    await expect(
      shelter.getByText(/last invitation was declined/),
    ).toBeVisible();
  });

  await test.step("Shelter staff accepting their own invitation is held for review", async () => {
    await addPet(shelter, pets.review);
    await nameGuardian(shelter, email("staff"), /email invitation/);
    reviewLink = await queuedInviteLink(email("staff"));
    await shelter.goto(reviewLink);
    await shelter
      .getByRole("button", { name: `Yes, add ${pets.review}` })
      .click();
    await expect(
      shelter.getByRole("heading", { name: "We need to check this one" }),
    ).toBeVisible();
  });

  const guardian = await person();
  let offerPath = "";
  let guardianCode = "";
  await test.step("A new Guardian returns to the offer, claims it, and the business redeems", async () => {
    await guardian.goto("/marketplace?channel=pet");
    await guardian.getByRole("link", { name: title, exact: true }).click();
    await expect(guardian.getByRole("heading", { name: title })).toBeVisible();
    offerPath = new URL(guardian.url()).pathname;
    await guardian.getByRole("button", { name: "Get my code" }).click();
    await expect(guardian).toHaveURL(/\/login\?next=/);
    await guardian
      .getByRole("link", { name: "New here? Join free and come back" })
      .click();
    await createGuardian(guardian, email("guardian"));
    await expect(guardian).toHaveURL(new RegExp(`${offerPath}$`));
    // A claim needs a pet, which this Guardian does not have yet.
    await guardian.goto("/onboarding/guardian");
    await guardian.getByLabel("Pet name").fill(`Fern ${suffix}`);
    await guardian.getByLabel("Species").selectOption("dog");
    await guardian.getByRole("button", { name: "Save and continue" }).click();
    await expect(
      guardian.getByRole("heading", { name: /^Where did you adopt/ }),
    ).toBeVisible();
    await guardian.goto(offerPath);
    const claim = guardian.getByRole("region", { name: "Claim this offer" });
    await claim.getByRole("radio", { name: `Fern ${suffix}` }).check();
    await claim.getByRole("button", { name: "Get my code" }).click();
    guardianCode = await getCode(
      guardian.getByRole("region", { name: "Your private code" }),
    );
    await fits(guardian, "Offer with code");
    await shot(guardian, "08-guardian-code");
    await redeem(business, guardianCode, title);
    await fits(business, "Redeem");
  });

  await test.step("Admin sees the partner, offer, transaction, member and adoption", async () => {
    await signIn(founder, founderLogin);
    await adminRecord(founder, "partners", businessName);
    await fits(founder, "Admin partner record");
    await shot(founder, "09-admin-partner");

    await adminRecord(founder, "offers", title);
    await founder.getByRole("tab", { name: "Transactions" }).click();
    await expect(founder.getByText(businessName).first()).toBeVisible();

    await founder.goto("/administration?page=transactions");
    await founder.getByRole("searchbox", { name: "Search" }).fill(title);
    await expect(
      founder.getByRole("button", { name: title, exact: true }).first(),
    ).toBeVisible();
    await fits(founder, "Admin transactions");
    await shot(founder, "10-admin-transactions");

    await founder.goto("/administration?page=savers");
    await founder
      .getByRole("searchbox", { name: "Search" })
      .fill(email("guardian"));
    await expect(
      founder.getByText("1 of ", { exact: false }).first(),
    ).toBeVisible();
    await founder.locator("button.recordGrid__name").first().click();
    await expect(founder.getByText(email("guardian")).first()).toBeVisible();
    await expect(
      founder.getByRole("list", { name: "Pets and ShelterCARDs" }),
    ).toContainText(`Fern ${suffix}`);
    await fits(founder, "Admin member record");

    await founder.goto("/administration?page=adoptions");
    await founder.getByRole("searchbox", { name: "Search" }).fill(suffix);
    for (const name of Object.values(pets))
      await expect(
        founder.getByRole("button", { name, exact: true }),
      ).toBeVisible();
    await fits(founder, "Admin adoptions");
    await shot(founder, "11-admin-adoptions");
  });

  await test.step("Admin holds the offer: no new claims, then releases it", async () => {
    await adminRecord(founder, "offers", title);
    await founder
      .getByRole("button", { name: `Put on hold: ${title}` })
      .click();
    await founder.getByLabel("Reason").fill("Synthetic journey hold.");
    await founder
      .getByRole("button", { name: "Put on hold", exact: true })
      .click();
    await expect(founder.getByText(`“${title}” is on hold.`)).toBeVisible();
    await shot(founder, "12-admin-hold");

    await guardian.goto(offerPath);
    await expect(
      guardian.getByRole("button", { name: "Get my code" }),
    ).toHaveCount(0);
    await shot(guardian, "13-held-offer");

    await founder
      .getByRole("button", { name: `Release hold: ${title}` })
      .click();
    await founder.getByLabel("Reason").fill("Synthetic journey release.");
    await founder
      .getByRole("button", { name: "Release hold", exact: true })
      .click();
    await expect(
      founder.getByText(`The hold on “${title}” is released.`),
    ).toBeVisible();
  });

  await test.step("Admin decides the adoption held for review", async () => {
    await adminRecord(founder, "adoptions", pets.review);
    await expect(
      founder.getByText(
        /also recorded this adoption|works for the shelter|different email/,
      ),
    ).toBeVisible();
    await shot(founder, "14-admin-review");
    await founder.getByRole("button", { name: /^Approve/ }).click();
    await founder.getByLabel("Note").fill("Checked the synthetic paperwork.");
    await founder.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(
      founder.getByText("Approved. The invitation is open again."),
    ).toBeVisible();
    await shot(founder, "15-admin-approved");

    // As from the email: a new tab. The same tab would only change the
    // address after the #, and the page would not read the link again.
    const again = await shelter.context().newPage();
    await again.goto(reviewLink);
    await again
      .getByRole("button", { name: `Yes, add ${pets.review}` })
      .click();
    await expect(again).toHaveURL(/\/pets\/[^/]+\/book$/);
  });

  for (const page of [business, shelter, founder, adopter, guardian])
    await page.context().close();
});
