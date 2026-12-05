import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { pageMeta } from "@/lib/seo";
import { whatsappLink } from "@/lib/format";
import { formatMobile } from "@/lib/india";
import { ACROSS } from "@/lib/transition-types";
import { getConcierge } from "@/modules/catalog/queries";

export const metadata: Metadata = pageMeta({
  title: "Contact",
  description: "Ask Astitva about a piece, its fit or an order, on WhatsApp or by email.",
  path: "/contact",
});

/** "919812345678" → "+91 98123 45678"; other countries as given. */
function showWhatsapp(n: string) {
  return n.length === 12 && n.startsWith("91") ? formatMobile(n.slice(2)) : `+${n}`;
}

const row = "group flex min-h-12 items-center justify-between gap-4 border-t border-espresso/25 py-3 text-sm transition-colors hover:text-burgundy";

/**
 * The contact page's signature: a note card on a dark desk, WhatsApp first.
 * WhatsApp, email and the concierge's name come from Lookbook & settings.
 */
export default async function ContactPage() {
  const c = await getConcierge();
  const who = c.name?.trim() || null;
  return (
    <div className="bg-espresso text-ivory">
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 pb-24 pt-14 sm:px-8 md:grid-cols-[1fr_minmax(0,28rem)] md:gap-16 md:pb-32 md:pt-24">
        <div>
          <p className="text-xs uppercase tracking-[0.24em] text-sand">Contact</p>
          <h1 className="mt-4 text-5xl leading-[0.98] md:text-7xl">
            A person,
            <br />
            <span className="italic">not a form.</span>
          </h1>
          <p className="mt-6 max-w-md leading-relaxed text-sand">
            Unsure about a fit, a colour or an order on its way? Write to {who ?? "us"}. A real person reads every message and replies as soon as we can.
          </p>
          <div className="mt-8 flex items-center gap-4">
            <span className="flex size-16 shrink-0 items-end justify-center overflow-hidden rounded-full bg-champagne">
              <Image src="/brand/mascot.webp" alt="" width={58} height={58} className="block w-[90%]" />
            </span>
            <span className="font-accent text-xl italic text-champagne">Photos of what you&apos;re wearing are welcome.</span>
          </div>
        </div>

        <div className="flex justify-center">
          <div className="relative w-full max-w-md -rotate-2 bg-champagne px-8 pb-9 pt-11 text-espresso shadow-[0_30px_60px_rgb(0_0_0/0.35)] motion-reduce:rotate-0 sm:px-10">
            <span aria-hidden="true" className="absolute -top-3.5 left-1/2 h-7 w-28 -translate-x-1/2 rotate-3 bg-sand/85" />
            <h2 className="font-accent text-4xl italic leading-none">Write to us</h2>

            <div className="mt-6 grid gap-3">
              {c.whatsapp ? (
                <a
                  href={whatsappLink(c.whatsapp, "Hello Astitva, ")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-13 items-center justify-center gap-2.5 rounded-full bg-burgundy px-6 text-[0.95rem] font-medium text-ivory transition-colors hover:bg-burgundy-deep"
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                    <path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z" />
                  </svg>
                  Message on WhatsApp
                </a>
              ) : null}
              {c.email ? (
                <a
                  href={`mailto:${c.email}`}
                  className="flex min-h-12 items-center justify-center break-all rounded-full border border-espresso px-6 text-center text-sm transition-colors hover:border-burgundy hover:text-burgundy"
                >
                  {c.email}
                </a>
              ) : null}
              {c.whatsapp ? <p className="text-center text-sm tabular-nums text-espresso-soft">WhatsApp {showWhatsapp(c.whatsapp)}</p> : null}
            </div>

            <nav aria-label="Before you write" className="mt-6 border-b border-espresso/25">
              <Link href="/orders" transitionTypes={ACROSS} className={row}>
                Where is my order?<span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">→</span>
              </Link>
              <Link href="/size-guide" transitionTypes={ACROSS} className={row}>
                How will it fit?<span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">→</span>
              </Link>
              <Link href="/faq" transitionTypes={ACROSS} className={row}>
                Payment, delivery and returns<span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">→</span>
              </Link>
            </nav>
            <p className="mt-4 text-xs leading-relaxed text-espresso-soft">About an order? Tell us its number (it starts with AST-) and we&apos;ll find it straight away.</p>

            <p className="mt-5 text-right font-accent text-2xl italic">— {who ?? "Astitva"}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
