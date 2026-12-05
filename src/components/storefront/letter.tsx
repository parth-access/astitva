import type { ReactNode } from "react";
import { POLICY_PAGES } from "@/content/policies";

/**
 * The policies and questions, written as letters: one sheet of paper on a
 * sand desk, with their contents beside it (app/(store)/(letters)/layout.tsx).
 */

const NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
export const roman = (n: number) => NUMERALS[n - 1] ?? String(n);
export const lowerRoman = (n: number) => roman(n).toLowerCase();

export type LetterEntry = { href: string; title: string; numeral: string };

export const LETTERS: LetterEntry[] = [
  ...POLICY_PAGES.map((p, i) => ({ href: `/policies/${p.slug}`, title: p.title, numeral: roman(i + 1) })),
  { href: "/faq", title: "Questions", numeral: "?" },
];

/** A heading's own address within its letter: "Where we deliver" → "where-we-deliver". */
export function sectionId(heading: string) {
  return heading
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** The sheet itself: its place in the set above, then the letter. */
export function LetterSheet({ kicker, aside, children }: { kicker: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <article className="bg-paper px-6 py-10 shadow-[0_24px_48px_rgb(52_37_30/0.12)] sm:px-12 sm:py-14 lg:px-16 lg:py-16">
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-taupe/60 pb-4 text-xs uppercase tracking-[0.2em] text-espresso-soft">
        <span>{kicker}</span>
        {aside ? <span className="normal-case tracking-normal">{aside}</span> : null}
      </div>
      {children}
    </article>
  );
}

/** A numbered section heading, its own link: "ii. Where we deliver". */
export function LetterHeading({ n, id, children }: { n: number; id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="group mt-12 scroll-mt-8 font-display text-2xl leading-snug">
      <a href={`#${id}`} className="hover:text-burgundy">
        <span className="mr-2 italic text-burgundy">{lowerRoman(n)}.</span>
        {children}
        <span aria-hidden="true" className="ml-2 text-taupe opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100">
          §
        </span>
      </a>
    </h2>
  );
}
