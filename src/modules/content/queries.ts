import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { faqEntries, policyTexts } from "@/db/schema";
import { getPolicy, policyDefault, type PolicyText } from "@/content/policies";

/** Tag for the FAQ and the policies Krishna edits: saving them refreshes those pages. */
export const CONTENT_TAG = "content";

export type FaqEntry = { topic: string; question: string; answer: string };

/** The FAQ in order, as Krishna keeps it (migration 0028 put the first answers in). */
export async function getFaq(): Promise<FaqEntry[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CONTENT_TAG);
  return db
    .select({ topic: faqEntries.topic, question: faqEntries.question, answer: faqEntries.answer })
    .from(faqEntries)
    .orderBy(asc(faqEntries.position));
}

/** A policy as the site shows it: Krishna's wording if she has saved one, else the file's. */
export async function getPolicyText(slug: string): Promise<PolicyText | null> {
  "use cache";
  cacheLife("hours");
  cacheTag(CONTENT_TAG);
  const page = getPolicy(slug);
  if (!page) return null;
  const base = policyDefault(page);
  const [row] = await db.select().from(policyTexts).where(eq(policyTexts.slug, slug));
  return row ? { ...base, intro: row.intro, sections: row.sections, status: row.isFinal ? "final" : "draft" } : base;
}

/** The FAQ's topics in order, each with its questions. */
export function byTopic(entries: FaqEntry[]): { topic: string; entries: FaqEntry[] }[] {
  const out: { topic: string; entries: FaqEntry[] }[] = [];
  for (const e of entries) {
    const group = out.find((g) => g.topic === e.topic);
    if (group) group.entries.push(e);
    else out.push({ topic: e.topic, entries: [e] });
  }
  return out;
}
