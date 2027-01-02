// The Store cart (issue 607). It lives in this browser; the server prices it again
// at checkout. Hidden until VITE_STORE_CHECKOUT is "true" at build.
import { useSyncExternalStore } from "react";

export const storeCheckoutEnabled =
  import.meta.env.VITE_STORE_CHECKOUT === "true";

export type CartLine = {
  productId: string;
  slug: string;
  name: string;
  priceMinor: number;
  quantity: number;
  size: string;
};

const KEY = "sp-store-cart";
const MAX = 20;
const listeners = new Set<() => void>();
const sameLine = (a: CartLine, b: Pick<CartLine, "productId" | "size">) =>
  a.productId === b.productId && a.size === b.size;
const clamp = (quantity: number) =>
  Math.min(MAX, Math.max(1, Math.trunc(quantity) || 1));

export function withLine(lines: CartLine[], line: CartLine): CartLine[] {
  const found = lines.find((l) => sameLine(l, line));
  if (found)
    return lines.map((l) =>
      l === found
        ? { ...line, quantity: clamp(l.quantity + line.quantity) }
        : l,
    );
  if (lines.length >= MAX) return lines;
  return [...lines, { ...line, quantity: clamp(line.quantity) }];
}

export function withQuantity(
  lines: CartLine[],
  line: CartLine,
  quantity: number,
): CartLine[] {
  return lines.map((l) =>
    sameLine(l, line) ? { ...l, quantity: clamp(quantity) } : l,
  );
}

export const without = (lines: CartLine[], line: CartLine) =>
  lines.filter((l) => !sameLine(l, line));

export const cartTotalMinor = (lines: CartLine[]) =>
  lines.reduce((sum, l) => sum + l.priceMinor * l.quantity, 0);

export const cartCount = (lines: CartLine[]) =>
  lines.reduce((sum, l) => sum + l.quantity, 0);

export function parseCart(raw: string | null): CartLine[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(value)) return [];
    return value
      .filter(
        (l): l is CartLine =>
          typeof l?.productId === "string" &&
          typeof l.slug === "string" &&
          typeof l.name === "string" &&
          typeof l.size === "string" &&
          Number.isInteger(l.priceMinor) &&
          Number.isInteger(l.quantity),
      )
      .slice(0, MAX);
  } catch {
    return [];
  }
}

let cachedRaw: string | null = null;
let cached: CartLine[] = [];

function readCart() {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return cached;
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = parseCart(raw);
  }
  return cached;
}

export function saveCart(lines: CartLine[]) {
  cached = lines;
  try {
    cachedRaw = JSON.stringify(lines);
    localStorage.setItem(KEY, cachedRaw);
  } catch {
    // Storage is off: the cart lasts while the page is open.
  }
  listeners.forEach((listener) => listener());
}

export const addToCart = (line: CartLine) =>
  saveCart(withLine(readCart(), line));

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export const useCart = () => useSyncExternalStore(subscribe, readCart);
