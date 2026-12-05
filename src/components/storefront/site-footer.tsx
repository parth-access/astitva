import Link from "next/link";
import { ACROSS } from "@/lib/transition-types";
import { LETTERS } from "./letter";
import { whatsappLink } from "@/lib/format";
import { profileLabel } from "@/lib/profiles";
import { ProfileIcon } from "@/components/brand/profile-icon";
import { AnalyticsChoiceLink } from "./analytics";

/** `delivery`: what delivery costs, from the same settings checkout charges by. `whatsapp`: the concierge's number, if set. */
export function SiteFooter({ profiles, delivery, whatsapp }: { profiles: string[]; delivery: string; whatsapp: string | null }) {
  return (
    <footer className="mt-32 border-t border-taupe/30 print:hidden">
      <div className="mx-auto grid max-w-6xl gap-12 px-4 pb-10 pt-16 sm:px-8 md:grid-cols-12">
        <div className="md:col-span-5">
          <p className="font-display text-3xl italic">Astitva</p>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-espresso-soft">
            A few styles, chosen by hand, in the colours we couldn&apos;t choose between.
          </p>
          <ul aria-label="Buying from us" className="mt-5 space-y-1.5 text-sm">
            <li className="font-medium text-olive">{delivery}</li>
            <li className="text-espresso-soft">Paid online through Razorpay: UPI, cards or net banking</li>
          </ul>
          {profiles.length ? (
            // rel="me": these profiles are the brand's own (Lookbook & settings, "Profiles elsewhere").
            <ul aria-label="Astitva elsewhere" className="mt-6 flex flex-wrap gap-2">
              {profiles.map((href) => (
                <li key={href}>
                  <a
                    href={href}
                    rel="me noopener"
                    target="_blank"
                    aria-label={profileLabel(href)}
                    title={profileLabel(href)}
                    className="grid size-11 place-items-center rounded-full border border-taupe/50 text-espresso hover:border-burgundy hover:bg-burgundy hover:text-ivory"
                  >
                    <ProfileIcon href={href} />
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <nav aria-label="The house" className="md:col-span-2 md:col-start-7">
          <h2 className="font-sans text-sm font-semibold">The house</h2>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li>
              <Link className="link" transitionTypes={ACROSS} href="/about">About</Link>
            </li>
            <li>
              <Link className="link" transitionTypes={ACROSS} href="/guides">Styling guides</Link>
            </li>
            <li>
              <Link className="link" transitionTypes={ACROSS} href="/contact">Contact</Link>
            </li>
            {whatsapp ? (
              <li>
                <a className="link" href={whatsappLink(whatsapp, "Hello Astitva, ")} target="_blank" rel="noopener noreferrer">
                  WhatsApp
                </a>
              </li>
            ) : null}
          </ul>
        </nav>
        <nav aria-label="Help" className="md:col-span-2">
          <h2 className="font-sans text-sm font-semibold">Help</h2>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li>
              <Link className="link" transitionTypes={ACROSS} href="/size-guide">Size guide</Link>
            </li>
            <li>
              <Link className="link" transitionTypes={ACROSS} href="/faq">Questions</Link>
            </li>
            <li>
              <Link className="link" transitionTypes={ACROSS} href="/orders">Find your order</Link>
            </li>
          </ul>
        </nav>
        <nav aria-label="The small print" className="md:col-span-2">
          <h2 className="font-sans text-sm font-semibold">The small print</h2>
          <ul className="mt-4 space-y-2.5 text-sm">
            {LETTERS.filter((l) => l.href.startsWith("/policies/")).map((l) => (
              <li key={l.href} className="flex gap-2">
                <span aria-hidden="true" className="w-6 shrink-0 font-display italic text-espresso-soft">{l.numeral}</span>
                <Link className="link" transitionTypes={ACROSS} href={l.href}>{l.title}</Link>
              </li>
            ))}
            <li className="pl-8">
              <AnalyticsChoiceLink className="link" />
            </li>
          </ul>
        </nav>
      </div>
      <p className="mx-auto max-w-6xl px-4 pb-10 text-xs text-espresso-soft sm:px-8">
        {/* The registered name is Astitva. No address is published; add the GSTIN here once there is one. */}
        &copy; Astitva. All rights reserved.
      </p>
    </footer>
  );
}
