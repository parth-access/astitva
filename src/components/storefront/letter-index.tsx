"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { ACROSS } from "@/lib/transition-types";
import type { LetterEntry } from "./letter";

/**
 * The small print's contents, beside the letter (a row to swipe on phones).
 * It lives in the layout, so moving between letters keeps it in place.
 */
export function LetterIndex({ letters }: { letters: LetterEntry[] }) {
  const path = usePathname();
  const current = useRef<HTMLAnchorElement>(null);
  // On a phone the row may start with this letter off to the side.
  useEffect(() => {
    current.current?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [path]);
  return (
    <nav aria-label="The small print" className="md:sticky md:top-8">
      <p className="hidden text-xs font-semibold uppercase tracking-[0.22em] md:mb-4 md:block">The small print</p>
      <ul className="-mx-4 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-col md:overflow-visible md:px-0">
        {letters.map((l) => {
          const here = path === l.href;
          return (
            <li key={l.href} className={l.numeral === "?" ? "md:mt-3 md:border-t md:border-espresso/20 md:pt-3" : undefined}>
              <Link
                href={l.href}
                transitionTypes={ACROSS}
                ref={here ? current : undefined}
                aria-current={here ? "page" : undefined}
                className={`flex min-h-11 items-baseline gap-3 whitespace-nowrap rounded-sm px-4 py-2.5 text-sm transition-colors ${
                  here ? "bg-ivory font-medium" : "hover:bg-ivory/50"
                }`}
              >
                <span className={`w-6 shrink-0 font-display italic ${here ? "text-burgundy" : ""}`}>{l.numeral}</span>
                {l.title}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
