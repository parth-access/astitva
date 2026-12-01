/**
 * Online payment through Razorpay (Standard Checkout).
 *
 *   1. checkout places the order "pending_payment" with stock held
 *   2. openPayment creates a Razorpay order for its total (server-side amount)
 *   3. the buyer pays in Razorpay's window; the browser sends back ids and a signature
 *   4. confirmPayment checks the signature, then asks Razorpay itself what was
 *      paid, and only then marks the order paid and turns the hold into a sale
 *   5. the webhook does step 4 too, so a closed tab still ends in a paid order
 *
 * Steps 4 and 5 race and either may come first; both end in the same state
 * exactly once (the order row is locked, transitions go through the machines,
 * and committing stock is idempotent).
 *
 * If the hold lapsed and the stock went to someone else before the money
 * arrived, the payment is still recorded, the order is flagged
 * needs_resolution and Krishna refunds it (refunds arrive in M5).
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db, DbOrTx, Tx } from "@/db/create";
import { cartItems, orderEvents, orderItems, orders, paymentEvents, payments, storeSettings } from "@/db/schema";
import { formatINR } from "@/lib/money";
import { commitOrderReservations, releaseOrderHolds, renewOrderHolds } from "@/modules/inventory/service";
import { queueOrderPlacedEmails } from "@/modules/checkout/service";
import { releaseCodeUse } from "@/modules/discounts/service";
import { issueReceipt } from "@/modules/receipts/service";
import { alertOwners } from "@/modules/email/outbox";
import { orderMachine, orderPaymentMachine, paymentAttemptMachine } from "@/modules/orders/machines";
import { RazorpayError, type Razorpay, type RazorpayPayment, type RazorpayRefund } from "./razorpay";
import { refundUpdateFromRazorpay } from "./refunds";

export type PaymentErrorCode = "not_found" | "not_payable" | "expired" | "sold_out" | "bad_signature" | "mismatch" | "not_paid" | "provider";

export class PaymentError extends Error {
  constructor(
    readonly code: PaymentErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "PaymentError";
  }
}

/**
 * How long after placing an order it can still be paid. Each "Pay now"
 * renews the stock hold, so without an end one visitor could keep pieces
 * off sale for hours; after this the order closes and the stock is free.
 */
export const PAYMENT_WINDOW_MINUTES = 45;

/** What the browser needs to open Razorpay's window. Nothing secret. */
export type CheckoutSession = {
  keyId: string;
  testMode: boolean;
  razorpayOrderId: string;
  amountMinor: number;
  orderId: string;
  orderNumber: string;
  prefill: { name: string; email: string | null; contact: string };
};

/**
 * The Razorpay order for an unpaid order: the existing one if any (so paying
 * again after closing the window reuses it), otherwise a new one for the
 * order's total as stored. Either way the order's stock is held for another
 * reservation period first, so it's still there when the money arrives; if it
 * sold meanwhile the order is closed (`sold_out`) and nothing can be paid.
 *
 * The order row stays locked throughout, so two "Pay now" taps at once make
 * one Razorpay order, not two the buyer could both pay. If Razorpay can't be
 * reached the order is cancelled and its stock released, so nothing stays held
 * for a payment that can't happen.
 */
export async function openPayment(db: Db, rzp: Razorpay, orderId: string): Promise<CheckoutSession> {
  const opened = await db.transaction(async (tx) => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    if (!order) throw new PaymentError("not_found", "No such order.");
    if (order.paymentMethod !== "online" || order.orderStatus !== "pending_payment" || order.paymentStatus !== "unpaid") {
      throw new PaymentError("not_payable", "This order isn't waiting for an online payment.");
    }
    if (Date.now() - order.createdAt.getTime() > PAYMENT_WINDOW_MINUTES * 60_000) return { kind: "expired" as const };
    const session = (razorpayOrderId: string): CheckoutSession => ({
      keyId: rzp.keyId,
      testMode: rzp.testMode,
      razorpayOrderId,
      amountMinor: Number(order.totalMinor),
      orderId: order.id,
      orderNumber: order.orderNumber,
      prefill: { name: order.contactName, email: order.contactEmail, contact: `+91${order.contactPhone}` },
    });

    const [settings] = await tx.select({ ttl: storeSettings.reservationTtlMinutes }).from(storeSettings).where(eq(storeSettings.id, 1));
    const lines = (await tx.select({ variantId: orderItems.variantId, quantity: orderItems.quantity }).from(orderItems).where(eq(orderItems.orderId, orderId)))
      .flatMap((l) => (l.variantId ? [{ variantId: l.variantId, quantity: l.quantity }] : []));
    const held = await renewOrderHolds(tx, orderId, lines, settings?.ttl ?? 15);
    if (held.outcome === "stock_unavailable") return { kind: "sold_out" as const };

    const [open] = await tx
      .select({ providerOrderId: payments.providerOrderId })
      .from(payments)
      .where(and(eq(payments.orderId, orderId), eq(payments.status, "created")))
      .orderBy(desc(payments.createdAt))
      .limit(1);
    if (open) return { kind: "open" as const, session: session(open.providerOrderId) };

    let created;
    try {
      created = await rzp.createOrder({ amountMinor: Number(order.totalMinor), receipt: order.orderNumber, notes: { orderId: order.id } });
    } catch (err) {
      return { kind: "unreachable" as const, why: (err as Error).message };
    }
    if (created.amount !== Number(order.totalMinor)) throw new PaymentError("mismatch", "Razorpay recorded a different amount.");
    await tx.insert(payments).values({ orderId, providerOrderId: created.id, amountMinor: Number(order.totalMinor) }).onConflictDoNothing();
    return { kind: "open" as const, session: session(created.id) };
  });

  if (opened.kind === "open") return opened.session;
  if (opened.kind === "expired" || opened.kind === "sold_out") {
    // About to close it: first make sure the buyer didn't pay already and we never heard.
    const paid = await paidAfterAll(db, rzp, orderId);
    if (paid === "paid") throw new PaymentError("not_payable", "This order has been paid already.");
    if (paid === "unknown") throw new PaymentError("provider", "Razorpay couldn't be asked whether this order was paid.");
  }
  if (opened.kind === "expired") {
    await abandonOrder(db, orderId, "Not paid in time");
    throw new PaymentError("expired", "The time to pay for this order has run out.");
  }
  if (opened.kind === "sold_out") {
    await abandonOrder(db, orderId, "Sold out before payment");
    throw new PaymentError("sold_out", "The pieces sold while this order waited for payment.");
  }
  await abandonOrder(db, orderId, "Payment could not be started");
  throw new PaymentError("provider", `Razorpay is unavailable: ${opened.why}`);
}

/** Cancel an unpaid order and drop its holds. A payment that still arrives later is flagged for a refund. */
export async function abandonOrder(db: Db, orderId: string, reason: string) {
  await db.transaction(async (tx) => {
    const [o] = await tx.select({ status: orders.orderStatus, paid: orders.paymentStatus }).from(orders).where(eq(orders.id, orderId)).for("update");
    if (!o || o.paid !== "unpaid" || !orderMachine.can(o.status, "cancelled")) return;
    await tx.update(orders).set({ orderStatus: "cancelled", cancelReason: reason }).where(eq(orders.id, orderId));
    await releaseOrderHolds(tx, orderId);
    await releaseCodeUse(tx, orderId);
    await tx.insert(orderEvents).values({ orderId, eventType: "order.cancelled", fromStatus: o.status, toStatus: "cancelled", actorType: "system", metadata: { reason } });
  });
}

/**
 * Before cancelling an unpaid order, ask Razorpay: a buyer may have paid while
 * the browser died and the webhook never came. "paid": a captured (or only
 * authorized, captured here) payment was found and is now recorded. "unpaid":
 * nothing was paid. "unknown": Razorpay couldn't be asked, so don't cancel yet.
 */
export async function paidAfterAll(db: Db, rzp: Razorpay, orderId: string): Promise<"paid" | "unpaid" | "unknown"> {
  const attempts = await db.select({ razorpayOrderId: payments.providerOrderId }).from(payments).where(eq(payments.orderId, orderId));
  try {
    for (const { razorpayOrderId } of attempts) {
      let found: RazorpayPayment[];
      try {
        found = await rzp.listOrderPayments(razorpayOrderId);
      } catch (err) {
        // Razorpay doesn't know this order (made under other keys): nothing can have been paid on it.
        if (err instanceof RazorpayError && (err.status === 400 || err.status === 404)) continue;
        throw err;
      }
      for (let p of found) {
        if (p.status === "authorized") p = await rzp.capturePayment(p.id, p.amount);
        if (p.status === "captured") {
          await recordCapture(db, p, "job");
          return "paid";
        }
      }
    }
  } catch (err) {
    console.error(`[payments] couldn't tell whether order ${orderId} was paid; asking again later`, (err as Error).message);
    return "unknown";
  }
  return "unpaid";
}

/**
 * Before a bag checks out again (which cancels its unpaid order): was that
 * order paid after all? On phones UPI often leaves the browser, so Razorpay's
 * window never reports back and the bag is still full. The paid order, if
 * any; "unknown" if Razorpay couldn't be asked.
 */
export async function earlierPaidCheckout(db: Db, rzp: Razorpay, bagId: string): Promise<{ orderId: string; orderNumber: string } | "unknown" | null> {
  const waiting = await db
    .select({ orderId: orders.id, orderNumber: orders.orderNumber })
    .from(orders)
    .where(and(eq(orders.idempotencyScope, bagId), eq(orders.orderStatus, "pending_payment"), eq(orders.paymentStatus, "unpaid")));
  for (const o of waiting) {
    const paid = await paidAfterAll(db, rzp, o.orderId);
    if (paid === "paid") return o;
    if (paid === "unknown") return "unknown";
  }
  return null;
}

/** Who reported the payment: the buyer's browser, Razorpay's webhook, or the job that checks before cancelling. */
export type PaymentSource = "browser" | "webhook" | "job";

export type ConfirmOutcome =
  | { outcome: "paid"; orderId: string; orderNumber: string }
  | { outcome: "already_paid"; orderId: string; orderNumber: string }
  /** Money received but the stock is gone (or the order was cancelled): Krishna refunds. */
  | { outcome: "needs_resolution"; orderId: string; orderNumber: string };

/**
 * The browser's report after Razorpay's window closes successfully. The
 * signature proves the ids came from Razorpay; the payment is then fetched
 * from Razorpay to learn its real amount and status.
 */
export async function confirmFromCheckout(
  db: Db,
  rzp: Razorpay,
  input: { razorpayOrderId: string; razorpayPaymentId: string; signature: string },
): Promise<ConfirmOutcome> {
  if (!rzp.isCheckoutSignature(input.razorpayOrderId, input.razorpayPaymentId, input.signature)) {
    throw new PaymentError("bad_signature", "The payment reply wasn't signed by Razorpay.");
  }
  let payment = await rzp.fetchPayment(input.razorpayPaymentId);
  // Accounts with manual capture leave payments "authorized"; capture them here.
  if (payment.status === "authorized") payment = await rzp.capturePayment(payment.id, payment.amount);
  return recordCapture(db, payment, "browser");
}

/**
 * Mark the order paid for a captured Razorpay payment, exactly once.
 * Called from the browser path, the webhook (payment.captured) and the
 * abandoned-checkout job.
 */
export async function recordCapture(db: Db, payment: RazorpayPayment, source: PaymentSource): Promise<ConfirmOutcome> {
  if (payment.status !== "captured") throw new PaymentError("not_paid", `Payment is ${payment.status}, not captured.`);
  if (!payment.order_id) throw new PaymentError("mismatch", "Payment has no Razorpay order.");

  return db.transaction(async (tx) => {
    const [attempt] = await tx.select().from(payments).where(eq(payments.providerOrderId, payment.order_id!)).for("update");
    if (!attempt) throw new PaymentError("not_found", `No order for Razorpay order ${payment.order_id}.`);
    if (payment.amount !== Number(attempt.amountMinor) || payment.currency !== "INR") {
      throw new PaymentError("mismatch", `Paid ${payment.amount} ${payment.currency}, expected ${attempt.amountMinor} INR.`);
    }

    const [order] = await tx.select().from(orders).where(eq(orders.id, attempt.orderId)).for("update");
    const ref = { orderId: order!.id, orderNumber: order!.orderNumber };

    if (attempt.status === "captured") {
      // The same payment again (browser and webhook both report it): done already.
      if (attempt.providerPaymentId === payment.id) {
        return { outcome: order!.needsResolution ? "needs_resolution" : "already_paid", ...ref } as ConfirmOutcome;
      }
      return extraPayment(tx, order!, payment, source);
    }
    // The order was already paid through another attempt (two windows, both paid).
    if (order!.paymentStatus !== "unpaid") return extraPayment(tx, order!, payment, source);
    paymentAttemptMachine.assertTransition(attempt.status, "captured");
    await tx
      .update(payments)
      .set({ status: "captured", providerPaymentId: payment.id, capturedAt: new Date(), failureReason: null })
      .where(eq(payments.id, attempt.id));

    orderPaymentMachine.assertTransition(order!.paymentStatus, "paid");
    await tx.update(orders).set({ paymentStatus: "paid" }).where(eq(orders.id, order!.id));
    // Money received: it gets a receipt, whatever happens to the order next.
    await issueReceipt(tx, order!.id, { paidWith: payment.method ?? null, providerPaymentId: payment.id, paidAt: new Date() });
    await tx.insert(orderEvents).values({
      orderId: order!.id,
      eventType: "payment.captured",
      actorType: source === "browser" ? "customer" : "system",
      metadata: { razorpayPaymentId: payment.id, amountMinor: payment.amount, method: payment.method ?? null, source },
    });

    // Paid for an order that was cancelled meanwhile (checkout restarted, or Razorpay was down): refund.
    if (order!.orderStatus !== "pending_payment") {
      await flag(tx, order!.id, `Paid ${payment.id} after the order was ${order!.orderStatus}. Refund the buyer, or reopen with Krishna.`);
      return { outcome: "needs_resolution", ...ref };
    }

    const commit = await commitOrderReservations(tx, order!.id);
    if (commit.outcome === "stock_unavailable") {
      await flag(tx, order!.id, `Paid ${payment.id} but the stock went to someone else before payment arrived. Refund the buyer.`);
      return { outcome: "needs_resolution", ...ref };
    }

    orderMachine.assertTransition(order!.orderStatus, "confirmed");
    await tx.update(orders).set({ orderStatus: "confirmed" }).where(eq(orders.id, order!.id));
    await tx.insert(orderEvents).values({ orderId: order!.id, eventType: "order.placed", fromStatus: "pending_payment", toStatus: "confirmed", actorType: "system" });
    await queueOrderPlacedEmails(tx, order!.id, order!.orderNumber, order!.contactEmail);
    await emptyBagOf(tx, order!.id, order!.idempotencyScope);
    return { outcome: "paid", ...ref };
  });
}

/**
 * Money for an order that was already paid. It's recorded (once per payment)
 * and flagged for Krishna to refund from Razorpay's dashboard, rather than
 * failing, which would leave Razorpay retrying the webhook and the money unseen.
 */
async function extraPayment(tx: Tx, order: typeof orders.$inferSelect, payment: RazorpayPayment, source: PaymentSource): Promise<ConfirmOutcome> {
  const ref = { orderId: order.id, orderNumber: order.orderNumber };
  const [seen] = await tx
    .select({ id: orderEvents.id })
    .from(orderEvents)
    .where(and(eq(orderEvents.orderId, order.id), eq(orderEvents.eventType, "payment.extra"), sql`${orderEvents.metadata}->>'razorpayPaymentId' = ${payment.id}`));
  if (!seen) {
    await tx.insert(orderEvents).values({
      orderId: order.id,
      eventType: "payment.extra",
      actorType: source === "browser" ? "customer" : "system",
      metadata: { razorpayPaymentId: payment.id, amountMinor: payment.amount, source },
    });
    const note = `Paid twice: Razorpay payment ${payment.id} (${formatINR(payment.amount)}) came after the order was already paid. Refund it from Razorpay's dashboard.`;
    await flag(tx, order.id, order.resolutionNote ? `${order.resolutionNote}\n${note}` : note);
  }
  return { outcome: "needs_resolution", ...ref };
}

async function flag(tx: Tx, orderId: string, note: string) {
  await tx.update(orders).set({ needsResolution: true, resolutionNote: note }).where(eq(orders.id, orderId));
  await tx.insert(orderEvents).values({ orderId, eventType: "order.needs_resolution", actorType: "system", metadata: { note } });
  await alertOwners(tx, "owner_needs_you", `${orderId}:${Date.now()}`, { orderId });
}

/** Take the paid pieces out of the bag the order came from (the scope is the bag's id). */
async function emptyBagOf(tx: Tx, orderId: string, bagId: string) {
  const variantIds = (await tx.select({ id: orderItems.variantId }).from(orderItems).where(eq(orderItems.orderId, orderId)))
    .map((r) => r.id)
    .filter((id): id is string => id !== null);
  if (variantIds.length === 0 || !/^[0-9a-f-]{36}$/.test(bagId)) return;
  await tx.delete(cartItems).where(and(eq(cartItems.cartId, bagId), inArray(cartItems.variantId, variantIds)));
}

/* ------------------------------------------------------------------ */
/* Webhooks                                                            */
/* ------------------------------------------------------------------ */

type WebhookPayload = {
  event: string;
  payload?: { payment?: { entity?: RazorpayPayment }; refund?: { entity?: RazorpayRefund } };
};

export type WebhookResult = "processed" | "duplicate" | "ignored";

/**
 * A signed webhook (the route checks the signature). Each event is recorded
 * once by Razorpay's event id; a repeat delivery is acknowledged and skipped.
 * The summary keeps ids, amounts and status only, never contact or card data.
 */
export async function handleWebhook(db: Db, eventId: string, body: WebhookPayload): Promise<WebhookResult> {
  const p = body.payload?.payment?.entity;
  const r = body.payload?.refund?.entity;
  const summary = {
    ...(p ? { paymentId: p.id, orderId: p.order_id, amount: p.amount, currency: p.currency, status: p.status, method: p.method ?? null } : {}),
    ...(r ? { refundId: r.id, refundPaymentId: r.payment_id, refundAmount: r.amount, refundStatus: r.status } : {}),
  };
  const [attempt] = p?.order_id ? await db.select({ id: payments.id }).from(payments).where(eq(payments.providerOrderId, p.order_id)) : [];

  const [inserted] = await db
    .insert(paymentEvents)
    .values({ providerEventId: eventId, eventType: body.event.slice(0, 64), paymentId: attempt?.id ?? null, summary })
    .onConflictDoNothing({ target: [paymentEvents.provider, paymentEvents.providerEventId] })
    .returning({ id: paymentEvents.id });
  let row = inserted;
  if (!row) {
    // Seen before. Done cleanly: acknowledge. Failed last time: Razorpay is retrying, so try again.
    const [seen] = await db
      .select({ id: paymentEvents.id, processedAt: paymentEvents.processedAt, error: paymentEvents.processingError })
      .from(paymentEvents)
      .where(and(eq(paymentEvents.provider, "razorpay"), eq(paymentEvents.providerEventId, eventId)));
    if (!seen || (seen.processedAt && !seen.error)) return "duplicate";
    row = { id: seen.id };
  }

  try {
    if (r && (body.event === "refund.processed" || body.event === "refund.failed")) {
      const known = await refundUpdateFromRazorpay(db, r);
      await markEvent(db, row.id, null);
      return known ? "processed" : "ignored";
    }
    if (!p || !attempt) {
      await markEvent(db, row.id, null);
      return "ignored";
    }
    if (body.event === "payment.captured" || (body.event === "order.paid" && p.status === "captured")) {
      await recordCapture(db, p, "webhook");
    } else if (body.event === "payment.failed") {
      // The buyer can try again in the same window, so the attempt stays open; just note why.
      await db
        .update(payments)
        .set({ failureReason: (p.error_description ?? "Payment failed").slice(0, 500) })
        .where(and(eq(payments.id, attempt.id), eq(payments.status, "created")));
    } else {
      await markEvent(db, row.id, null);
      return "ignored";
    }
    await markEvent(db, row.id, null);
    return "processed";
  } catch (err) {
    await markEvent(db, row.id, (err as Error).message.slice(0, 1000));
    throw err;
  }
}

async function markEvent(db: DbOrTx, id: string, error: string | null) {
  await db.update(paymentEvents).set({ processedAt: new Date(), processingError: error }).where(eq(paymentEvents.id, id));
}
