import { describe, expect, it } from "vitest";
import { encodeQr, reedSolomonDivisor, reedSolomonRemainder } from "./qr-code";

describe("encodeQr", () => {
  it("computes Reed-Solomon codewords for a known 1-M block", () => {
    // ISO 18004 worked example ("HELLO WORLD", version 1-M).
    const data = [
      32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17,
    ];
    expect(reedSolomonRemainder(data, reedSolomonDivisor(10))).toEqual([
      196, 35, 39, 119, 235, 215, 231, 226, 93, 23,
    ]);
  });

  it("sizes a verify link and draws the three finder patterns", () => {
    const m = encodeQr("https://shelterpawtners.org/verify/SC-4F7A-21QX");
    // 47 bytes need version 4-M (33 x 33); 3-M holds 42.
    expect(m.length).toBe(33);
    for (const [x, y] of [
      [0, 0],
      [26, 0],
      [0, 26],
    ]) {
      expect(m[y][x]).toBe(true);
      expect(m[y + 1][x + 1]).toBe(false);
      expect(m[y + 3][x + 3]).toBe(true);
    }
    expect(m[33 - 8][8]).toBe(true); // the dark module
  });

  it("writes matching format information in both copies", () => {
    const m = encodeQr("SC-4F7A-21QX");
    const size = m.length;
    const first = [0, 1, 2, 3, 4, 5, 7, 8].map((y) => m[y][8]);
    first.push(m[8][7], ...[5, 4, 3, 2, 1, 0].map((x) => m[8][x]));
    const second = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => m[8][size - 1 - i]);
    second.push(...[8, 9, 10, 11, 12, 13, 14].map((i) => m[size - 15 + i][8]));
    expect(first).toEqual(second);
    // Level M: the two ECC bits (14, 13) after unmasking 0x5412 are 0, 0.
    const value =
      first.reduce((acc, on, i) => acc | ((on ? 1 : 0) << i), 0) ^ 0x5412;
    expect(value >>> 13).toBe(0);
  });

  it("refuses text past version 10", () => {
    expect(() => encodeQr("x".repeat(300))).toThrow();
  });
});
