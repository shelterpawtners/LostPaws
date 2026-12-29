import { describe, expect, it } from "vitest";
import sql from "../../supabase/migrations/20261229160000_sh1_guardian_details_and_offer_interests.sql?raw";
import { suggestNames, usStates, zipPattern } from "./guardian-details";
import { offerInterests } from "./offer-interests";

describe("Guardian details", () => {
  it("suggests a split only for a two-word name", () => {
    expect(suggestNames(" Rachel  Tester ")).toEqual({
      first_name: "Rachel",
      last_name: "Tester",
    });
    for (const name of ["", "Cher", "Mary Ann Smith", "Ana de la Cruz"])
      expect(suggestNames(name)).toEqual({ first_name: "", last_name: "" });
  });

  it("uses the interest codes and ZIP rule the database accepts", () => {
    const list = sql.match(/offer_interests <@ array\[([^\]]+)\]/)![1]!;
    expect([...list.matchAll(/'(\w+)'/g)].map((match) => match[1])).toEqual(
      offerInterests.map(([code]) => code),
    );
    expect(sql).toContain(`postal_code ~ '^${zipPattern}$'`);
    expect(new Set(usStates).size).toBe(56);
  });
});
