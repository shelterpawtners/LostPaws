import { describe, expect, it } from "vitest";
import { heldEvents, totals, type Fact, type Ledger } from "./ledger";
import {
  allFulfilled,
  campaign,
  captured,
  confirmed,
  open,
  order,
  refunded,
  remitted,
  send,
  usd,
} from "./test-support";

/** Small seeded PRNG (mulberry32) so every failure can be reproduced. */
function random(seed: number) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const facts: Fact[] = [
  captured(),
  ...allFulfilled,
  remitted("a"),
  confirmed("a"),
  remitted("b", "fee"),
  remitted("c", "match"),
  confirmed("c", "match"),
  refunded("d"),
  { type: "chargeback_opened", chargebackId: "cb", amount: usd(7200) },
  { type: "chargeback_closed", chargebackId: "cb", outcome: "won" },
];

const start = () => open(order({ matchCampaigns: [campaign()] }));

function deliver(next: () => number): Ledger {
  // Every fact once, plus replays under the same id and restatements under new ids.
  const queue = facts.map((fact, i) => ({ fact, id: `e${i}` }));
  for (let i = 0; i < 20; i++) {
    const pick = Math.floor(next() * facts.length);
    const id = next() < 0.5 ? `e${pick}` : `again-${i}`;
    queue.push({ fact: facts[pick], id });
  }
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [queue[i], queue[j]] = [queue[j], queue[i]];
  }
  return queue.reduce((l, { fact, id }) => send(l, fact, id).ledger, start());
}

describe("any delivery order with replays", () => {
  const expected = totals(
    facts.reduce((l, fact, i) => send(l, fact, `e${i}`).ledger, start()),
  );

  it("reaches the same totals with no duplicate accrual", () => {
    for (let seed = 1; seed <= 150; seed++) {
      const ledger = deliver(random(seed));
      const keys = ledger.entries.flatMap((e) =>
        e.type === "accrual" ? [`${e.lineId}:${e.kind}`] : [],
      );
      expect(new Set(keys).size, `seed ${seed}`).toBe(keys.length);
      expect(heldEvents(ledger), `seed ${seed}`).toEqual([]);
      expect(totals(ledger), `seed ${seed}`).toEqual(expected);
    }
  }, 30_000);
});
