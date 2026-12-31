import { describe, expect, it } from "vitest";
import { termsChanges } from "./terms-changes";

describe("termsChanges", () => {
  it("shows a changed line as removed, then added, and keeps the order", () => {
    expect(
      termsChanges(
        "Title\n\nHonor each code.\nReport monthly.",
        "Title\nHonor every code.\n\nReport monthly.\nA new rule.",
      ),
    ).toEqual([
      { kind: "removed", text: "Honor each code." },
      { kind: "added", text: "Honor every code." },
      { kind: "added", text: "A new rule." },
    ]);
  });

  it("ignores blank lines and spacing at the ends", () => {
    expect(termsChanges("One\r\n\r\nTwo", " One \nTwo\n")).toEqual([]);
  });

  it("handles an empty side", () => {
    expect(termsChanges("", "One")).toEqual([{ kind: "added", text: "One" }]);
    expect(termsChanges("One", "")).toEqual([{ kind: "removed", text: "One" }]);
  });
});
