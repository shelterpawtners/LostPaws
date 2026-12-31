/**
 * The Marketplace map. Streets and address ranges are our own files,
 * built from US Census TIGER/Line by scripts/maps/build-royal-oak-map.py, so
 * the map asks no outside service and sends nothing about the visitor.
 * A pin is placed along its block, from the business's confirmed address.
 */
import type { PublicShopAddress } from "./shop-address";

export type CityMapData = {
  source: string;
  width: number;
  height: number;
  boundary: number[][];
  names: string[];
  /** [class, name index or -1, x, y, x, y, ...] in metres. */
  roads: [number, number, number[]][];
};

type Side = [from: number, to: number, zip: string];
export type CityMapAddresses = {
  streets: Record<string, [Side[], number[]][]>;
};

export type MapPoint = { x: number; y: number };

const words: Record<string, string> = {
  NORTH: "N",
  SOUTH: "S",
  EAST: "E",
  WEST: "W",
  STREET: "ST",
  ROAD: "RD",
  AVENUE: "AVE",
  AV: "AVE",
  BOULEVARD: "BLVD",
  DRIVE: "DR",
  COURT: "CT",
  LANE: "LN",
  PLACE: "PL",
  HIGHWAY: "HWY",
  PARKWAY: "PKWY",
  ELEVEN: "11",
  TWELVE: "12",
  THIRTEEN: "13",
  FOURTEEN: "14",
  TEN: "10",
  NINE: "9",
};
const directions = ["", "N ", "S ", "E ", "W "];

/** "415 S. Washington Avenue, Suite 2" → number 415 on "S WASHINGTON AVE". */
export function parseStreet(line: string) {
  const match = /^\s*(\d+)\s+(.+)$/.exec(line.split(/,|#/)[0]);
  if (!match) return null;
  const street = match[2]
    .toUpperCase()
    .replace(/[.]/g, "")
    .replace(/\s+(SUITE|STE|UNIT|APT|BLDG)\b.*$/, "")
    .trim()
    .split(/\s+/)
    .map((word) => words[word] ?? word)
    .join(" ");
  return street ? { number: Number(match[1]), street } : null;
}

function along(line: number[], share: number): MapPoint {
  const lengths: number[] = [];
  for (let i = 2; i < line.length; i += 2)
    lengths.push(Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]));
  let left = share * lengths.reduce((sum, value) => sum + value, 0);
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] || i === lengths.length - 1) {
      const part = lengths[i] ? Math.min(left / lengths[i], 1) : 0;
      const at = i * 2;
      return {
        x: line[at] + (line[at + 2] - line[at]) * part,
        y: line[at + 1] + (line[at + 3] - line[at + 1]) * part,
      };
    }
    left -= lengths[i];
  }
  return { x: line[0], y: line[1] };
}

/**
 * Where an address is on the map, or null when it is not in the mapped area or
 * could be either of two streets. Never a guess between streets.
 */
export function locateAddress(
  data: CityMapAddresses,
  address: Pick<PublicShopAddress, "street" | "postal">,
): MapPoint | null {
  const parsed = parseStreet(address.street);
  if (!parsed) return null;
  const { number, street } = parsed;
  const zip = address.postal.slice(0, 5);
  // "400 Main St" may be written without the N or S the street has.
  const names = /^[NSEW] /.test(street)
    ? [street]
    : directions.map((direction) => direction + street);
  const found: MapPoint[] = [];
  for (const name of names) {
    for (const [sides, line] of data.streets[name] ?? []) {
      const side = sides.find(
        ([from, to, code]) =>
          code === zip &&
          number >= Math.min(from, to) &&
          number <= Math.max(from, to) &&
          (number % 2 === from % 2 || from % 2 !== to % 2),
      );
      if (!side) continue;
      const [from, to] = side;
      found.push(
        along(line, from === to ? 0.5 : (number - from) / (to - from)),
      );
      break;
    }
  }
  return found.length === 1 ? found[0] : null;
}
