import Link from "next/link";
import { parseRichText, type Inline } from "@/lib/rich-text";
import { ACROSS } from "@/lib/transition-types";

function Parts({ parts, linkClass }: { parts: Inline[]; linkClass: string }) {
  return parts.map((p, i) =>
    "href" in p ? (
      p.href.startsWith("/") ? (
        <Link key={i} href={p.href} transitionTypes={ACROSS} className={linkClass}>
          {p.text}
        </Link>
      ) : (
        <a key={i} href={p.href} className={linkClass} {...(p.href.startsWith("https:") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
          {p.text}
        </a>
      )
    ) : (
      <span key={i}>{p.text}</span>
    ),
  );
}

/** Text written in the admin (paragraphs, dashed bullets, [links](/page)) as the page shows it. */
export function RichText({ source, className, linkClass = "link text-espresso" }: { source: string; className?: string; linkClass?: string }) {
  const blocks = parseRichText(source);
  return (
    <div className={className}>
      {blocks.map((b, i) =>
        b.kind === "p" ? (
          <p key={i}>
            <Parts parts={b.parts} linkClass={linkClass} />
          </p>
        ) : (
          <ul key={i}>
            {b.items.map((item, j) => (
              <li key={j}>
                <Parts parts={item} linkClass={linkClass} />
              </li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}
