import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadOrReload } from "./lazy-page";

const failure = new TypeError(
  "Failed to fetch dynamically imported module: /assets/Page-abc.js",
);
const fail = () => Promise.reject(failure);
const reload = vi.fn();

function stubBrowser({ onLine = true, blocked = false } = {}) {
  const stored = new Map<string, string>();
  vi.stubGlobal("navigator", { onLine });
  vi.stubGlobal("window", {
    location: { pathname: "/pets", reload },
    sessionStorage: {
      getItem: (key: string) => {
        if (blocked) throw new Error("blocked");
        return stored.get(key) ?? null;
      },
      setItem: (key: string, value: string) => stored.set(key, value),
    },
  });
}

/** Resolves to "waiting" when the load neither settles nor throws. */
const outcome = (load: Promise<unknown>) =>
  Promise.race([
    load.then(
      () => "loaded",
      () => "failed",
    ),
    new Promise((resolve) => setTimeout(() => resolve("waiting"), 5)),
  ]);

describe("loadOrReload", () => {
  beforeEach(() => reload.mockReset());
  afterEach(() => vi.unstubAllGlobals());

  it("passes a loaded page through", async () => {
    stubBrowser();
    await expect(loadOrReload(async () => "page")).resolves.toBe("page");
    expect(reload).not.toHaveBeenCalled();
  });

  it("reloads once, then reports the failure instead of looping", async () => {
    stubBrowser();
    expect(await outcome(loadOrReload(fail))).toBe("waiting");
    await expect(loadOrReload(fail)).rejects.toBe(failure);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it.each([{ onLine: false }, { blocked: true }])(
    "does not reload when %o",
    async (browser) => {
      stubBrowser(browser);
      await expect(loadOrReload(fail)).rejects.toBe(failure);
      expect(reload).not.toHaveBeenCalled();
    },
  );
});
