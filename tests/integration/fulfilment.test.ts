import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { adminRoleAssignments, discountCodes, emailOutbox, inventoryMovements, orderEvents, orders, refunds, shipments, storeSettings, users } from "../../src/db/schema";
import { renderEmail } from "../../src/modules/email/templates";
import { addToBag, openBag } from "../../src/modules/bag/service";
import type { CheckoutInput } from "../../src/modules/checkout/input";
import { placeOrder } from "../../src/modules/checkout/service";
import {
  markDelivered,
  markReturnedToOrigin,
  packOrder,
  resolveOrder,
  shipOrder,
  unpackOrder,
} from "../../src/modules/orders/fulfilment";
import { createCode } from "../../src/modules/discounts/service";
import { cancelOrder, OrderRuleError } from "../../src/modules/orders/service";
import { reconcileRefunds, refundableMinor, RefundError, refundOrder } from "../../src/modules/payments/refunds";
import { confirmFromCheckout, handleWebhook, openPayment } from "../../src/modules/payments/service";
import { fakeRazorpay } from "./fake-razorpay";
import { createVariant, expireHolds, hasDb, makeDb, movementSum, onHand, placePaid, resetData } from "./helpers";

const ship = { carrierName: "Delhivery", trackingNumber: "AWB123456", trackingUrl: "https://www.delhivery.com/track/package/AWB123456" };

function buyer(phone = "9812345678"): CheckoutInput {
  return {
    idempotencyKey: randomUUID(),
    contact: { name: "Asha Rao", phone, email: "asha@example.com" },
    address: { recipientName: "Asha Rao", phone, line1: "12 Model Town", city: "Sonipat", state: "Haryana", pincode: "131001", countryCode: "IN" },
    note: null,
  };
}

async function rule(p: Promise<unknown>, Err: typeof OrderRuleError | typeof RefundError = OrderRuleError) {
  const err = await p.catch((e: unknown) => e);
  expect(err).toBeInstanceOf(Err);
  return (err as Error).message;
}

describe.skipIf(!hasDb)("after the order: packing, shipping, returns and refunds", () => {
  const db = makeDb(8);
  let admin: string;

  const orderRow = async (id: string) => (await db.select().from(orders).where(eq(orders.id, id)))[0]!;

  async function paidOnlineOrder(fake: ReturnType<typeof fakeRazorpay>, units = 1) {
    const v = await createVariant(db, { onHand: units, priceMinor: 349_900 });
    const bag = await openBag(db, null);
    await addToBag(db, bag.id, v.id);
    const placed = await placeOrder(db, bag.id, buyer());
    const session = await openPayment(db, fake.rzp, placed.orderId);
    const paid = fake.pay(session.razorpayOrderId);
    await confirmFromCheckout(db, fake.rzp, paid.reply);
    return { v, ...placed, payment: paid.payment, session };
  }

  beforeEach(async () => {
    await resetData(db);
    await db.delete(storeSettings);
    await db.insert(storeSettings).values({ id: 1, orderingOpen: true });
    const [u] = await db.insert(users).values({ name: "Krishna", email: "k@example.com" }).returning();
    admin = u!.id;
  });
  afterAll(async () => {
    await db.$client.end();
  });

  it("pack, ship, deliver, then a refund recorded by hand in two parts", async () => {
    const { orderId } = await paidOnlineOrder(fakeRazorpay());

    await packOrder(db, orderId, admin);
    await unpackOrder(db, orderId, admin);
    expect(await rule(shipOrder(db, orderId, admin, { ...ship, trackingNumber: " " }))).toMatch(/tracking/);
    expect(await rule(shipOrder(db, orderId, admin, { ...ship, trackingUrl: "javascript:alert(1)" }))).toMatch(/https/);
    await shipOrder(db, orderId, admin, ship); // from confirmed: packs and ships
    expect((await orderRow(orderId)).orderStatus).toBe("shipped");
    const [s] = await db.select().from(shipments).where(eq(shipments.orderId, orderId));
    expect(s).toMatchObject({ carrierName: "Delhivery", trackingNumber: "AWB123456", status: "shipped" });
    expect((await db.select().from(emailOutbox).where(eq(emailOutbox.template, "order_shipped"))).length).toBe(1);
    expect(await rule(cancelOrder(db, orderId, admin, "changed mind"))).toMatch(/already left/);

    await markDelivered(db, orderId, admin);
    expect(await orderRow(orderId)).toMatchObject({ orderStatus: "delivered", paymentStatus: "paid" });
    expect(await refundableMinor(db, orderId)).toBe(349_900);

    // Krishna sends money back by UPI herself, in two parts.
    await refundOrder(db, null, orderId, admin, { amountMinor: 100_000, reason: "Loose button", method: "manual_upi", reference: "UPI 4242" });
    expect((await orderRow(orderId)).paymentStatus).toBe("partially_refunded");
    expect(await rule(refundOrder(db, null, orderId, admin, { amountMinor: 300_000, reason: "x", method: "manual_upi" }), RefundError)).toMatch(/At most ₹2,499/);
    await refundOrder(db, null, orderId, admin, { amountMinor: 249_900, reason: "Returned it", method: "manual_bank" });
    expect((await orderRow(orderId)).paymentStatus).toBe("refunded");
    expect(await refundableMinor(db, orderId)).toBe(0);
  });

  it("cancelling an order already part-refunded flags what is still owed", async () => {
    const { orderId } = await paidOnlineOrder(fakeRazorpay());
    await refundOrder(db, null, orderId, admin, { amountMinor: 100_000, reason: "Goodwill", method: "manual_upi", reference: "UPI 1" });
    expect((await orderRow(orderId)).paymentStatus).toBe("partially_refunded");

    await cancelOrder(db, orderId, admin, "Couldn't source the fabric");
    const o = await orderRow(orderId);
    expect(o).toMatchObject({ orderStatus: "cancelled", needsResolution: true });
    expect(o.resolutionNote).toContain("₹2,499");
    expect(await refundableMinor(db, orderId)).toBe(249_900);
  });

  it("an online parcel the courier brings back: stock returns, refund through Razorpay clears the flag", async () => {
    const fake = fakeRazorpay();
    const { v, orderId, payment } = await paidOnlineOrder(fake, 1);
    expect(await onHand(db, v.id)).toBe(0);
    await shipOrder(db, orderId, admin, ship);

    expect(await rule(markReturnedToOrigin(db, orderId, admin, ""))).toMatch(/why/);
    await markReturnedToOrigin(db, orderId, admin, "Buyer unreachable");
    expect(await orderRow(orderId)).toMatchObject({ orderStatus: "returned", needsResolution: true });
    expect(await onHand(db, v.id)).toBe(1);
    expect(await movementSum(db, v.id)).toBe(1);
    const [back] = await db.select().from(inventoryMovements).where(and(eq(inventoryMovements.variantId, v.id), eq(inventoryMovements.movementType, "return_restock")));
    expect(back!.quantityDelta).toBe(1);
    expect((await db.select().from(shipments).where(eq(shipments.orderId, orderId)))[0]!.status).toBe("returned_to_origin");

    const result = await refundOrder(db, fake.rzp, orderId, admin, { amountMinor: 349_900, reason: "Came back undelivered", method: "razorpay" });
    expect(result.status).toBe("succeeded");
    expect(fake.refunds).toMatchObject([{ amount: 349_900, notes: { orderId, refundId: result.refundId } }]);
    expect(await orderRow(orderId)).toMatchObject({ paymentStatus: "refunded", needsResolution: false });
    const [r] = await db.select().from(refunds).where(eq(refunds.orderId, orderId));
    expect(r).toMatchObject({ method: "razorpay", status: "succeeded" });
    expect(r!.providerRefundId).toMatch(/^rfnd_/);
    expect(payment.id).toMatch(/^pay_/);
  });

  it("two clicks on refund can't refund twice; a pending refund is settled by the webhook, once", async () => {
    const fake = fakeRazorpay({ refundStatus: "pending" });
    const { orderId } = await paidOnlineOrder(fake, 2);
    const full = { amountMinor: 349_900, reason: "Changed her mind", method: "razorpay" as const };
    const results = await Promise.allSettled([refundOrder(db, fake.rzp, orderId, admin, full), refundOrder(db, fake.rzp, orderId, admin, full)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(fake.refunds).toHaveLength(1);
    expect((await orderRow(orderId)).paymentStatus).toBe("paid");

    const [r] = await db.select().from(refunds).where(eq(refunds.orderId, orderId));
    expect(r!.status).toBe("initiated");
    const hook = { event: "refund.processed", payload: { refund: { entity: { id: r!.providerRefundId!, payment_id: "pay", amount: 349_900, status: "processed", notes: {} } } } };
    expect(await handleWebhook(db, "evt_r1", hook as never)).toBe("processed");
    expect(await handleWebhook(db, "evt_r1", hook as never)).toBe("duplicate");
    expect(await handleWebhook(db, "evt_r2", hook as never)).toBe("processed"); // a second, different delivery of the same news
    expect((await orderRow(orderId)).paymentStatus).toBe("refunded");
    const events = await db.select().from(orderEvents).where(and(eq(orderEvents.orderId, orderId), eq(orderEvents.eventType, "refund.succeeded")));
    expect(events).toHaveLength(1);
  });

  it("a refund Razorpay refuses is marked failed and can be tried again", async () => {
    const fake = fakeRazorpay();
    const { orderId } = await paidOnlineOrder(fake);
    fake.setRefundAnswer("refused");
    expect(await rule(refundOrder(db, fake.rzp, orderId, admin, { amountMinor: 349_900, reason: "x", method: "razorpay" }), RefundError)).toMatch(/refused/);
    expect((await db.select().from(refunds).where(eq(refunds.orderId, orderId)))[0]!.status).toBe("failed");
    fake.setRefundAnswer("ok");
    await refundOrder(db, fake.rzp, orderId, admin, { amountMinor: 349_900, reason: "x", method: "razorpay" });
    expect((await orderRow(orderId)).paymentStatus).toBe("refunded");
  });

  const ageRefunds = (orderId: string) => db.execute(sql`update refunds set created_at = now() - interval '11 minutes' where order_id = ${orderId}`);

  it("a refund whose answer never came stays pending, can't be repeated, and is settled from Razorpay's records", async () => {
    const fake = fakeRazorpay({ refundAnswer: "timeout" });
    const { orderId } = await paidOnlineOrder(fake);
    const full = { amountMinor: 349_900, reason: "x", method: "razorpay" as const };
    expect(await rule(refundOrder(db, fake.rzp, orderId, admin, full), RefundError)).toMatch(/didn't answer/);
    expect((await db.select().from(refunds).where(eq(refunds.orderId, orderId)))[0]!.status).toBe("initiated");
    // A second click would pay the buyer twice: refused, the pending refund counts.
    fake.setRefundAnswer("ok");
    expect(await rule(refundOrder(db, fake.rzp, orderId, admin, full), RefundError)).toMatch(/all been refunded/);
    expect(fake.refunds).toHaveLength(1);

    expect(await reconcileRefunds(db, fake.rzp)).toBe(0); // too soon to look
    await ageRefunds(orderId);
    expect(await reconcileRefunds(db, fake.rzp)).toBe(1);
    const [r] = await db.select().from(refunds).where(eq(refunds.orderId, orderId));
    expect(r).toMatchObject({ status: "succeeded", providerRefundId: fake.refunds[0]!.id });
    expect((await orderRow(orderId)).paymentStatus).toBe("refunded");
  });

  it("a refund Razorpay never received is failed by the check, and can then be made again", async () => {
    const fake = fakeRazorpay({ refundAnswer: "server_error" });
    const { orderId } = await paidOnlineOrder(fake);
    const full = { amountMinor: 349_900, reason: "x", method: "razorpay" as const };
    expect(await rule(refundOrder(db, fake.rzp, orderId, admin, full), RefundError)).toMatch(/didn't answer/);
    await ageRefunds(orderId);
    expect(await reconcileRefunds(db, fake.rzp)).toBe(1);
    expect((await db.select().from(refunds).where(eq(refunds.orderId, orderId)))[0]!.status).toBe("failed");
    fake.setRefundAnswer("ok");
    await refundOrder(db, fake.rzp, orderId, admin, full);
    expect((await orderRow(orderId)).paymentStatus).toBe("refunded");
    expect(fake.refunds).toHaveLength(1);
  });

  it("a refund marked failed that Razorpay reports processed counts after all, and the owners hear of it", async () => {
    const fake = fakeRazorpay({ refundAnswer: "refused" });
    await db.insert(adminRoleAssignments).values({ userId: admin, role: "owner" });
    const { orderId } = await paidOnlineOrder(fake);
    await rule(refundOrder(db, fake.rzp, orderId, admin, { amountMinor: 349_900, reason: "x", method: "razorpay" }), RefundError);
    const [r] = await db.select().from(refunds).where(eq(refunds.orderId, orderId));
    const hook = { event: "refund.processed", payload: { refund: { entity: { id: "rfnd_late", payment_id: "pay", amount: 349_900, status: "processed", notes: { refundId: r!.id } } } } };
    await handleWebhook(db, "evt_late_refund", hook);
    expect((await db.select().from(refunds).where(eq(refunds.orderId, orderId)))[0]!.status).toBe("succeeded");
    expect((await orderRow(orderId)).paymentStatus).toBe("refunded");
    const alerts = await db.select().from(emailOutbox).where(eq(emailOutbox.template, "owner_needs_you"));
    expect(alerts.some((a) => a.dedupeKey.startsWith(`owner_needs_you:refund_revived:${r!.id}`))).toBe(true);
  });

  it("paid too late, refunded in full: the order is closed as cancelled", async () => {
    const fake = fakeRazorpay();
    const v = await createVariant(db, { onHand: 1, priceMinor: 349_900 });
    const bag = await openBag(db, null);
    await addToBag(db, bag.id, v.id);
    const placed = await placeOrder(db, bag.id, buyer());
    const session = await openPayment(db, fake.rzp, placed.orderId);
    await expireHolds(db, placed.orderId);
    const other = await openBag(db, null);
    await addToBag(db, other.id, v.id);
    await placePaid(db, other.id, buyer("9811111111"));
    await confirmFromCheckout(db, fake.rzp, fake.pay(session.razorpayOrderId).reply);
    expect(await orderRow(placed.orderId)).toMatchObject({ needsResolution: true, orderStatus: "pending_payment" });
    expect(await rule(packOrder(db, placed.orderId, admin))).toMatch(/flagged/);

    // The order had used a one-time code.
    const codeId = await createCode(db, { code: "ONCE", kind: "percent", value: 1000, minSubtotalMinor: 0, startsAt: null, endsAt: null, maxUses: 1, onePerPhone: false, note: null }, admin);
    await db.update(orders).set({ discountCodeId: codeId }).where(eq(orders.id, placed.orderId));
    await db.update(discountCodes).set({ usesCount: 1 }).where(eq(discountCodes.id, codeId));

    await refundOrder(db, fake.rzp, placed.orderId, admin, { amountMinor: 349_900, reason: "Sold out before payment", method: "razorpay" });
    expect(await orderRow(placed.orderId)).toMatchObject({ orderStatus: "cancelled", paymentStatus: "refunded", needsResolution: false });
    // The order never went ahead, so the buyer can use the code again.
    expect((await db.select().from(discountCodes).where(eq(discountCodes.id, codeId)))[0]!.usesCount).toBe(0);
  });

  it("tells the buyer an order was cancelled, once, and keeps the reason private", async () => {
    const fake = fakeRazorpay();
    const { orderId } = await paidOnlineOrder(fake);
    await cancelOrder(db, orderId, admin, "Looks like a fake address");
    const queued = await db.select().from(emailOutbox).where(eq(emailOutbox.template, "order_cancelled"));
    expect(queued.length).toBe(1);
    const email = await renderEmail(db, "order_cancelled", queued[0]!.payload as Record<string, unknown>, { appUrl: "https://astitva.test", linkSecret: "s".repeat(32) });
    expect(email!.text).toMatch(/coming back to how you paid/);
    expect(`${email!.text}${email!.html}`).not.toMatch(/fake address/);
  });

  it("resolving a flag needs a note", async () => {
    const fake = fakeRazorpay();
    const { orderId } = await paidOnlineOrder(fake);
    await cancelOrder(db, orderId, admin, "Buyer asked");
    expect((await orderRow(orderId)).needsResolution).toBe(true);
    expect(await rule(resolveOrder(db, orderId, admin, " "))).toMatch(/Note/);
    await resolveOrder(db, orderId, admin, "Swapped for Ink M by WhatsApp");
    expect((await orderRow(orderId)).needsResolution).toBe(false);
  });
});
