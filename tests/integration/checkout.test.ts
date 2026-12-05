import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { emailOutbox, orderItems, orders, products, storeSettings, users } from "../../src/db/schema";
import { addToBag, BagError, openBag, readBag, setLineQuantity } from "../../src/modules/bag/service";
import type { CheckoutInput } from "../../src/modules/checkout/input";
import { CheckoutError, placeOrder } from "../../src/modules/checkout/service";
import { cancelOrder, OrderRuleError } from "../../src/modules/orders/service";
import { createVariant, hasDb, makeDb, movementSum, onHand, payOrder, resetData } from "./helpers";

function buyer(overrides: Partial<CheckoutInput["contact"]> = {}, key = randomUUID()): CheckoutInput {
  const contact = { name: "Asha Rao", phone: "9812345678", email: "asha@example.com", ...overrides };
  return {
    idempotencyKey: key,
    contact,
    address: { recipientName: contact.name, phone: contact.phone, line1: "12 Model Town", city: "Sonipat", state: "Haryana", pincode: "131001", countryCode: "IN" },
    note: null,
  };
}

async function expectCheckout(p: Promise<unknown>, code: CheckoutError["code"]) {
  const err = await p.catch((e: unknown) => e);
  expect(err).toBeInstanceOf(CheckoutError);
  expect((err as CheckoutError).code).toBe(code);
}

describe.skipIf(!hasDb)("bag and checkout", () => {
  const db = makeDb(8);
  let adminId: string;

  const settings = (set: Partial<typeof storeSettings.$inferInsert>) =>
    db.insert(storeSettings).values({ id: 1, ...set }).onConflictDoUpdate({ target: storeSettings.id, set });

  async function bagWith(variantId: string, quantity = 1) {
    const bag = await openBag(db, null);
    await addToBag(db, bag.id, variantId, quantity);
    return bag.id;
  }

  beforeEach(async () => {
    await resetData(db);
    await db.delete(storeSettings);
    await settings({ orderingOpen: true, shippingFlatMinor: 0 });
    const [u] = await db.insert(users).values({ name: "Krishna", email: "k@example.com" }).returning();
    adminId = u!.id;
  });
  afterAll(async () => {
    await db.$client.end();
  });

  it("keeps a bag against a token and refuses more than is in stock", async () => {
    const v = await createVariant(db, { onHand: 2, priceMinor: 349_900 });
    const bag = await openBag(db, null);
    expect(bag.newToken).toBeTruthy();
    expect((await openBag(db, bag.newToken)).id).toBe(bag.id);

    await addToBag(db, bag.id, v.id);
    await addToBag(db, bag.id, v.id);
    const err = await addToBag(db, bag.id, v.id).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BagError);
    expect(err).toMatchObject({ code: "not_enough", available: 2 });

    const read = await readBag(db, bag.id);
    expect(read).toMatchObject({ count: 2, subtotalMinor: 699_800, hasProblems: false });
    await setLineQuantity(db, bag.id, read.lines[0]!.id, 1);
    expect((await readBag(db, bag.id)).count).toBe(1);

    const draft = await createVariant(db, { onHand: 1, status: "draft" });
    await expect(addToBag(db, bag.id, draft.id)).rejects.toMatchObject({ code: "unavailable" });
  });

  it("charges delivery by distance and packaging on every order, and saves both on the order", async () => {
    // Parcels leave Sonipat (131…, Haryana): the buyer in buyer() is in the same city.
    await settings({
      shippingFlatMinor: 15_000,
      shippingLocalMinor: 6_000,
      shippingStateMinor: 9_000,
      originPincode: "131029",
      originState: "Haryana",
      freeShippingThresholdMinor: 500_000,
      packagingMinor: 3_000,
    });
    const v = await createVariant(db, { onHand: 10, priceMinor: 100_000 });

    const near = await placeOrder(db, await bagWith(v.id), buyer());
    const [local] = await db.select().from(orders).where(eq(orders.id, near.orderId));
    expect(local).toMatchObject({ subtotalMinor: 100_000, shippingMinor: 6_000, packagingMinor: 3_000, totalMinor: 109_000 });

    const far = buyer({ email: "far@example.com" });
    far.address = { ...far.address, city: "Pune", state: "Maharashtra", pincode: "411001" };
    const away = await placeOrder(db, await bagWith(v.id), far);
    expect((await db.select().from(orders).where(eq(orders.id, away.orderId)))[0]).toMatchObject({ shippingMinor: 15_000, packagingMinor: 3_000, totalMinor: 118_000 });

    // Free delivery doesn't waive packaging.
    const big = await placeOrder(db, await bagWith(v.id, 5), buyer({ email: "big@example.com" }));
    expect((await db.select().from(orders).where(eq(orders.id, big.orderId)))[0]).toMatchObject({ shippingMinor: 0, packagingMinor: 3_000, totalMinor: 503_000 });
  });

  it("places an order: prices from the database, stock held, bag kept until it's paid", async () => {
    await settings({ shippingFlatMinor: 9_900, freeShippingThresholdMinor: 1_000_000 });
    const v = await createVariant(db, { onHand: 3, priceMinor: 349_900 });
    const bagId = await bagWith(v.id, 2);

    const placed = await placeOrder(db, bagId, buyer());
    expect(placed.orderNumber).toMatch(/^AST-\d{6}$/);
    const [order] = await db.select().from(orders).where(eq(orders.id, placed.orderId));
    expect(order).toMatchObject({
      orderStatus: "pending_payment",
      paymentMethod: "online",
      paymentStatus: "unpaid",
      subtotalMinor: 699_800,
      shippingMinor: 9_900,
      totalMinor: 709_700,
      contactPhone: "9812345678",
    });
    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, placed.orderId));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ quantity: 2, unitPriceMinor: 349_900, lineTotalMinor: 699_800 });

    expect(await onHand(db, v.id)).toBe(3);
    expect(await db.select().from(emailOutbox)).toHaveLength(0);
    expect((await readBag(db, bagId)).count).toBe(2);
    expect(order!.userId).toBeNull();

    await payOrder(db, placed.orderId);
    expect(await onHand(db, v.id)).toBe(1);
    expect(await movementSum(db, v.id)).toBe(1);
    expect(await db.select().from(emailOutbox)).toHaveLength(1);
    expect((await readBag(db, bagId)).count).toBe(0);
  });

  it("records the signed-in customer, so the order shows in their account", async () => {
    const v = await createVariant(db, { onHand: 1 });
    const [meera] = await db.insert(users).values({ name: "Meera", email: "meera@example.com" }).returning();
    const placed = await placeOrder(db, await bagWith(v.id), buyer({ email: "meera@example.com" }), meera!.id);
    const [order] = await db.select().from(orders).where(eq(orders.id, placed.orderId));
    expect(order!.userId).toBe(meera!.id);
  });

  it("a double tap places one order", async () => {
    const v = await createVariant(db, { onHand: 2 });
    const bagId = await bagWith(v.id);
    const input = buyer();
    const [a, b] = await Promise.all([placeOrder(db, bagId, input), placeOrder(db, bagId, input)]);
    expect(a.orderId).toBe(b.orderId);
    expect([a.repeated, b.repeated].sort()).toEqual([false, true]);
    expect(await db.select().from(orders)).toHaveLength(1);
  });

  it("two buyers for the last piece: exactly one gets it", async () => {
    const v = await createVariant(db, { onHand: 1 });
    const bags = [await bagWith(v.id), await bagWith(v.id)];
    const results = await Promise.allSettled(bags.map((b, i) => placeOrder(db, b, buyer({ phone: `981234567${i}` }))));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(lost.reason).toMatchObject({ code: "unavailable", variantIds: [v.id] });
    expect(await db.select().from(orders)).toHaveLength(1);
    // The loser's bag is untouched, and now shows the line as sold out.
    const loserBag = bags[results.findIndex((r) => r.status === "rejected")]!;
    expect((await readBag(db, loserBag)).hasProblems).toBe(true);
  });

  it("follows the store's rules", async () => {
    const v = await createVariant(db, { onHand: 5, priceMinor: 300_000 });

    await settings({ orderingOpen: false });
    await expectCheckout(placeOrder(db, await bagWith(v.id), buyer()), "ordering_closed");
    await settings({ orderingOpen: true });
    await expectCheckout(placeOrder(db, (await openBag(db, null)).id, buyer()), "empty");

    await settings({ restrictToListedPincodes: true });
    await expectCheckout(placeOrder(db, await bagWith(v.id), buyer()), "pincode");
    await settings({ restrictToListedPincodes: false });

    // Hidden after it went into the bag.
    const hiddenBag = await bagWith(v.id);
    await db.update(products).set({ status: "archived" });
    await expectCheckout(placeOrder(db, hiddenBag, buyer()), "unavailable");
    await db.update(products).set({ status: "active" });

  });

  it("cancelling puts the stock back once", async () => {
    const v = await createVariant(db, { onHand: 2 });
    const placed = await placeOrder(db, await bagWith(v.id, 2), buyer());
    await payOrder(db, placed.orderId);
    expect(await onHand(db, v.id)).toBe(0);

    await expect(cancelOrder(db, placed.orderId, adminId, " ")).rejects.toBeInstanceOf(OrderRuleError);
    await Promise.allSettled([
      cancelOrder(db, placed.orderId, adminId, "Buyer changed her mind"),
      cancelOrder(db, placed.orderId, adminId, "Buyer changed her mind"),
    ]);
    expect(await onHand(db, v.id)).toBe(2);
    expect(await movementSum(db, v.id)).toBe(2);
    const [order] = await db.select().from(orders).where(eq(orders.id, placed.orderId));
    expect(order).toMatchObject({ orderStatus: "cancelled", cancelReason: "Buyer changed her mind" });
  });
});
