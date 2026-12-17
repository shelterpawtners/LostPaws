import { expect, it } from "vitest";
import * as ui from "./index";

it("re-exports the promoted form and loading components", () => {
  for (const k of [
    "FormStatus",
    "FormSteps",
    "FormStep",
    "LoadingState",
    "Notice",
    "Tabs",
  ]) {
    expect(typeof (ui as Record<string, unknown>)[k]).toBe("function");
  }
});
