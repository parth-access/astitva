import type { Metadata } from "next";
import Link from "next/link";
import { FaqItem, NewFaqForm, type FaqRow } from "@/components/admin/faq-editor";
import { Card, Chip, PageHeader } from "@/components/admin/ui";
import { POLICY_PAGES } from "@/content/policies";
import { db } from "@/db/client";
import { requireAdmin } from "@/modules/auth/auth";
import { byTopic, getPolicyText } from "@/modules/content/queries";
import { listFaqForAdmin } from "@/modules/content/service";
import { FORWARD } from "@/lib/transition-types";

export const metadata: Metadata = { title: "Questions & policies" };

export default async function ContentPage() {
  const { role } = await requireAdmin();
  const [rows, policies] = await Promise.all([listFaqForAdmin(db), Promise.all(POLICY_PAGES.map((p) => getPolicyText(p.slug)))]);
  const faq: FaqRow[] = rows.map((r) => ({ id: r.id, topic: r.topic, question: r.question, answer: r.answer }));
  const topics = byTopic(faq);
  return (
    <div className="max-w-3xl space-y-8">
      <PageHeader title="Questions & policies" subtitle="The FAQ page and the five policy pages. Changes show on the site as soon as you save." />

      <Card
        title="Questions"
        intro={
          <>
            Grouped by topic, in the order shown. A blank line starts a new paragraph, a line starting with “- ” is a bullet, and{" "}
            <code className="rounded bg-sand/50 px-1">[size guide](/size-guide)</code> makes a link.
          </>
        }
      >
        <div className="space-y-8">
          {topics.map((t) => (
            <section key={t.topic} aria-label={t.topic}>
              <h3 className="mb-2 text-xs font-medium uppercase tracking-[0.18em] text-espresso-soft">{t.topic}</h3>
              <ul className="divide-y divide-sand/80 border-y border-sand/80">
                {(t.entries as FaqRow[]).map((row, i) => (
                  <FaqItem key={row.id} row={row} topics={topics.map((x) => x.topic)} first={i === 0} last={i === t.entries.length - 1} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Card>

      <Card title="Add a question" intro="Put it under a topic that's there, or type a new one.">
        <NewFaqForm topics={topics.map((t) => t.topic)} />
      </Card>

      <Card title="Policies" intro="Each page ends with your contact details from Lookbook & settings.">
        <ul className="divide-y divide-sand/80">
          {policies.map((p) =>
            p ? (
              <li key={p.slug} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span>
                  <span className="font-medium">{p.title}</span>
                  <span className="ml-2 text-sm text-espresso-soft">{p.sections.length} sections</span>
                </span>
                <span className="flex items-center gap-4">
                  <Chip tone={p.status === "final" ? "active" : "quiet"}>{p.status === "final" ? "Final" : "Draft"}</Chip>
                  {role === "owner" ? (
                    <Link href={`/admin/content/policies/${p.slug}`} transitionTypes={FORWARD} className="link text-sm">
                      Edit
                    </Link>
                  ) : null}
                </span>
              </li>
            ) : null,
          )}
        </ul>
      </Card>
    </div>
  );
}
