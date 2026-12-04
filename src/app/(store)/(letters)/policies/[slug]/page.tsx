import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Reveal } from "@/components/brand/reveal";
import { LetterHeading, LetterSheet, roman, sectionId } from "@/components/storefront/letter";
import { getPolicy, POLICY_PAGES, type PolicyBlock } from "@/content/policies";
import { whatsappLink } from "@/lib/format";
import { pageMeta } from "@/lib/seo";
import { ACROSS } from "@/lib/transition-types";
import { getConcierge } from "@/modules/catalog/queries";

export function generateStaticParams() {
  return POLICY_PAGES.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/policies/[slug]">): Promise<Metadata> {
  const policy = getPolicy((await params).slug);
  if (!policy) return { title: "Not found", robots: { index: false } };
  return {
    ...pageMeta({ title: policy.title, description: policy.summary, path: `/policies/${policy.slug}` }),
    // A draft isn't a promise yet: keep it out of search until Krishna confirms it.
    ...(policy.status === "draft" ? { robots: { index: false, follow: true } } : {}),
  };
}

function Blocks({ blocks }: { blocks: PolicyBlock[] }) {
  return blocks.map((b, i) =>
    typeof b === "string" ? (
      <p key={i}>{b}</p>
    ) : (
      <ul key={i}>
        {b.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    ),
  );
}

const CONTACT_HEADING = "Questions and complaints";

async function PolicyView({ params }: PageProps<"/policies/[slug]">) {
  const policy = getPolicy((await params).slug);
  if (!policy) notFound();
  const place = POLICY_PAGES.indexOf(policy) + 1;
  // The grievance contact the e-commerce rules ask for, from the admin's settings.
  const contact = await getConcierge();
  const [lead, ...rest] = policy.intro;
  return (
    <LetterSheet kicker={`Policy ${roman(place)} of ${roman(POLICY_PAGES.length)}`}>
      <h1 className="mt-8 text-5xl leading-none md:text-6xl">{policy.title}</h1>
      {policy.status === "draft" && (
        <p className="mt-6 border-l-2 border-gold bg-champagne/60 px-4 py-3 text-sm">
          This policy is being finalised and may change. If anything here matters for your order, message us before you buy.
        </p>
      )}
      <div className="prose-astitva mt-6 max-w-none leading-[1.75]">
        {/* A short opening line is set large, like the start of a letter. */}
        {typeof lead === "string" && lead.length <= 160 ? (
          <>
            <p className="font-accent text-2xl italic leading-snug">{lead}</p>
            <Blocks blocks={rest} />
          </>
        ) : (
          <Blocks blocks={policy.intro} />
        )}
        {policy.sections.map((s, i) => (
          <section key={s.heading}>
            <LetterHeading n={i + 1} id={sectionId(s.heading)}>
              {s.heading}
            </LetterHeading>
            <Blocks blocks={s.body} />
          </section>
        ))}
        <section>
          <LetterHeading n={policy.sections.length + 1} id={sectionId(CONTACT_HEADING)}>
            {CONTACT_HEADING}
          </LetterHeading>
          <p>
            Write to {contact.name ?? "us"}
            {contact.name ? ", who looks after orders and complaints" : ""}. We reply to every message, usually within a working day, and resolve
            complaints within a month at most.
          </p>
          <ul>
            {contact.email ? (
              <li>
                Email:{" "}
                <a href={`mailto:${contact.email}`} className="link">
                  {contact.email}
                </a>
              </li>
            ) : null}
            {contact.whatsapp ? (
              <li>
                WhatsApp:{" "}
                <a href={whatsappLink(contact.whatsapp, "Hello Astitva, ")} target="_blank" rel="noopener noreferrer" className="link">
                  message us
                </a>
              </li>
            ) : null}
            <li>
              Or see{" "}
              <Link href="/contact" transitionTypes={ACROSS} className="link">
                Contact
              </Link>
              .
            </li>
          </ul>
        </section>
      </div>
      <p className="mt-10 border-t border-taupe/60 pt-6 font-accent text-3xl italic">{contact.name ?? "Astitva"}</p>
    </LetterSheet>
  );
}

export default function PolicyPage(props: PageProps<"/policies/[slug]">) {
  return (
    <Reveal fallback={null}>
      <PolicyView {...props} />
    </Reveal>
  );
}
