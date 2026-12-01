"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db/client";
import { env } from "@/lib/env";
import { normaliseMobile } from "@/lib/india";
import type { AddressInput } from "@/modules/account/input";
import { AccountError, getAddress, saveAddress, toSnapshot } from "@/modules/account/service";
import { getCustomer } from "@/modules/auth/customer";
import { currentBag } from "@/modules/bag/current";
import { readBag } from "@/modules/bag/service";
import { priceOrder, type OrderTotals } from "@/modules/checkout/pricing";
import { getCheckoutSettings } from "@/modules/checkout/queries";
import { checkCode } from "@/modules/discounts/service";
import { CATALOG_TAG } from "@/modules/catalog/queries";
import { parseCheckoutForm, type CheckoutInput } from "@/modules/checkout/input";
import { CheckoutError, placeOrder } from "@/modules/checkout/service";
import { isOrderLinkKey, orderLinkKey, orderPath } from "@/modules/orders/links";
import { alertError } from "@/modules/email/outbox";
import { allowRequest } from "@/modules/limits/request";
import { LIMITS } from "@/modules/limits/service";
import { sendQueuedEmailsSoon } from "@/modules/email/soon";
import { razorpay } from "@/modules/payments/client";
import { confirmFromCheckout, earlierPaidCheckout, openPayment, PaymentError, type CheckoutSession } from "@/modules/payments/service";

export type CheckoutState = {
  errors: Record<string, string>;
  /** A problem with the order as a whole, shown above the button. */
  message?: string;
  /** The bag changed under the buyer (sold out): send them back to it. */
  bagChanged?: boolean;
  values?: Record<string, string>;
  /** Open Razorpay's window with this. */
  payment?: CheckoutSession & { orderPath: string };
  /** The code stopped being valid between applying it and placing the order. */
  discountRejected?: boolean;
};

export type DiscountPreview =
  | { ok: true; code: string; label: string; totals: OrderTotals }
  | { ok: false; message: string };

/** "Apply" on the checkout page: is the code good for this bag, and what does the order come to with it? */
export async function previewDiscountAction(input: string, phone: string): Promise<DiscountPreview> {
  if (!(await allowRequest(LIMITS.checkoutIp))) return { ok: false, message: "Too many tries in a short time. Please wait a few minutes." };
  const bag = await currentBag();
  if (!bag) return { ok: false, message: "Your bag is empty." };
  const contents = await readBag(db, bag.id);
  const lines = contents.lines.map((l) => ({ unitPriceMinor: l.priceMinor, quantity: l.quantity }));
  const check = await checkCode(db, input, { subtotalMinor: contents.subtotalMinor, phone: normaliseMobile(phone), userId: (await getCustomer())?.id ?? null });
  if (!check.ok) return check;
  const settings = await getCheckoutSettings();
  return { ok: true, code: check.code, label: check.label, totals: priceOrder(lines, settings, check.rule) };
}

const MESSAGES: Record<CheckoutError["code"], string> = {
  ordering_closed: "Ordering isn't open yet. Nothing has been charged or placed.",
  empty: "Your bag is empty.",
  unavailable: "Someone has just bought one of your pieces. Your bag shows which; change it and place the order again.",
  pincode: "We can't deliver to this pincode yet. Please message us.",
  discount: "That code can't be used on this order.",
};

const linkFor = (orderId: string, orderNumber: string) => orderPath(orderNumber, orderLinkKey(orderId, env().BETTER_AUTH_SECRET));

const uuid = z.uuid();

export async function placeOrderAction(_prev: CheckoutState, form: FormData): Promise<CheckoutState> {
  const values = Object.fromEntries([...form].filter((e): e is [string, string] => typeof e[1] === "string"));
  const customer = await getCustomer();

  // A saved address is read from the account, never from the form.
  const savedId = String(form.get("savedAddress") ?? "");
  let saved = null;
  if (savedId && savedId !== "new") {
    const address = customer && uuid.safeParse(savedId).success ? await getAddress(db, customer.id, savedId) : null;
    if (!address) return { errors: { savedAddress: "That address has gone from your account. Choose another, or type it in." }, values };
    saved = toSnapshot(address);
  }

  const parsed = parseCheckoutForm(form, saved);
  if (!parsed.ok) return { errors: parsed.errors, values };
  // An order needs an account (the page sends signed-out visitors to sign in; a post can skip the page).
  if (!customer) return { errors: {}, values, message: "Please sign in again to place your order. Your bag is saved." };
  if (!(await allowRequest(LIMITS.checkoutIp)) || !(await allowRequest(LIMITS.checkoutPhone, parsed.data.contact.phone))) {
    return { errors: {}, values, message: "Too many orders in a short time. Please wait a little, or message us and we'll help." };
  }

  const rzp = razorpay();
  if (!rzp) return { errors: {}, message: "Online payment isn't available right now.", values };

  const bag = await currentBag();
  if (!bag) return { errors: {}, message: MESSAGES.empty, values };

  // Placing again cancels the bag's unpaid order: first make sure it wasn't paid meanwhile.
  const earlier = await earlierPaidCheckout(db, rzp, bag.id);
  if (earlier === "unknown") return { errors: {}, message: "We couldn't reach the payment service, so nothing was placed. Please try again in a minute.", values };
  if (earlier) {
    updateTag(CATALOG_TAG);
    sendQueuedEmailsSoon();
    redirect(linkFor(earlier.orderId, earlier.orderNumber));
  }

  let placed;
  try {
    placed = await placeOrder(db, bag.id, parsed.data, customer.id);
  } catch (err) {
    if (err instanceof CheckoutError) {
      if (err.code === "discount") return { errors: { discountCode: err.detail ?? MESSAGES.discount }, values, discountRejected: true };
      return { errors: {}, message: MESSAGES[err.code], bagChanged: err.code === "unavailable", values };
    }
    throw err;
  }
  if (customer && !saved && !placed.repeated && form.get("saveAddress") === "on") {
    // The order is placed whatever happens here.
    await keepAddress(customer.id, parsed.data.address).catch((e) => console.error("Saving a checkout address", e));
  }
  // Stock changed (taken or held): the shop's sold-out marks must follow.
  updateTag(CATALOG_TAG);
  sendQueuedEmailsSoon();

  const path = linkFor(placed.orderId, placed.orderNumber);
  if (placed.orderStatus !== "pending_payment") redirect(path);

  try {
    return { errors: {}, values, payment: { ...(await openPayment(db, rzp, placed.orderId)), orderPath: path } };
  } catch (err) {
    if (err instanceof PaymentError) {
      return { errors: {}, values, message: "We couldn't reach the payment service, so nothing was charged and your pieces are back in your bag. Please try again in a minute." };
    }
    throw err;
  }
}

/** "Save it for next time": a new address joins the account (unless it's already there, or the account is full). */
async function keepAddress(userId: string, a: CheckoutInput["address"]) {
  const input = { name: a.recipientName, phone: a.phone, line1: a.line1, line2: a.line2 ?? null, landmark: a.landmark ?? null, city: a.city, state: a.state as AddressInput["state"], pincode: a.pincode };
  await saveAddress(db, userId, { ...input, unlessSaved: true }).catch((e) => {
    // A full account just isn't saved to.
    if (!(e instanceof AccountError)) throw e;
  });
}

const reply = z.object({
  razorpayOrderId: z.string().min(1).max(64),
  razorpayPaymentId: z.string().min(1).max(64),
  signature: z.string().regex(/^[0-9a-f]{64}$/),
});

/** Razorpay's window reported success. Confirm with Razorpay, then go to the order page. */
export async function confirmPaymentAction(input: z.infer<typeof reply>): Promise<{ path: string } | { error: string }> {
  const parsed = reply.safeParse(input);
  const rzp = razorpay();
  if (!parsed.success || !rzp) return { error: "That payment reply wasn't valid." };
  try {
    const result = await confirmFromCheckout(db, rzp, parsed.data);
    updateTag(CATALOG_TAG);
    sendQueuedEmailsSoon();
    return { path: linkFor(result.orderId, result.orderNumber) };
  } catch (err) {
    // A real payment we couldn't confirm is worth a look, each one on its own (alerts are one per
    // kind per hour). An unsigned reply is no payment at all, and must not use up that alert.
    const unsigned = err instanceof PaymentError && err.code === "bad_signature";
    if (!unsigned) await alertError(db, `Payment confirmation ${parsed.data.razorpayPaymentId}`, `Razorpay payment ${parsed.data.razorpayPaymentId} (order ${parsed.data.razorpayOrderId}): ${(err as Error).message}`).catch(() => {});
    sendQueuedEmailsSoon();
    if (err instanceof PaymentError) {
      return { error: "We couldn't confirm that payment yet. If money left your account, it is safe: we'll match it within minutes, and your order page will update." };
    }
    throw err;
  }
}

/** "Pay now" on the order page, for an order whose payment window was closed. */
export async function resumePaymentAction(orderId: string, key: string): Promise<{ payment: CheckoutSession } | { error: string }> {
  const rzp = razorpay();
  if (!z.uuid().safeParse(orderId).success || !isOrderLinkKey(orderId, key, env().BETTER_AUTH_SECRET) || !rzp) {
    return { error: "This order can't be paid from here." };
  }
  // Each try renews the stock hold: limited like placing an order.
  if (!(await allowRequest(LIMITS.checkoutIp))) return { error: "Too many tries in a short time. Please wait a few minutes." };
  try {
    return { payment: await openPayment(db, rzp, orderId) };
  } catch (err) {
    if (err instanceof PaymentError) {
      if (err.code === "sold_out") return { error: "Sorry: these pieces sold while your order waited for payment. Nothing was charged, and the order is closed." };
      if (err.code === "expired") return { error: "The time to pay for this order ran out, so it's closed and nothing was charged. Your pieces are back on sale: add them to your bag again to order." };
      return { error: err.code === "not_payable" ? "This order is no longer waiting for payment." : "The payment service is unavailable. Please try again in a minute." };
    }
    throw err;
  }
}
