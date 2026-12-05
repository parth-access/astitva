"use server";

import { z } from "zod";
import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db/client";
import { cartItems, orderItems, orders } from "@/db/schema";
import { env } from "@/lib/env";
import { isOrderLinkKey } from "@/modules/orders/links";
import { logActivity } from "@/modules/activity/log";
import { currentBag, openCurrentBag } from "@/modules/bag/current";
import { addToBag, BagError, EMPTY_BAG, readBag, removeLine, setLineQuantity, type Bag } from "@/modules/bag/service";
import { getStorefront } from "@/modules/catalog/queries";
import { allowRequest } from "@/modules/limits/request";
import { LIMITS } from "@/modules/limits/service";

export type BagResult = { bag: Bag; error?: string };

const id = z.uuid();

function message(err: unknown): string {
  if (err instanceof BagError) {
    if (err.code === "not_enough") return err.available > 0 ? `Only ${err.available} left, and they're in your bag.` : "Someone has just taken the last one.";
    if (err.code === "limit") return `Up to ${err.available} of one piece per order.`;
    if (err.code === "unavailable") return "This piece is no longer offered.";
  }
  throw err;
}

/** Bag edits refuse while ordering is closed, whatever the page showed, and when a visitor is making too many. */
async function guard(): Promise<string | null> {
  const { orderingOpen } = await getStorefront();
  if (!orderingOpen) return "Ordering opens soon.";
  if (!(await allowRequest(LIMITS.bag))) return "That's a lot of changes in a short time. Please wait a few minutes.";
  return null;
}

const logBag = (action: string, variantId: string, quantity?: number) =>
  logActivity(db, { action, resourceType: "variant", resourceId: variantId, metadata: quantity ? { quantity } : {} });

async function variantOfLine(bagId: string, lineId: string) {
  const [line] = await db.select({ variantId: cartItems.variantId, cartId: cartItems.cartId }).from(cartItems).where(eq(cartItems.id, lineId));
  return line?.cartId === bagId ? line.variantId : null;
}

export async function addToBagAction(variantId: string, quantity = 1): Promise<BagResult> {
  if (!id.safeParse(variantId).success) return { bag: EMPTY_BAG, error: "That piece isn't available." };
  const closed = await guard();
  if (closed) {
    // No new bag for a refused request.
    const existing = await currentBag();
    return { bag: existing ? await readBag(db, existing.id) : EMPTY_BAG, error: closed };
  }
  const bag = await openCurrentBag();
  try {
    const added = Math.max(1, Math.min(10, Math.trunc(quantity)));
    await addToBag(db, bag.id, variantId, added);
    await logBag("bag.added", variantId, added);
    return { bag: await readBag(db, bag.id) };
  } catch (err) {
    return { bag: await readBag(db, bag.id), error: message(err) };
  }
}

export async function setBagQuantityAction(lineId: string, quantity: number): Promise<BagResult> {
  const bag = await currentBag();
  if (!bag || !id.safeParse(lineId).success) return { bag: EMPTY_BAG };
  const closed = await guard();
  if (closed) return { bag: await readBag(db, bag.id), error: closed };
  try {
    const wanted = Math.max(0, Math.trunc(quantity));
    const variantId = await variantOfLine(bag.id, lineId);
    await setLineQuantity(db, bag.id, lineId, wanted);
    if (variantId) await logBag(wanted ? "bag.quantity" : "bag.removed", variantId, wanted);
    return { bag: await readBag(db, bag.id) };
  } catch (err) {
    return { bag: await readBag(db, bag.id), error: message(err) };
  }
}

export async function removeFromBagAction(lineId: string): Promise<BagResult> {
  const bag = await currentBag();
  if (!bag || !id.safeParse(lineId).success) return { bag: EMPTY_BAG };
  const variantId = await variantOfLine(bag.id, lineId);
  await removeLine(db, bag.id, lineId);
  if (variantId) await logBag("bag.removed", variantId);
  return { bag: await readBag(db, bag.id) };
}

/** For a page that needs the latest stock in the bag (opening the drawer after a while). */
export async function refreshBagAction(): Promise<Bag> {
  const bag = await currentBag();
  return bag ? readBag(db, bag.id) : EMPTY_BAG;
}

/**
 * "Order again": every piece of a past order, in its colour and size, back in
 * the bag. The order's private key proves it's theirs. Pieces no longer
 * offered or sold out are left out and counted.
 */
export async function orderAgainAction(orderNumber: string, key: string): Promise<BagResult & { added: number; missed: number }> {
  const [order] = await db.select({ id: orders.id }).from(orders).where(eq(orders.orderNumber, orderNumber));
  if (!order || !isOrderLinkKey(order.id, key, env().BETTER_AUTH_SECRET)) return { bag: EMPTY_BAG, error: "That order wasn't found.", added: 0, missed: 0 };
  const closed = await guard();
  if (closed) {
    const existing = await currentBag();
    return { bag: existing ? await readBag(db, existing.id) : EMPTY_BAG, error: closed, added: 0, missed: 0 };
  }
  const lines = await db
    .select({ variantId: orderItems.variantId, quantity: orderItems.quantity })
    .from(orderItems)
    .where(and(eq(orderItems.orderId, order.id), isNotNull(orderItems.variantId)));
  const bag = await openCurrentBag();
  let added = 0;
  let missed = 0;
  for (const l of lines) {
    try {
      await addToBag(db, bag.id, l.variantId!, l.quantity);
      await logBag("bag.added", l.variantId!, l.quantity);
      added++;
    } catch (err) {
      if (!(err instanceof BagError)) throw err;
      missed++;
    }
  }
  return { bag: await readBag(db, bag.id), added, missed };
}
