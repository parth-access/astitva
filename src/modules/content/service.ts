import { and, asc, desc, eq, gt, lt, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db, Tx } from "@/db/create";
import { auditLogs, faqEntries, policyTexts } from "@/db/schema";
import { FAQ_DEFAULT } from "@/content/faq";
import type { FieldErrors } from "@/modules/catalog-admin/input";

/*
 * Krishna's edits to the FAQ and the policies. The FAQ starts as the answers
 * in content/faq.ts; the admin copies them in the first time it's opened, so
 * every question has an id to edit by.
 */

const words = (label: string, max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : ""),
    z.string().min(1, `${label}, please.`).max(max, `Keep this under ${max.toLocaleString("en-IN")} characters.`),
  );

const faqSchema = z.object({
  topic: words("A topic", 60),
  question: words("The question", 200),
  answer: words("The answer", 4_000),
});
export type FaqInput = z.infer<typeof faqSchema>;

const policySchema = z.object({
  intro: z.preprocess((v) => (typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : ""), z.string().max(4_000)),
  sections: z
    .array(z.object({ heading: words("A heading", 120), body: words("Some words under it", 8_000) }))
    .min(1, "Keep at least one section.")
    .max(20, "Up to 20 sections."),
  isFinal: z.boolean(),
});
export type PolicyInput = z.infer<typeof policySchema>;

function errorsOf(issues: z.core.$ZodIssue[]): FieldErrors {
  const errors: FieldErrors = {};
  for (const i of issues) errors[i.path.join(".") || "form"] ??= i.message;
  return errors;
}

export function parseFaqForm(form: FormData): { ok: true; data: FaqInput } | { ok: false; errors: FieldErrors } {
  const parsed = faqSchema.safeParse({ topic: form.get("topic"), question: form.get("question"), answer: form.get("answer") });
  return parsed.success ? { ok: true, data: parsed.data } : { ok: false, errors: errorsOf(parsed.error.issues) };
}

/** Sections come as heading.0, body.0, heading.1…; a section left wholly blank is dropped. */
export function parsePolicyForm(form: FormData): { ok: true; data: PolicyInput } | { ok: false; errors: FieldErrors } {
  const sections: { heading: string; body: string }[] = [];
  for (let i = 0; form.has(`heading.${i}`); i++) {
    const heading = String(form.get(`heading.${i}`) ?? "");
    const body = String(form.get(`body.${i}`) ?? "");
    if (heading.trim() || body.trim()) sections.push({ heading, body });
  }
  const parsed = policySchema.safeParse({ intro: form.get("intro"), sections, isFinal: form.get("isFinal") === "on" });
  if (parsed.success) return { ok: true, data: parsed.data };
  // Errors name the section as the form numbers it: sections.2.body → body.2.
  const errors: FieldErrors = {};
  for (const i of parsed.error.issues) {
    const [first, n, field] = i.path;
    const key = first === "sections" && field ? `${String(field)}.${String(n)}` : String(first ?? "form");
    errors[key] ??= i.message;
  }
  return { ok: false, errors };
}

/** Copy the first answers in, once, so they can be edited one by one. */
export async function ensureFaq(db: Db) {
  await db.transaction(async (tx) => {
    // One copy even if two admins open the page at once.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('faq_entries_seed'))`);
    const [any] = await tx.select({ id: faqEntries.id }).from(faqEntries).limit(1);
    if (any) return;
    await tx.insert(faqEntries).values(FAQ_DEFAULT.map((e, i) => ({ ...e, position: (i + 1) * 10 })));
  });
}

export async function listFaqForAdmin(db: Db) {
  await ensureFaq(db);
  return db.select().from(faqEntries).orderBy(asc(faqEntries.position));
}

async function log(tx: Tx, actorId: string, action: string, resourceId: string, metadata: Record<string, unknown> = {}) {
  await tx.insert(auditLogs).values({ actorId, action, resourceType: action.split(".")[0]!, resourceId, metadata });
}

/** A new question goes last in its topic (or last of all, for a new topic). */
export async function saveFaq(db: Db, id: string | null, input: FaqInput, actorId: string) {
  await db.transaction(async (tx) => {
    if (id) {
      await tx.update(faqEntries).set(input).where(eq(faqEntries.id, id));
      await log(tx, actorId, "faq.updated", id, { question: input.question });
      return;
    }
    const [lastInTopic] = await tx
      .select({ position: faqEntries.position })
      .from(faqEntries)
      .where(eq(faqEntries.topic, input.topic))
      .orderBy(desc(faqEntries.position))
      .limit(1);
    let position: number;
    if (lastInTopic) {
      // Room after the topic's last question: shift everything after it along.
      await tx.update(faqEntries).set({ position: sql`${faqEntries.position} + 10` }).where(gt(faqEntries.position, lastInTopic.position));
      position = lastInTopic.position + 5;
    } else {
      const [last] = await tx.select({ position: faqEntries.position }).from(faqEntries).orderBy(desc(faqEntries.position)).limit(1);
      position = (last?.position ?? 0) + 10;
    }
    const [row] = await tx.insert(faqEntries).values({ ...input, position }).returning({ id: faqEntries.id });
    await log(tx, actorId, "faq.added", row!.id, { question: input.question });
  });
}

export async function deleteFaq(db: Db, id: string, actorId: string) {
  await db.transaction(async (tx) => {
    const [gone] = await tx.delete(faqEntries).where(eq(faqEntries.id, id)).returning({ question: faqEntries.question });
    if (gone) await log(tx, actorId, "faq.deleted", id, { question: gone.question });
  });
}

/** Swap with the question just above or below it in the same topic. */
export async function moveFaq(db: Db, id: string, direction: "up" | "down") {
  await db.transaction(async (tx) => {
    const [me] = await tx.select().from(faqEntries).where(eq(faqEntries.id, id)).for("update");
    if (!me) return;
    const [other] = await tx
      .select()
      .from(faqEntries)
      .where(and(eq(faqEntries.topic, me.topic), direction === "up" ? lt(faqEntries.position, me.position) : gt(faqEntries.position, me.position)))
      .orderBy(direction === "up" ? desc(faqEntries.position) : asc(faqEntries.position))
      .limit(1)
      .for("update");
    if (!other) return;
    await tx.update(faqEntries).set({ position: other.position }).where(eq(faqEntries.id, me.id));
    await tx.update(faqEntries).set({ position: me.position }).where(eq(faqEntries.id, other.id));
  });
}

export async function savePolicy(db: Db, slug: string, input: PolicyInput, actorId: string) {
  await db.transaction(async (tx) => {
    await tx
      .insert(policyTexts)
      .values({ slug, ...input })
      .onConflictDoUpdate({ target: policyTexts.slug, set: input });
    await log(tx, actorId, "policy.updated", slug, { isFinal: input.isFinal, sections: input.sections.length });
  });
}

/** Back to the wording in content/policies.ts. */
export async function resetPolicy(db: Db, slug: string, actorId: string) {
  await db.transaction(async (tx) => {
    await tx.delete(policyTexts).where(eq(policyTexts.slug, slug));
    await log(tx, actorId, "policy.reset", slug);
  });
}
