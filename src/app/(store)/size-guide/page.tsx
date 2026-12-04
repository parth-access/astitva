import type { Metadata } from "next";
import { FitFinder } from "@/components/storefront/fit-finder";
import { pageMeta } from "@/lib/seo";
import { getConcierge, listFitPieces } from "@/modules/catalog/queries";

export const metadata: Metadata = pageMeta({
  title: "Size guide",
  description: "Set your bust, waist and hip and see how much room each Astitva piece leaves you, with how to measure yourself and how we measure the garments.",
  path: "/size-guide",
});

/** The dress form, with the three places to measure yourself. */
function DressForm() {
  return (
    <svg viewBox="0 0 300 400" className="h-auto w-36 shrink-0 sm:w-44" role="img" aria-label="A dress form with bust, waist and hip marked around it">
      <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
        <path
          className="fill-champagne"
          d="M135 30 L165 30 L165 44 C190 48 212 58 214 80 C218 104 218 122 210 140 C200 162 188 176 188 192 C188 214 206 236 208 262 C209 278 200 290 150 292 C100 290 91 278 92 262 C94 236 112 214 112 192 C112 176 100 162 90 140 C82 122 82 104 86 80 C88 58 110 48 135 44 Z"
        />
        <path d="M150 292 L150 380 M112 392 L150 380 L188 392" />
      </g>
      <g fill="none" className="stroke-burgundy" strokeWidth="1.8" strokeDasharray="5 4">
        <path d="M84 116 Q150 134 216 116" />
        <path d="M110 192 Q150 204 190 192" />
        <path d="M91 262 Q150 278 209 262" />
      </g>
      <g className="fill-espresso" fontSize="14" fontFamily="var(--font-sans)">
        <text x="226" y="121">Bust</text>
        <text x="200" y="197">Waist</text>
        <text x="220" y="267">Hip</text>
      </g>
    </svg>
  );
}

/** A top laid flat, measured across and doubled. */
function FlatGarment() {
  return (
    <svg viewBox="0 0 300 300" className="h-auto w-40 shrink-0 sm:w-48" role="img" aria-label="A top laid flat, measured straight across at bust, waist and hip, each doubled">
      <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
        <path className="fill-champagne" d="M112 40 L188 40 L254 74 L236 134 L212 124 L212 266 L88 266 L88 124 L64 134 L46 74 Z" />
        <path d="M122 40 Q150 64 178 40" />
      </g>
      <g className="stroke-burgundy" strokeWidth="1.8" fill="none">
        <path d="M94 118 L206 118 M94 190 L206 190 M94 254 L206 254" strokeDasharray="5 4" />
        <path d="M94 111 L94 125 M206 111 L206 125 M94 183 L94 197 M206 183 L206 197 M94 247 L94 261 M206 247 L206 261" />
      </g>
      <g className="fill-espresso" fontSize="13" fontFamily="var(--font-sans)" textAnchor="middle">
        <text x="150" y="108">bust × 2</text>
        <text x="150" y="180">waist × 2</text>
        <text x="150" y="244">hip × 2</text>
      </g>
    </svg>
  );
}

export default async function SizeGuidePage() {
  const [pieces, { whatsapp }] = await Promise.all([listFitPieces(), getConcierge()]);
  return (
    <div className="pb-8">
      <FitFinder pieces={pieces} whatsapp={whatsapp} />

      <section aria-labelledby="measure-h" className="mt-8 bg-champagne px-4 py-14 sm:px-8">
        <div className="mx-auto grid max-w-6xl gap-8">
          <h2 id="measure-h" className="text-3xl md:text-4xl">
            Two tapes, <span className="italic">one around you, one across the garment</span>
          </h2>
          <div className="grid gap-6 md:grid-cols-2">
            <figure className="flex flex-wrap items-center gap-6 bg-paper p-6 sm:p-8">
              <DressForm />
              <figcaption className="grid min-w-0 flex-1 basis-52 gap-3 leading-relaxed">
                <span className="text-xs uppercase tracking-[0.2em] text-espresso-soft">Around you</span>
                <span>
                  <b className="font-semibold">Bust</b> · the fullest part of your chest, tape level under the arms.
                </span>
                <span>
                  <b className="font-semibold">Waist</b> · the narrowest part of your torso.
                </span>
                <span>
                  <b className="font-semibold">Hip</b> · the fullest part of your hips, feet together.
                </span>
                <span className="text-sm text-espresso-soft">Snug, not tight, and keep the tape level all the way round.</span>
              </figcaption>
            </figure>
            <figure className="flex flex-wrap items-center gap-6 bg-paper p-6 sm:p-8">
              <FlatGarment />
              <figcaption className="grid min-w-0 flex-1 basis-52 gap-3 leading-relaxed">
                <span className="text-xs uppercase tracking-[0.2em] text-espresso-soft">Across the garment</span>
                <span>We lay each piece flat and measure straight across at the bust, waist and hip, then double it, so it compares with the tape around you.</span>
                <span className="text-sm text-espresso-soft">The same numbers are on every piece&apos;s page, under Size &amp; fit.</span>
              </figcaption>
            </figure>
          </div>
        </div>
      </section>
    </div>
  );
}
