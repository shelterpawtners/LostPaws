import { formatMoneyMinor } from "./currency";

function positiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

export function benefitDescription(benefit: unknown): string | null {
  if (!benefit || typeof benefit !== "object" || !("kind" in benefit))
    return null;

  const fields = benefit as Record<string, unknown>;
  const percent = fields.percent_bps;
  const amount = fields.amount_minor;
  const currency = fields.currency_code;
  const quantity = fields.reward_quantity;
  const buy = fields.buy_quantity;
  const discount = fields.get_discount_bps;
  const label = fields.free_item_label;
  const item = typeof label === "string" && label.trim() ? ` (${label})` : "";

  switch (benefit.kind) {
    case "percent_off":
      return positiveInteger(percent) && percent <= 10000
        ? `${percent / 100}% off`
        : null;
    case "amount_off":
      return positiveInteger(amount) &&
        typeof currency === "string" &&
        /^[A-Z]{3}$/.test(currency)
        ? `${formatMoneyMinor(amount, currency)} off`
        : null;
    case "free_item":
      return positiveInteger(quantity)
        ? `Get ${quantity} free ${quantity === 1 ? "item" : "items"}${item}`
        : null;
    case "buy_x_get_y":
      if (
        !positiveInteger(buy) ||
        !positiveInteger(quantity) ||
        !positiveInteger(discount) ||
        discount > 10000
      )
        return null;
      return `Buy ${buy}, get ${quantity} ${discount === 10000 ? "free" : `at ${discount / 100}% off`}${item}`;
    default:
      return null;
  }
}
