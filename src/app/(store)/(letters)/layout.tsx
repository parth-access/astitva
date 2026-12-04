import { LETTERS } from "@/components/storefront/letter";
import { LetterIndex } from "@/components/storefront/letter-index";

/** The policies and questions share one desk: the contents stay put while the letter changes. */
export default function LettersLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-sand">
      <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-start gap-6 px-4 pb-24 pt-8 sm:px-8 md:grid-cols-[13.5rem_minmax(0,1fr)] md:gap-12 md:pt-16">
        <LetterIndex letters={LETTERS} />
        <div className="max-w-3xl">{children}</div>
      </div>
    </div>
  );
}
