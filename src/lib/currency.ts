const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  currencySign: "accounting",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatMoneyMinor(amountMinor: number, currencyCode = "USD") {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new TypeError("Money must be supplied as integer minor units.");
  }
  if (currencyCode === "USD") return usd.format(amountMinor / 100);
  const formatter = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currencyCode,
    currencySign: "accounting",
    currencyDisplay: "code",
  });
  const { maximumFractionDigits = 2 } = formatter.resolvedOptions();
  return formatter.format(amountMinor / 10 ** maximumFractionDigits);
}

/** What a person typed ("25", "$1,250.50") as integer minor units: null when
 * blank, undefined when it is not an amount in that currency. */
export function parseMoneyMinor(
  text: string,
  currencyCode = "USD",
): number | null | undefined {
  if (!text.trim()) return null;
  const code = currencyCode.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return undefined;
  const { maximumFractionDigits: digits = 2 } = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: code,
  }).resolvedOptions();
  const match = /^\$?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d*))?$/.exec(text.trim());
  if (!match || (match[2] ?? "").length > digits) return undefined;
  const minor = Number(
    match[1].replaceAll(",", "") + (match[2] ?? "").padEnd(digits, "0"),
  );
  return Number.isSafeInteger(minor) ? minor : undefined;
}
