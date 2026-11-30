/**
 * Housekeeping, run on a schedule (/api/cron/<job>; see the route for who calls it).
 * Correctness never depends on these running: holds expire by time, emails
 * are also sent straight after each request. They keep things tidy and retry.
 *
 *   frequent (when needed):  close abandoned online checkouts, mark lapsed holds, settle refunds Razorpay never
 *                            answered, back-in-stock alerts, send/retry emails
 *   daily:                   clear expired bags, old limit counters and used alerts; the call itself keeps Supabase awake
 */
import { and, eq, like, lt, or, sql } from "drizzle-orm";
import type { Db } from "@/db/create";
import { auditLogs, carts, orders, payments } from "@/db/schema";
import type { SendEmail } from "@/lib/email";
import { logActivity } from "@/modules/activity/log";
import { processOutbox } from "@/modules/email/outbox";
import type { RenderContext } from "@/modules/email/templates";
import { markLapsedReservations } from "@/modules/inventory/service";
import { clearOldLimits } from "@/modules/limits/service";
import type { Razorpay } from "@/modules/payments/razorpay";
import { reconcileRefunds } from "@/modules/payments/refunds";
import { abandonOrder, recordCapture } from "@/modules/payments/service";
import { clearOldAlerts, notifyRestocked } from "@/modules/alerts/service";

/** Online checkouts nobody paid for are cancelled after this long. Their holds lapsed long before. */
export const ABANDON_AFTER_MINUTES = 120;

/**
 * Before cancelling, ask Razorpay: a buyer may have paid while the browser
 * died and the webhook never came. Paid (or only authorized: captured here)
 * means the order is recorded as paid instead. If Razorpay can't be asked,
 * the order waits for the next run rather than being cancelled blind.
 */
export async function closeAbandonedCheckouts(db: Db, rzp: Razorpay | null, olderThanMinutes = ABANDON_AFTER_MINUTES): Promise<number> {
  const stale = await db
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.orderStatus, "pending_payment"),
        eq(orders.paymentStatus, "unpaid"),
        lt(orders.createdAt, sql`now() - make_interval(mins => ${olderThanMinutes})`),
      ),
    )
    .limit(200);
  let closed = 0;
  for (const o of stale) {
    if (rzp && (await paidAfterAll(db, rzp, o.id)) !== "unpaid") continue;
    await abandonOrder(db, o.id, "Not paid within two hours");
    closed++;
  }
  return closed;
}

/** What Razorpay knows about an order's payment attempts: "paid" (now recorded), "unpaid", or "unknown" (couldn't ask). */
async function paidAfterAll(db: Db, rzp: Razorpay, orderId: string): Promise<"paid" | "unpaid" | "unknown"> {
  const attempts = await db.select({ razorpayOrderId: payments.providerOrderId }).from(payments).where(eq(payments.orderId, orderId));
  for (const { razorpayOrderId } of attempts) {
    try {
      for (let p of await rzp.listOrderPayments(razorpayOrderId)) {
        if (p.status === "authorized") p = await rzp.capturePayment(p.id, p.amount);
        if (p.status === "captured") {
          await recordCapture(db, p, "job");
          return "paid";
        }
      }
    } catch (err) {
      console.error(`[jobs] couldn't ask Razorpay about order ${orderId}; trying next run`, (err as Error).message);
      return "unknown";
    }
  }
  return "unpaid";
}

export async function clearExpiredBags(db: Db): Promise<number> {
  const rows = await db.delete(carts).where(lt(carts.expiresAt, sql`now()`)).returning({ id: carts.id });
  return rows.length;
}

/** The log's own housekeeping: runs that did nothing go after a week, bag changes after a month. */
export async function clearOldActivity(db: Db): Promise<number> {
  const rows = await db
    .delete(auditLogs)
    .where(
      or(
        and(eq(auditLogs.action, "job.ran"), sql`coalesce(${auditLogs.metadata}->>'busy', '') <> 'true'`, lt(auditLogs.createdAt, sql`now() - interval '7 days'`)),
        and(like(auditLogs.action, "bag.%"), lt(auditLogs.createdAt, sql`now() - interval '30 days'`)),
      ),
    )
    .returning({ id: auditLogs.id });
  return rows.length;
}

export type JobName = "frequent" | "daily";

/** Did this run change anything? Anything above zero, at any depth. */
function didWork(result: unknown): boolean {
  if (typeof result === "number") return result > 0;
  return !!result && typeof result === "object" && Object.values(result).some(didWork);
}

/** Runs a job and writes down how it went, so the admin can see the jobs are running. */
export async function runJob(db: Db, job: JobName, mail: { send: SendEmail; ctx: RenderContext }, rzp: Razorpay | null = null) {
  try {
    const result = await doJob(db, job, mail, rzp);
    await logActivity(db, { action: "job.ran", resourceType: "job", resourceId: job, metadata: { job, busy: didWork(result), result } });
    return result;
  } catch (err) {
    await logActivity(db, { action: "job.failed", resourceType: "job", resourceId: job, metadata: { job, error: (err as Error).message.slice(0, 300) } });
    throw err;
  }
}

async function doJob(db: Db, job: JobName, mail: { send: SendEmail; ctx: RenderContext }, rzp: Razorpay | null = null) {
  if (job === "frequent") {
    const abandoned = await closeAbandonedCheckouts(db, rzp);
    const lapsedHolds = await markLapsedReservations(db);
    const refunds = rzp ? await reconcileRefunds(db, rzp) : 0;
    // After closing checkouts: their stock may be exactly what someone is waiting for.
    const restockAlerts = await notifyRestocked(db);
    const emails = await processOutbox(db, mail.send, mail.ctx, { limit: 50 });
    return { emails, abandoned, lapsedHolds, refunds, restockAlerts };
  }
  const bags = await clearExpiredBags(db);
  const limits = await clearOldLimits(db);
  const alerts = await clearOldAlerts(db);
  await clearOldActivity(db);
  return { bags, limits, alerts };
}
