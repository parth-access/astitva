import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/brand/json-ld";
import { LetterHeading, LetterSheet, lowerRoman, sectionId } from "@/components/storefront/letter";
import { RichText } from "@/components/storefront/rich-text";
import { richTextPlain } from "@/lib/rich-text";
import { faqLd, pageMeta } from "@/lib/seo";
import { ACROSS } from "@/lib/transition-types";
import { byTopic, getFaq } from "@/modules/content/queries";

export const metadata: Metadata = pageMeta({
  title: "Questions: sizes, delivery, payment and returns",
  description: "Answers about Astitva's pieces, sizes, ordering, payment (UPI, cards, net banking), delivery across India and returns.",
  path: "/faq",
});

/*
 * Krishna writes these in the admin (Questions & policies). Every answer
 * should describe what the site actually does; where a policy isn't final,
 * point to its page rather than promising anything.
 */
export default async function FaqPage() {
  const entries = await getFaq();
  const topics = byTopic(entries).map((t) => ({ ...t, id: sectionId(t.topic) }));
  return (
    <LetterSheet kicker="Before you ask" aside={`${entries.length} answers`}>
      <JsonLd data={faqLd(entries.map((e) => ({ question: e.question, answer: richTextPlain(e.answer) })))} />
      <h1 className="mt-8 text-5xl leading-none md:text-6xl">Questions</h1>
      <nav aria-label="Topics" className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {topics.map((t, i) => (
          <a key={t.id} href={`#${t.id}`} className="link">
            <span className="mr-1.5 font-display italic text-burgundy">{lowerRoman(i + 1)}.</span>
            {t.topic}
          </a>
        ))}
      </nav>

      {topics.map((t, i) => (
        <section key={t.id} aria-labelledby={t.id}>
          <LetterHeading n={i + 1} id={t.id}>
            {t.topic}
          </LetterHeading>
          <div className="mt-4 divide-y divide-taupe/40 border-y border-taupe/40">
            {t.entries.map((f) => (
              <details key={f.question} className="group py-5">
                <summary className="flex cursor-pointer list-none items-start justify-between gap-6 font-display text-xl leading-snug [&::-webkit-details-marker]:hidden">
                  {f.question}
                  <span aria-hidden="true" className="mt-1 shrink-0 text-2xl leading-none text-espresso-soft transition-transform duration-300 group-open:rotate-45">
                    +
                  </span>
                </summary>
                <RichText source={f.answer} className="mt-3 max-w-2xl space-y-3 leading-relaxed text-espresso-soft [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5" />
              </details>
            ))}
          </div>
        </section>
      ))}

      <p className="mt-12 border-t border-taupe/60 pt-6 text-espresso-soft">
        Didn&apos;t find it?{" "}
        <Link className="link text-espresso" href="/contact" transitionTypes={ACROSS}>
          Ask us
        </Link>
        .
      </p>
    </LetterSheet>
  );
}
