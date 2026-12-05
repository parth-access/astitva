import { describe, expect, it } from "vitest";
import { formatMobile, normaliseMobile } from "../../src/lib/india";
import { parseCheckoutForm } from "../../src/modules/checkout/input";
import { deliveryLine, deliveryRates, discountOn, priceOrder, shippingFor, untilFreeShipping, zoneOf } from "../../src/modules/checkout/pricing";
import { isOrderLinkKey, orderLinkKey } from "../../src/modules/orders/links";

describe("delivery by distance", () => {
  const zoned = {
    shippingFlatMinor: 15_000,
    shippingLocalMinor: 6_000,
    shippingStateMinor: 9_000,
    originPincode: "302017",
    originState: "Rajasthan",
    freeShippingThresholdMinor: 500_000,
    packagingMinor: 0,
  };
  const jaipur = { pincode: "302004", state: "Rajasthan" };
  const udaipur = { pincode: "313001", state: "rajasthan " };
  const pune = { pincode: "411001", state: "Maharashtra" };

  it("finds the zone from the pincode's district and the state", () => {
    expect(zoneOf(zoned, jaipur)).toBe("local");
    expect(zoneOf(zoned, udaipur)).toBe("state");
    expect(zoneOf(zoned, pune)).toBe("india");
    expect(zoneOf({ ...zoned, originPincode: null }, jaipur)).toBe("india");
  });

  it("charges each zone its rate, and nothing over the free line", () => {
    expect(shippingFor(zoned, 300_000, jaipur)).toBe(6_000);
    expect(shippingFor(zoned, 300_000, udaipur)).toBe(9_000);
    expect(shippingFor(zoned, 300_000, pune)).toBe(15_000);
    expect(shippingFor(zoned, 500_000, pune)).toBe(0);
  });

  it("lets a nearer zone without a rate pay the next one out", () => {
    expect(shippingFor({ ...zoned, shippingLocalMinor: null }, 1, jaipur)).toBe(9_000);
    expect(shippingFor({ ...zoned, shippingLocalMinor: null, shippingStateMinor: null }, 1, jaipur)).toBe(15_000);
  });

  it("prices an order to its destination", () => {
    expect(priceOrder([{ unitPriceMinor: 300_000, quantity: 1 }], zoned, null, pune).shippingMinor).toBe(15_000);
    // No address yet: the cheapest rate.
    expect(priceOrder([{ unitPriceMinor: 300_000, quantity: 1 }], zoned).shippingMinor).toBe(6_000);
  });

  it("says so in one line", () => {
    expect(deliveryLine(zoned)).toBe("Delivery from ₹60, depending on how far you live from us, free on orders of ₹5,000 or more");
    expect(deliveryRates({ ...zoned, shippingLocalMinor: 15_000, shippingStateMinor: 15_000 })).toEqual([{ zone: "india", minor: 15_000 }]);
    expect(deliveryLine({ ...zoned, shippingFlatMinor: 0, shippingLocalMinor: 0, shippingStateMinor: 0 })).toBe("Free delivery across India");
  });
});

describe("packaging", () => {
  const s = {
    shippingFlatMinor: 9_900,
    shippingLocalMinor: null,
    shippingStateMinor: null,
    originPincode: null,
    originState: null,
    freeShippingThresholdMinor: 500_000,
    packagingMinor: 3_000,
  };

  it("is charged once per order, even when delivery is free", () => {
    expect(priceOrder([{ unitPriceMinor: 100_000, quantity: 2 }], s)).toMatchObject({ shippingMinor: 9_900, packagingMinor: 3_000, totalMinor: 212_900 });
    expect(priceOrder([{ unitPriceMinor: 600_000, quantity: 1 }], s)).toMatchObject({ shippingMinor: 0, packagingMinor: 3_000, totalMinor: 603_000 });
  });

  it("says so in the delivery line", () => {
    expect(deliveryLine({ ...s, shippingFlatMinor: 0 })).toBe("Free delivery across India, plus ₹30 packaging per order");
  });
});

describe("priceOrder", () => {
  const settings = {
    shippingFlatMinor: 9_900,
    shippingLocalMinor: null,
    shippingStateMinor: null,
    originPincode: null,
    originState: null,
    freeShippingThresholdMinor: 500_000,
    packagingMinor: 0,
  };

  it("adds shipping below the free-shipping line", () => {
    expect(priceOrder([{ unitPriceMinor: 349_900, quantity: 1 }], settings)).toEqual({
      subtotalMinor: 349_900,
      discountMinor: 0,
      shippingMinor: 9_900,
      packagingMinor: 0,
      totalMinor: 359_800,
    });
  });

  it("ships free at the line", () => {
    expect(priceOrder([{ unitPriceMinor: 250_000, quantity: 2 }], settings)).toEqual({
      subtotalMinor: 500_000,
      discountMinor: 0,
      shippingMinor: 0,
      packagingMinor: 0,
      totalMinor: 500_000,
    });
  });

  it("takes a discount off the pieces, and judges free shipping after it", () => {
    // 10% off ₹5,000 is ₹4,500: below the ₹5,000 line, so shipping is charged again.
    expect(priceOrder([{ unitPriceMinor: 250_000, quantity: 2 }], settings, { kind: "percent", value: 1000 })).toEqual({
      subtotalMinor: 500_000,
      discountMinor: 50_000,
      shippingMinor: 9_900,
      packagingMinor: 0,
      totalMinor: 459_900,
    });
    // A fixed amount never takes more than the pieces cost.
    expect(priceOrder([{ unitPriceMinor: 30_000, quantity: 1 }], settings, { kind: "amount", value: 50_000 })).toMatchObject({
      discountMinor: 30_000,
      totalMinor: 9_900,
    });
    // 15% of ₹3,499 is ₹524.85: rounded to ₹525.
    expect(discountOn(349_900, { kind: "percent", value: 1500 })).toBe(52_500);
    expect(discountOn(349_900, { kind: "percent", value: 1000 })).toBe(35_000);
  });

  it("refuses fractions of paise and empty quantities", () => {
    expect(() => priceOrder([{ unitPriceMinor: 10.5, quantity: 1 }], settings)).toThrow();
    expect(() => priceOrder([{ unitPriceMinor: 100, quantity: 0 }], settings)).toThrow();
  });

  it("says how far from free shipping, only when there is a charge to avoid", () => {
    expect(untilFreeShipping(349_900, settings)).toBe(150_100);
    expect(untilFreeShipping(600_000, settings)).toBeNull();
    expect(untilFreeShipping(100, { ...settings, shippingFlatMinor: 0 })).toBeNull();
  });
});

describe("mobile numbers", () => {
  it("accepts the ways people type them", () => {
    for (const typed of ["9812345678", "+91 98123 45678", "098123-45678", "91 9812345678"]) expect(normaliseMobile(typed)).toBe("9812345678");
  });
  it("refuses landlines and short numbers", () => {
    for (const typed of ["0130 2212345", "12345", "5812345678"]) expect(normaliseMobile(typed)).toBeNull();
  });
  it("formats for reading", () => {
    expect(formatMobile("9812345678")).toBe("+91 98123 45678");
  });
});

describe("parseCheckoutForm", () => {
  const valid = {
    name: "Asha Rao",
    phone: "+91 98123 45678",
    email: " Asha@Example.com ",
    line1: "12 Model Town",
    city: "Sonipat",
    state: "Haryana",
    pincode: "131001",
    key: "6f1c0a52-7d0e-4c4f-9d8e-2b1f0a3c5d7e",
  };
  const form = (fields: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.append(k, v);
    return f;
  };

  it("requires an email, for the receipt and updates", () => {
    for (const email of ["", "   ", "not-an-email"]) {
      const r = parseCheckoutForm(form({ ...valid, email }));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.email).toMatch(/email address/);
    }
    const missing: Record<string, string> = { ...valid };
    delete missing.email;
    expect(parseCheckoutForm(form(missing)).ok).toBe(false);
  });

  it("builds the address snapshot", () => {
    const r = parseCheckoutForm(form(valid));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.contact).toEqual({ name: "Asha Rao", phone: "9812345678", email: "asha@example.com" });
    expect(r.data.address).toEqual({
      recipientName: "Asha Rao",
      phone: "9812345678",
      line1: "12 Model Town",
      city: "Sonipat",
      state: "Haryana",
      pincode: "131001",
      countryCode: "IN",
    });
  });

  it("reports every bad field at once", () => {
    const r = parseCheckoutForm(form({ ...valid, phone: "123", pincode: "01234", state: "Narnia", name: " " }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errors).sort()).toEqual(["name", "phone", "pincode", "state"]);
  });

  it("sends the order to a saved address, whatever the form's address fields say", () => {
    const saved = { recipientName: "Meera Rao", phone: "9876543210", line1: "4 Lake Road", city: "Pune", state: "Maharashtra", pincode: "411001", countryCode: "IN" as const };
    const r = parseCheckoutForm(form({ ...valid, line1: "", pincode: "nope", state: "" }), saved);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.address).toEqual(saved);
    expect(r.data.contact.name).toBe("Asha Rao");
  });

  it("ignores any amount sent with the form", () => {
    const r = parseCheckoutForm(form({ ...valid, totalMinor: "1" }));
    expect(r.ok && "totalMinor" in r.data).toBe(false);
  });
});

describe("order links", () => {
  it("opens only with the order's own key", () => {
    const key = orderLinkKey("order-a", "s".repeat(32));
    expect(isOrderLinkKey("order-a", key, "s".repeat(32))).toBe(true);
    expect(isOrderLinkKey("order-b", key, "s".repeat(32))).toBe(false);
    expect(isOrderLinkKey("order-a", key, "t".repeat(32))).toBe(false);
    expect(isOrderLinkKey("order-a", null, "s".repeat(32))).toBe(false);
  });
});
