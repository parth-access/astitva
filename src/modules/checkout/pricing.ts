import { assertNonNegativePaise, formatINR, percentOf, type Paise } from "@/lib/money";

/** The store settings that decide what an order costs. */
export type PricingSettings = {
  /** Delivery anywhere else in India: the farthest zone. */
  shippingFlatMinor: Paise;
  /** Same city (same sorting district: the first three digits of the pincode). Null: the state rate. */
  shippingLocalMinor: Paise | null;
  /** Same state. Null: the India rate. */
  shippingStateMinor: Paise | null;
  /** Where parcels leave from. Without both, every order pays the India rate. */
  originPincode: string | null;
  originState: string | null;
  /** Orders at or above this ship free. Null: delivery is always charged. */
  freeShippingThresholdMinor: Paise | null;
  /** Packaging, once per order, on every order: free delivery doesn't waive it. 0: none. */
  packagingMinor: Paise;
};

type SettingsRow = {
  shippingFlatMinor: number;
  shippingLocalMinor: number | null;
  shippingStateMinor: number | null;
  originPincode: string | null;
  originState: string | null;
  freeShippingThresholdMinor: number | null;
  packagingMinor: number;
};
const num = (v: number | null | undefined) => (v == null ? null : Number(v));

/** The pricing settings from the settings row (also read under lock when an order is placed). */
export function pricingFrom(s: SettingsRow | undefined): PricingSettings {
  return {
    shippingFlatMinor: Number(s?.shippingFlatMinor ?? 0),
    shippingLocalMinor: num(s?.shippingLocalMinor),
    shippingStateMinor: num(s?.shippingStateMinor),
    originPincode: s?.originPincode ?? null,
    originState: s?.originState ?? null,
    freeShippingThresholdMinor: num(s?.freeShippingThresholdMinor),
    packagingMinor: Number(s?.packagingMinor ?? 0),
  };
}

/** Where an order goes: enough to tell how far. */
export type Destination = { pincode: string; state: string };
export type Zone = "local" | "state" | "india";

export const ZONE_NAMES: Record<Zone, string> = { local: "in our city", state: "in our state", india: "across India" };

const sameState = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** How far a parcel travels: same sorting district, same state, or further. */
export function zoneOf(s: PricingSettings, to: Destination): Zone {
  if (!s.originPincode || !s.originState) return "india";
  if (/^\d{6}$/.test(to.pincode) && to.pincode.slice(0, 3) === s.originPincode.slice(0, 3)) return "local";
  if (sameState(to.state, s.originState)) return "state";
  return "india";
}

/** What a zone pays: a nearer zone without its own rate pays the next one out. */
export function zoneRate(s: PricingSettings, zone: Zone): Paise {
  const state = s.shippingStateMinor ?? s.shippingFlatMinor;
  if (zone === "local") return s.shippingLocalMinor ?? state;
  return zone === "state" ? state : s.shippingFlatMinor;
}

/** The zones with their rates, nearest first; one entry when every zone pays the same. */
export function deliveryRates(s: PricingSettings): { zone: Zone; minor: Paise }[] {
  const all = s.originPincode && s.originState ? (["local", "state", "india"] as const) : (["india"] as const);
  const rates = all.map((zone) => ({ zone, minor: zoneRate(s, zone) }));
  return rates.every((r) => r.minor === rates[0]!.minor) ? [{ zone: "india", minor: rates[0]!.minor }] : rates;
}

const cheapest = (s: PricingSettings) => Math.min(...deliveryRates(s).map((r) => r.minor));
const isFree = (s: PricingSettings) => deliveryRates(s).every((r) => r.minor === 0);

/** What delivery costs, in one line for buyers, from the same settings checkout charges by. */
export function deliveryLine(s: PricingSettings): string {
  const packaging = s.packagingMinor > 0 ? `, plus ${formatINR(s.packagingMinor)} packaging per order` : "";
  if (isFree(s)) return `Free delivery across India${packaging}`;
  const free = s.freeShippingThresholdMinor !== null ? `, free on orders of ${formatINR(s.freeShippingThresholdMinor)} or more` : "";
  if (deliveryRates(s).length === 1) return `Delivery ${formatINR(s.shippingFlatMinor)} anywhere in India${free}${packaging}`;
  return `Delivery from ${formatINR(cheapest(s))}, depending on how far you live from us${free}${packaging}`;
}

/** "₹60 in our city · ₹90 in our state · ₹150 across India"; null when every zone pays the same. */
export function deliveryRatesLine(s: PricingSettings): string | null {
  const rates = deliveryRates(s);
  return rates.length > 1 ? rates.map((r) => `${r.minor ? formatINR(r.minor) : "Free"} ${ZONE_NAMES[r.zone]}`).join(" · ") : null;
}

/** What delivery to `to` costs on pieces worth `goodsMinor` (after any discount). */
export function shippingFor(s: PricingSettings, goodsMinor: Paise, to: Destination): Paise {
  if (s.freeShippingThresholdMinor !== null && goodsMinor >= s.freeShippingThresholdMinor) return 0;
  return zoneRate(s, zoneOf(s, to));
}

export type OrderTotals = {
  subtotalMinor: Paise;
  discountMinor: Paise;
  shippingMinor: Paise;
  packagingMinor: Paise;
  totalMinor: Paise;
};

/** A discount code's effect: a share of the pieces (basis points) or a fixed amount off them. */
export type DiscountRule = { kind: "percent" | "amount"; value: number };

/** What a rule takes off a subtotal: never more than the pieces cost. */
export function discountOn(subtotalMinor: Paise, rule: DiscountRule | null): Paise {
  if (!rule) return 0;
  // A percentage is rounded to whole rupees (₹3,149, not ₹3,149.10), half up.
  const off = rule.kind === "percent" ? Math.round(percentOf(subtotalMinor, rule.value) / 100) * 100 : rule.value;
  return Math.min(subtotalMinor, Math.max(0, off));
}

/**
 * What an order costs. Prices are tax-inclusive, so nothing is added for GST.
 * Called on the server with prices read from the database, never from the browser.
 * Without a destination (the bag, before an address) delivery is counted at
 * the cheapest rate; placing the order always passes one.
 */
export function priceOrder(
  lines: readonly { unitPriceMinor: Paise; quantity: number }[],
  settings: PricingSettings,
  discount: DiscountRule | null = null,
  to: Destination | null = null,
): OrderTotals {
  const subtotalMinor = lines.reduce((sum, l) => {
    assertNonNegativePaise(l.unitPriceMinor, "unit price");
    if (!Number.isInteger(l.quantity) || l.quantity < 1) throw new RangeError(`Invalid quantity ${l.quantity}`);
    return sum + l.unitPriceMinor * l.quantity;
  }, 0);
  const discountMinor = discountOn(subtotalMinor, discount);
  // Free shipping is earned on what the pieces cost after the discount.
  const goods = subtotalMinor - discountMinor;
  const free = settings.freeShippingThresholdMinor !== null && goods >= settings.freeShippingThresholdMinor;
  const shippingMinor = subtotalMinor === 0 || free ? 0 : to ? shippingFor(settings, goods, to) : cheapest(settings);
  // Packaging is charged on every order, free delivery or not.
  const packagingMinor = subtotalMinor === 0 ? 0 : settings.packagingMinor;
  assertNonNegativePaise(packagingMinor, "packaging");
  return { subtotalMinor, discountMinor, shippingMinor, packagingMinor, totalMinor: goods + shippingMinor + packagingMinor };
}

/** "₹X more for free shipping", as paise; null when not applicable. */
export function untilFreeShipping(subtotalMinor: Paise, settings: PricingSettings): Paise | null {
  if (settings.freeShippingThresholdMinor === null || isFree(settings)) return null;
  const gap = settings.freeShippingThresholdMinor - subtotalMinor;
  return gap > 0 ? gap : null;
}
