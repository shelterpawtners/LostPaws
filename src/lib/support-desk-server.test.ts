import { describe, expect, it } from "vitest";
import {
  makeIdentify,
  secondStepDone,
} from "../../supabase/functions/helpdesk/identify";
import {
  deskPath,
  scrubContext,
} from "../../supabase/functions/helpdesk/request";

const token = (aal: string) => `x.${btoa(JSON.stringify({ aal }))}.y`;
const user = {
  id: "u1",
  email: "a@example.test",
  email_confirmed_at: "2027-01-01",
  user_metadata: { support_agent: true },
};
const ask = (cookie: string) =>
  new Request("https://example.test/", { headers: { cookie } });

describe("support desk server", () => {
  it("takes the agent flag only from service-role data", async () => {
    const identify = makeIdentify(async () => user);
    expect((await identify(ask("sp_support_session=t")))?.isAgent).toBe(false);
    expect(await identify(ask("other=1"))).toBeNull();
  });

  it("requires the second sign-in step when the account has one", () => {
    const protectedUser = { ...user, factors: [{ status: "verified" }] };
    expect(secondStepDone(token("aal1"), protectedUser)).toBe(false);
    expect(secondStepDone(token("aal2"), protectedUser)).toBe(true);
    expect(secondStepDone("nonsense", protectedUser)).toBe(false);
  });

  it("keeps codes in page addresses out of requests", () => {
    const body = {
      body: "help",
      context: {
        url: "https://example.test/claim?code=ABC#access_token=1",
        errors: ["x"],
        locale: "en",
      },
    };
    expect(scrubContext(body)).toEqual({
      body: "help",
      context: { url: "https://example.test/claim", locale: "en" },
    });
  });

  it("maps the function's address to the site's", () => {
    expect(deskPath("/helpdesk/widget/session")).toBe(
      "/api/helpdesk/widget/session",
    );
    expect(deskPath("/functions/v1/helpdesk/health/")).toBe(
      "/api/helpdesk/health/",
    );
    expect(deskPath("/helpdesk-other")).toBe("/helpdesk-other");
  });
});
