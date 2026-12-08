import { describe, expect, it } from "vitest";
import {
  actionError,
  evidenceFileError,
  formatDate,
} from "./passport-lifecycle";
import {
  invitationPath,
  invitationReturn,
  invitationToken,
} from "./guardianship-invitation-link";
import { signInReturnPath } from "./sign-in-return";

describe("guardianship invitation links", () => {
  const token = "ab".repeat(32);

  it("keeps the token in a fragment and retains it for sign-in", () => {
    const url = new URL(invitationReturn(token), "https://example.invalid");
    expect(url.pathname).toBe(invitationPath);
    expect(url.search).toBe("");
    expect(invitationToken(url.hash)).toBe(token);
    expect(signInReturnPath(invitationPath, url.hash)).toBe(
      invitationReturn(token),
    );
    expect(signInReturnPath(invitationReturn(token))).toBe(
      invitationReturn(token),
    );
  });

  it.each([
    "#invite=bad",
    "#invite=" + "ab".repeat(32) + "\n",
    "#invite=//other.example",
    "#access_token=secret",
  ])("refuses an invalid invitation fragment %s", (hash) => {
    expect(invitationToken(hash)).toBeUndefined();
    expect(signInReturnPath(invitationPath, hash)).toBe("/dashboard");
  });
});

describe("DB-1 B refusals", () => {
  it("uses the permission code without disclosing the server's details", () => {
    expect(
      actionError(
        { code: "42501", message: "private details" },
        "Primary Guardian access is required.",
      ),
    ).toEqual({
      message: "Primary Guardian access is required.",
      stale: false,
    });
  });

  it.each(["22023", "23514", "23505"])(
    "shows actionable refusals for %s",
    (code) => {
      expect(
        actionError(
          { code, message: "Check your entry." },
          "Permission denied.",
        ).message,
      ).toBe("Check your entry.");
    },
  );

  it("distinguishes a stale change and keeps unknown server details private", () => {
    expect(actionError({ code: "40001" }, "").stale).toBe(true);
    expect(actionError({ message: "secret" }, "").message).not.toContain(
      "secret",
    );
  });

  it("keeps date-only data on the recorded calendar date", () => {
    expect(formatDate("2026-01-02")).toBe("Jan 2, 2026");
  });

  it("rejects unsupported or oversized evidence before upload", () => {
    expect(
      evidenceFileError({ type: "application/pdf", size: 10 * 1024 * 1024 }),
    ).toBe("");
    expect(evidenceFileError({ type: "image/svg+xml", size: 40 })).toContain(
      "PDF, JPEG or PNG",
    );
    expect(
      evidenceFileError({ type: "image/png", size: 10 * 1024 * 1024 + 1 }),
    ).toContain("10 MB");
    expect(evidenceFileError({ type: "image/png", size: 0 })).toContain(
      "empty",
    );
  });
});
