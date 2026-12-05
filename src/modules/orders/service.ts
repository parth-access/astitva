/**
 * Orders after checkout: what the buyer sees on their order page, and what
 * Krishna does from the admin (cancel).
 * Packing, shipping and refunds arrive in M5.
 */
import { and, asc, desc, eq, or, sql } from "drizzle-orm";
import type { DbOrTx, Db } from "@/db/create";
import { auditLogs, orderEvents, orderItems, orders, payments, refunds, shipments } from "@/db/schema";
import { formatINR } from "@/lib/money";
import { InvalidTransitionError } from "@/lib/state-machine";
import { releaseCodeUse } from "@/modules/discounts/service";
import { alertOwners, queueEmail } from "@/modules/email/outbox";
import { restockCancelledOrder } from "@/modules/inventory/service";
import { orderMachine, type OrderStatus } from "./machines";

export class OrderRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OrderRuleError";
  }
}

const itemFields = {
  id: orderItems.id,
  name: orderItems.productNameSnapshot,
  variant: orderItems.variantSnapshot,
  quantity: orderItems.quantity,
  unitPriceMinor: orderItems.unitPriceMinor,
  lineTotalMinor: orderItems.lineTotalMinor,
};

function money<T extends Record<string, unknown>>(row: T, keys: (keyof T)[]): T {
  const out = { ...row };
  for (const k of keys) if (out[k] !== null) (out as Record<keyof T, unknown>)[k] = Number(out[k]);
  return out;
}

/** The buyer's view: no internal notes. The caller checks the private link first. */
export async function getOrderForBuyer(db: DbOrTx, orderNumber: string) {
  const [order] = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      contactName: orders.contactName,
      contactPhone: orders.contactPhone,
      contactEmail: orders.contactEmail,
      orderStatus: orders.orderStatus,
      paymentMethod: orders.paymentMethod,
      paymentStatus: orders.paymentStatus,
      needsResolution: orders.needsResolution,
      subtotalMinor: orders.subtotalMinor,
      discountMinor: orders.discountMinor,
      discountCode: orders.discountCode,
      shippingMinor: orders.shippingMinor,
      packagingMinor: orders.packagingMinor,
      totalMinor: orders.totalMinor,
      address: orders.addressSnapshot,
      customerNote: orders.customerNote,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber));
  if (!order) return null;
  const [items, [shipment], refunded, reached] = await Promise.all([
    db
      // The piece's public slug, for the buyer's analytics (null if the variant was since removed). Written
      // with aliases: in a one-table select Drizzle leaves column names unqualified, and "id" would be ambiguous.
      .select({ ...itemFields, slug: sql<string | null>`(select p.slug from product_variants v join products p on p.id = v.product_id where v.id = "order_items"."variant_id")` })
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id))
      .orderBy(asc(orderItems.id)),
    db
      .select({ carrierName: shipments.carrierName, trackingNumber: shipments.trackingNumber, trackingUrl: shipments.trackingUrl, shippedAt: shipments.shippedAt, deliveredAt: shipments.deliveredAt })
      .from(shipments)
      .where(eq(shipments.orderId, order.id))
      .orderBy(desc(shipments.createdAt))
      .limit(1),
    db
      .select({ id: refunds.id, amountMinor: refunds.amountMinor, status: refunds.status })
      .from(refunds)
      .where(and(eq(refunds.orderId, order.id), sql`${refunds.status} <> 'failed'`))
      .orderBy(asc(refunds.createdAt)),
    // When it first reached each status, for the steps on the order page.
    db
      .select({ status: orderEvents.toStatus, at: sql<Date>`min(${orderEvents.createdAt})`.mapWith((v: string | Date) => new Date(v)) })
      .from(orderEvents)
      .where(and(eq(orderEvents.orderId, order.id), sql`${orderEvents.toStatus} is not null`))
      .groupBy(orderEvents.toStatus),
  ]);
  return {
    shipment: shipment ?? null,
    reached: Object.fromEntries(reached.map((r) => [r.status!, r.at])) as Partial<Record<string, Date>>,
    refunds: refunded.map((r) => money(r, ["amountMinor"])),
    ...money(order, ["subtotalMinor", "discountMinor", "shippingMinor", "packagingMinor", "totalMinor"]),
    items: items.map((i) => money(i, ["unitPriceMinor", "lineTotalMinor"])),
  };
}

export type OrderListFilter = "to_check" | "open" | "all";

/** Orders waiting on Krishna: payments that need a refund or a call. */
const needsKrishna = eq(orders.needsResolution, true);

/**
 * Newest first. "to_check": orders waiting on Krishna. "open": everything not
 * finished, except online
 * checkouts nobody paid for (they're under "all").
 */
export async function listOrders(db: DbOrTx, filter: OrderListFilter = "open") {
  const where =
    filter === "to_check"
      ? needsKrishna
      : filter === "open"
        ? or(
            eq(orders.needsResolution, true),
            sql`${orders.orderStatus} not in ('delivered', 'cancelled', 'returned') and not (${orders.orderStatus} = 'pending_payment' and ${orders.paymentStatus} = 'unpaid')`,
          )
        : undefined;
  const rows = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      createdAt: orders.createdAt,
      contactName: orders.contactName,
      contactPhone: orders.contactPhone,
      city: sql<string>`${orders.addressSnapshot}->>'city'`,
      totalMinor: orders.totalMinor,
      orderStatus: orders.orderStatus,
      paymentMethod: orders.paymentMethod,
      paymentStatus: orders.paymentStatus,
      needsResolution: orders.needsResolution,
      units: sql<number>`(select coalesce(sum(oi.quantity), 0)::int from order_items oi where oi.order_id = orders.id)`,
    })
    .from(orders)
    .where(where)
    .orderBy(desc(orders.createdAt))
    .limit(200);
  return rows.map((r) => ({ ...r, totalMinor: Number(r.totalMinor), units: Number(r.units) }));
}

export async function countOrdersToCheck(db: DbOrTx): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(orders)
    .where(needsKrishna);
  return Number(row?.n ?? 0);
}

export async function getOrderForAdmin(db: DbOrTx, orderId: string) {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!order) return null;
  const [items, events, [payment], sent, refunded] = await Promise.all([
    db.select({ ...itemFields, sku: orderItems.skuSnapshot }).from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(asc(orderItems.id)),
    db.select().from(orderEvents).where(eq(orderEvents.orderId, orderId)).orderBy(asc(orderEvents.createdAt)),
    db
      .select({ status: payments.status, providerPaymentId: payments.providerPaymentId, failureReason: payments.failureReason })
      .from(payments)
      .where(eq(payments.orderId, orderId))
      .orderBy(desc(payments.createdAt))
      .limit(1),
    db.select().from(shipments).where(eq(shipments.orderId, orderId)).orderBy(desc(shipments.createdAt)),
    db.select().from(refunds).where(eq(refunds.orderId, orderId)).orderBy(asc(refunds.createdAt)),
  ]);
  return {
    ...money(order, ["subtotalMinor", "discountMinor", "shippingMinor", "packagingMinor", "taxIncludedMinor", "totalMinor"]),
    items: items.map((i) => money(i, ["unitPriceMinor", "lineTotalMinor"])),
    events,
    payment: payment ?? null,
    shipment: sent[0] ?? null,
    refunds: refunded.map((r) => money(r, ["amountMinor"])),
  };
}

async function lockOrder(db: Db | DbOrTx, orderId: string) {
  const [order] = await db
    .select({
      id: orders.id,
      status: orders.orderStatus,
      method: orders.paymentMethod,
      paid: orders.paymentStatus,
      total: orders.totalMinor,
    })
    .from(orders)
    .where(eq(orders.id, orderId))
    .for("update");
  if (!order) throw new OrderRuleError("That order doesn't exist.");
  return order;
}

/**
 * Cancel before dispatch: stock goes back on the shelf (once, however many
 * times this is called).
 */
export async function cancelOrder(db: Db, orderId: string, actorId: string, reason: string): Promise<void> {
  const why = reason.trim();
  if (!why) throw new OrderRuleError("Say why it's cancelled; the buyer may ask.");
  await db.transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    try {
      orderMachine.assertTransition(order.status, "cancelled");
    } catch (err) {
      if (err instanceof InvalidTransitionError) throw new OrderRuleError(cancelRefusal(order.status));
      throw err;
    }
    // Paid (in full or partly refunded already): whatever hasn't gone back is still owed.
    let owed = 0;
    if (order.paid === "paid" || order.paid === "partially_refunded") {
      const [{ out }] = (await tx
        .select({ out: sql<number>`coalesce(sum(${refunds.amountMinor}), 0)::bigint` })
        .from(refunds)
        .where(and(eq(refunds.orderId, orderId), sql`${refunds.status} <> 'failed'`))) as [{ out: number }];
      owed = Number(order.total) - Number(out);
    }
    const refundDue = owed > 0;
    await tx
      .update(orders)
      .set({
        orderStatus: "cancelled",
        cancelReason: why,
        ...(refundDue ? { needsResolution: true, resolutionNote: `Cancelled after payment. Refund ${formatINR(owed)} from the order's Refund panel.` } : {}),
      })
      .where(eq(orders.id, orderId));
    const restocked = await restockCancelledOrder(tx, orderId, actorId);
    await releaseCodeUse(tx, orderId);
    if (refundDue) await alertOwners(tx, "owner_needs_you", `${orderId}:${Date.now()}`, { orderId });
    const [buyer] = await tx.select({ email: orders.contactEmail }).from(orders).where(eq(orders.id, orderId));
    if (buyer?.email) await queueEmail(tx, { dedupeKey: `order_cancelled:${orderId}`, template: "order_cancelled", to: buyer.email, payload: { orderId } });

    await tx.insert(orderEvents).values({
      orderId,
      eventType: "order.cancelled",
      fromStatus: order.status,
      toStatus: "cancelled",
      actorType: "admin",
      actorId,
      metadata: { reason: why, restocked },
    });
    await tx.insert(auditLogs).values({ actorId, action: "order.cancelled", resourceType: "order", resourceId: orderId, metadata: { reason: why } });
  });
}

function cancelRefusal(status: OrderStatus): string {
  if (status === "cancelled") return "This order is already cancelled.";
  if (status === "shipped" || status === "delivered") return "It has already left. That's a return now, not a cancellation.";
  return "This order can't be cancelled now.";
}
