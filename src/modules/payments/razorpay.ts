/**
 * The few Razorpay calls we make, over its REST API (no SDK), and the two
 * signature checks. Framework-free; `fetch` is injectable so tests can stand
 * in for Razorpay.
 *
 * Docs: Orders API (create), Payments API (fetch, capture), Standard
 * Checkout signature (order_id|payment_id), webhook signature (raw body).
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export type RazorpayKeys = { keyId: string; keySecret: string };

export type RazorpayOrder = { id: string; amount: number; currency: string; receipt: string | null; status: string };
export type RazorpayPayment = {
  id: string;
  order_id: string | null;
  amount: number;
  currency: string;
  /** created | authorized | captured | refunded | failed */
  status: string;
  method?: string;
  error_description?: string | null;
};

export type RazorpayRefund = {
  id: string;
  payment_id: string;
  amount: number;
  /** pending | processed | failed */
  status: string;
  notes?: Record<string, string> | unknown[];
};

export class RazorpayError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "RazorpayError";
  }
}

export type Razorpay = {
  keyId: string;
  /** Test keys start rzp_test_: no money moves. */
  testMode: boolean;
  createOrder(input: { amountMinor: number; receipt: string; notes: Record<string, string> }): Promise<RazorpayOrder>;
  fetchPayment(paymentId: string): Promise<RazorpayPayment>;
  /** Every payment made against a Razorpay order, to learn whether one went through that we never heard about. */
  listOrderPayments(razorpayOrderId: string): Promise<RazorpayPayment[]>;
  capturePayment(paymentId: string, amountMinor: number): Promise<RazorpayPayment>;
  /** Refund part or all of a captured payment, back to how it was paid. */
  refundPayment(paymentId: string, amountMinor: number, notes: Record<string, string>): Promise<RazorpayRefund>;
  /** The refunds made on a payment, to learn whether a refund we asked for (and heard nothing back about) exists. */
  listRefunds(paymentId: string): Promise<RazorpayRefund[]>;
  fetchRefund(refundId: string): Promise<RazorpayRefund>;
  /** Standard Checkout's handler signature: HMAC-SHA256 of "order_id|payment_id" with the key secret. */
  isCheckoutSignature(orderId: string, paymentId: string, signature: string): boolean;
};

const API = "https://api.razorpay.com/v1";

type RazorpayErrorBody = { code?: string; description?: string; reason?: string | null; source?: string | null; step?: string | null; field?: string | null };

/** "invalid request sent (reason: …, source: …, step: …)", leaving out what Razorpay marks as not applicable. */
export function describeError(e: RazorpayErrorBody): string {
  const known = (v: string | null | undefined) => (v && v !== "NA" ? v : null);
  const extra = (["reason", "source", "step", "field"] as const).flatMap((k) => (known(e[k]) ? [`${k}: ${e[k]}`] : []));
  return extra.length ? `${e.description} (${extra.join(", ")})` : (e.description ?? "");
}

function sameHex(expected: string, given: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function hmacHex(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

/** Webhooks are signed over the raw request body with the webhook secret (set in the dashboard). */
export function isWebhookSignature(rawBody: string, signature: string | null, webhookSecret: string): boolean {
  if (!signature) return false;
  return sameHex(hmacHex(webhookSecret, rawBody), signature);
}

export function createRazorpay(keys: RazorpayKeys, fetchImpl: typeof fetch = fetch): Razorpay {
  const auth = `Basic ${Buffer.from(`${keys.keyId}:${keys.keySecret}`).toString("base64")}`;

  async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const res = await fetchImpl(`${API}${path}`, {
      method,
      headers: { authorization: auth, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    if (!res.ok) {
      // Razorpay's error body names the problem; it never contains card data.
      // A vague description ("invalid request sent") often comes with a reason,
      // source and step that say more, so those are kept too.
      let reason = text.slice(0, 300);
      try {
        const e = (JSON.parse(text) as { error?: RazorpayErrorBody }).error;
        if (e?.description) reason = describeError(e);
      } catch {}
      throw new RazorpayError(`Razorpay ${method} ${path.split("?")[0]} failed (${res.status}): ${reason}`, res.status);
    }
    return JSON.parse(text) as T;
  }

  return {
    keyId: keys.keyId,
    testMode: keys.keyId.startsWith("rzp_test_"),
    createOrder: ({ amountMinor, receipt, notes }) =>
      call<RazorpayOrder>("POST", "/orders", { amount: amountMinor, currency: "INR", receipt, notes }),
    fetchPayment: (paymentId) => call<RazorpayPayment>("GET", `/payments/${encodeURIComponent(paymentId)}`),
    listOrderPayments: async (razorpayOrderId) =>
      (await call<{ items: RazorpayPayment[] }>("GET", `/orders/${encodeURIComponent(razorpayOrderId)}/payments`)).items,
    capturePayment: (paymentId, amountMinor) =>
      call<RazorpayPayment>("POST", `/payments/${encodeURIComponent(paymentId)}/capture`, { amount: amountMinor, currency: "INR" }),
    refundPayment: (paymentId, amountMinor, notes) =>
      call<RazorpayRefund>("POST", `/payments/${encodeURIComponent(paymentId)}/refund`, { amount: amountMinor, speed: "normal", notes }),
    listRefunds: async (paymentId) =>
      (await call<{ items: RazorpayRefund[] }>("GET", `/payments/${encodeURIComponent(paymentId)}/refunds?count=100`)).items,
    fetchRefund: (refundId) => call<RazorpayRefund>("GET", `/refunds/${encodeURIComponent(refundId)}`),
    isCheckoutSignature: (orderId, paymentId, signature) => sameHex(hmacHex(keys.keySecret, `${orderId}|${paymentId}`), signature),
  };
}
