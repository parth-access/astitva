import { RichText } from "@/components/brand/rich-text";
import type { Metadata } from "next";
import { Reveal } from "@/components/brand/reveal";
import { PageTransition } from "@/components/brand/transitions";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AskAboutPiece } from "@/components/brand/concierge";
import { PieceCaption, pieceHref } from "@/components/brand/piece-caption";
import { Track } from "@/components/storefront/analytics";
import { LiveBuyPanel } from "@/components/storefront/live-buy-panel";
import { PieceGallery } from "@/components/storefront/piece-gallery";
import { PieceSelection } from "@/components/storefront/piece-selection";
import { HeartButton } from "@/components/storefront/saved/saved-context";
import { ShopCard } from "@/components/storefront/shop-card";
import { Price } from "@/components/storefront/price";
import { PACKED_BY_HAND, showPromise } from "@/content/brand";
import { POLICY_DAYS, POLICY_TERMS } from "@/content/policies";
import { getPolicyText } from "@/modules/content/queries";
import type { Measurements } from "@/db/schema";
import { formatPieceNumber } from "@/lib/format";
import { formatINR } from "@/lib/money";
import { gaItem, gaRupees } from "@/lib/analytics";
import { cloudinaryUrl } from "@/lib/cloudinary-url";
import { railGarments } from "@/lib/rail";
import { breadcrumbLd, pageMeta, productLd } from "@/lib/seo";
import { JsonLd } from "@/components/brand/json-ld";
import { OptionsSkeleton, PieceSkeleton } from "@/components/lookbook/skeletons";
import { getAdjacentPieces, getProductBySlug, getStorefront, listCategories, listPieces, listRelatedPieces, type ProductDetail } from "@/modules/catalog/queries";
import { deliveryLine, deliveryRatesLine } from "@/modules/checkout/pricing";
import { getCheckoutSettings } from "@/modules/checkout/queries";
import { atLeastOne } from "@/lib/static-params";

export async function generateStaticParams() {
  const pieces = await listPieces({ limit: 500 });
  return atLeastOne("slug", pieces.map((p) => p.slug));
}

/** "Sage, Ivory, Rust and Ink". */
function listWords(words: string[]) {
  return words.length <= 1 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** What a search result or a shared link says about a piece, from what the page shows. */
function describe(p: ProductDetail) {
  const colours = [...new Set(p.variants.map((v) => v.color).filter((c): c is string => Boolean(c)))];
  const sizes = [...new Set(p.variants.map((v) => v.size).filter((s): s is string => Boolean(s)))];
  const lowest = Math.min(...p.variants.map((v) => v.priceMinor));
  const facts = [
    colours.length ? `In ${listWords(colours)}.` : null,
    sizes.length ? `${sizes.length > 1 ? "Sizes" : "Size"} ${listWords(sizes)}.` : null,
    p.material ? `${p.material}.` : null,
    `${formatINR(lowest)}.`,
  ].filter(Boolean);
  const lead = p.seoDescription ?? p.story ?? p.description.split(/\n/)[0] ?? "";
  return { colours, text: `${lead ? `${lead.trim()} ` : ""}${facts.join(" ")}`.slice(0, 300) };
}

export async function generateMetadata({ params }: PageProps<"/pieces/[slug]">): Promise<Metadata> {
  const product = await getProductBySlug((await params).slug);
  if (!product || product.variants.length === 0) return { title: "Not found", robots: { index: false } };
  const { colours, text } = describe(product);
  // e.g. "Neem linen wrap dress in Sage, Ivory, Rust and Ink"; the brand is added by the template.
  const named = product.pieceName ? `${product.pieceName} ${product.name.toLowerCase()}` : product.name;
  const title = product.seoTitle ?? (colours.length > 1 && named.length < 40 ? `${named} in ${listWords(colours)}` : named);
  const photo = product.images[0];
  return pageMeta({
    title,
    description: text,
    path: pieceHref(product.slug),
    // The share card first (what WhatsApp and Instagram show), then the photo itself for search.
    images: [
      { url: `${pieceHref(product.slug)}/share.png`, width: 1200, height: 630, alt: `${title}, by Astitva` },
      ...(photo ? [{ url: cloudinaryUrl(photo.url, { width: 1200 }), alt: photo.alt || `${title}, by Astitva` }] : []),
    ],
  });
}

const CONDITION_LABEL: Record<string, string> = {
  new_with_tags: "New, with tags",
  new: "New",
  like_new: "Like new",
  gently_used: "Gently used",
};

const MEASUREMENT_LABEL: [keyof Measurements, string][] = [
  ["bustCm", "Bust"],
  ["waistCm", "Waist"],
  ["hipCm", "Hip"],
  ["shoulderCm", "Shoulder"],
  ["sleeveCm", "Sleeve"],
  ["lengthCm", "Length"],
];

function MeasurementsTable({ variants, heading = true }: { variants: ProductDetail["variants"]; heading?: boolean }) {
  // Measurements belong to a size; every colour of that size shares them.
  const bySize = new Map<string, ProductDetail["variants"][number]>();
  for (const v of variants) if (v.measurements && Object.keys(v.measurements).length > 0 && !bySize.has(v.size ?? "")) bySize.set(v.size ?? "", v);
  const withMeasurements = [...bySize.values()];
  if (withMeasurements.length === 0) return null;
  const columns = MEASUREMENT_LABEL.filter(([key]) => withMeasurements.some((v) => v.measurements?.[key] != null));
  return (
    <div>
      {heading ? <h2 className="text-3xl">Measurements</h2> : null}
      <p className={`caption ${heading ? "mt-2" : ""}`}>Taken from the garment itself, in centimetres.</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm tabular-nums">
          <thead className="text-espresso-soft">
            <tr className="border-b border-taupe/50">
              {withMeasurements.length > 1 && <th scope="col" className="py-2.5 pr-4 font-normal">Size</th>}
              {columns.map(([, label]) => (
                <th key={label} scope="col" className="py-2.5 pr-4 font-normal">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {withMeasurements.map((v) => (
              <tr key={v.id} className="border-b border-taupe/30">
                {withMeasurements.length > 1 && <th scope="row" className="py-2.5 pr-4 font-medium">{v.size ?? "One size"}</th>}
                {columns.map(([key]) => (
                  <td key={key} className="py-2.5 pr-4">{v.measurements?.[key] ?? ""}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-espresso-soft">
        Measured flat and doubled where relevant. <Link href="/size-guide" className="link">How to measure yourself</Link>
      </p>
    </div>
  );
}

/** Whether any size has measurements to show. */
function hasMeasurements(variants: ProductDetail["variants"]) {
  return variants.some((v) => v.measurements && Object.values(v.measurements).some((n) => n != null));
}

/**
 * What a buyer wants to know before choosing a size: when it leaves, what
 * delivery costs and how they can pay. From the store settings, so it never
 * promises what checkout won't do.
 */
async function DeliveryFacts({ countryOfOrigin }: { countryOfOrigin: string }) {
  const s = await getCheckoutSettings();
  const facts = [
    `Leaves us within ${POLICY_TERMS.dispatch}`,
    deliveryLine(s),
    ...(deliveryRatesLine(s) ? [deliveryRatesLine(s)!] : []),
    "Pay online: UPI, cards or net banking",
    `Return or exchange within ${POLICY_TERMS.returnWindow}`,
    `Made in ${countryOfOrigin}`,
  ];
  return (
    <ul className="mt-8 grid gap-2.5 border-y border-taupe/40 py-5 text-sm sm:grid-cols-2 sm:gap-x-6 md:grid-cols-1 lg:grid-cols-2">
      {facts.map((f) => (
        <li key={f} className="flex items-start gap-2.5">
          <span aria-hidden="true" className="mt-[0.45rem] size-1.5 shrink-0 rounded-full bg-olive" />
          {f}
        </li>
      ))}
    </ul>
  );
}

/** Other pieces from its category, topped up from the next ones (see modules/catalog/related). */
async function YouMightAlsoLike({ productId, categorySlug }: { productId: string; categorySlug: string | null }) {
  const pieces = await listRelatedPieces(productId, categorySlug);
  if (pieces.length === 0) return null;
  return (
    <section aria-labelledby="also-like" className="mx-auto mt-28 max-w-6xl px-4 sm:px-8 md:mt-40">
      <p className="caption text-xl">From the collection</p>
      <h2 id="also-like" className="mt-1 text-4xl italic md:text-5xl">
        You might also like
      </h2>
      <ul className="mt-10 grid grid-cols-2 gap-x-4 gap-y-12 sm:gap-x-8 lg:grid-cols-4">
        {pieces.map((p) => (
          <li key={p.id} className="rise">
            <ShopCard piece={p} caption={<PieceCaption piece={p} size="grid" showStory={false} />} />
          </li>
        ))}
      </ul>
    </section>
  );
}

async function Neighbours({ pieceNumber }: { pieceNumber: number }) {
  const { prev, next } = await getAdjacentPieces(pieceNumber);
  if (!prev && !next) return null;
  return (
    <nav aria-label="Other pieces" className="mx-auto mt-28 grid max-w-6xl grid-cols-2 gap-6 border-t border-taupe/30 px-4 pt-8 sm:px-8">
      <div>
        {prev ? (
          <Link href={pieceHref(prev.slug)} transitionTypes={["nav-back"]} className="group block">
            <span className="text-xs text-espresso-soft">Previous piece</span>
            <span className="mt-1 block font-display text-2xl italic group-hover:text-burgundy">
              {prev.pieceNumber ? `${formatPieceNumber(prev.pieceNumber)} ` : ""}
              {prev.pieceName ?? prev.name}
            </span>
          </Link>
        ) : null}
      </div>
      <div className="text-right">
        {next ? (
          <Link href={pieceHref(next.slug)} transitionTypes={["nav-forward"]} className="group block">
            <span className="text-xs text-espresso-soft">Next piece</span>
            <span className="mt-1 block font-display text-2xl italic group-hover:text-burgundy">
              {next.pieceNumber ? `${formatPieceNumber(next.pieceNumber)} ` : ""}
              {next.pieceName ?? next.name}
            </span>
          </Link>
        ) : null}
      </div>
    </nav>
  );
}

async function PieceView({ params }: Pick<PageProps<"/pieces/[slug]">, "params">) {
  const { slug } = await params;
  const [product, store, categories, checkout, returns] = await Promise.all([
    getProductBySlug(slug),
    getStorefront(),
    listCategories(),
    getCheckoutSettings(),
    getPolicyText("returns"),
  ]);
  if (!product || product.variants.length === 0) notFound();
  const category = categories.find((c) => c.slug === product.categorySlug) ?? null;

  const prices = product.variants.map((v) => v.priceMinor);
  const lowest = product.variants.find((v) => v.priceMinor === Math.min(...prices))!;
  const condition = product.variants[0]!.condition;
  const title = product.pieceName ?? product.name;
  // The colours this piece comes in, in the order they were added, with their swatches.
  const colours: { name: string | null; hex: string | null }[] = [];
  for (const v of product.variants) if (!colours.some((c) => c.name === v.color)) colours.push({ name: v.color, hex: v.colorHex });
  const firstInStock = product.variants.find((v) => v.onHand > 0)?.color ?? colours[0]?.name ?? null;
  const ld = [
    breadcrumbLd([
      { name: "Astitva", path: "/" },
      { name: "Shop", path: "/shop" },
      ...(category ? [{ name: category.name, path: `/shop/${category.slug}` }] : []),
      { name: title, path: pieceHref(product.slug) },
    ]),
    // Offers only once ordering is open: before that nothing can be bought.
    ...(store.orderingOpen
      ? [
          productLd({
            slug: product.slug,
            name: product.name,
            pieceName: product.pieceName,
            pieceNumber: product.pieceNumber,
            description: describe(product).text,
            material: product.material,
            countryOfOrigin: product.countryOfOrigin,
            category: category?.name ?? null,
            images: product.images.map((i) => ({ url: i.url, color: i.color })),
            variants: product.variants.map((v) => ({ sku: v.sku, size: v.size, color: v.color, priceMinor: v.priceMinor, condition: v.condition, available: v.onHand })),
            // The same terms the page states under the price and in "Delivery & returns".
            terms: {
              shippingFlatMinor: checkout.shippingFlatMinor,
              freeShippingFromMinor: checkout.freeShippingThresholdMinor,
              packagingMinor: checkout.packagingMinor,
              handlingDays: POLICY_DAYS.dispatch,
              transitDays: POLICY_DAYS.delivery,
              returnDays: POLICY_DAYS.returnWindow,
              freeReturns: returns?.status === "final" ? true : null,
            },
          }),
        ]
      : []),
  ];

  return (
    // Its own transition too: going from one piece to the next stays inside this route's template.
    <PageTransition>
      <PieceSelection colours={colours} initialColour={firstInStock}>
        <JsonLd data={ld} />
        <Track
          event="view_item"
          params={{
            currency: "INR",
            value: gaRupees(lowest.priceMinor),
            items: [gaItem({ slug: product.slug, name: title, category: product.categorySlug, priceMinor: lowest.priceMinor })],
          }}
        />
        <article className="mx-auto grid max-w-6xl gap-8 px-4 pb-28 pt-6 sm:px-8 md:grid-cols-12 md:gap-8 md:pb-0 md:pt-10">
          {/* Both columns stick: whichever is shorter (usually the photos) stays in view while the other scrolls past it. */}
          <div className="-mx-4 sm:-mx-8 md:sticky md:top-8 md:col-span-7 md:mx-0 md:self-start">
            <PieceGallery
              slug={product.slug}
              title={title}
              name={product.name}
              tone={product.tone}
              pieceNumber={product.pieceNumber}
              pieceName={product.pieceName}
              category={product.categorySlug}
              images={product.images.map((i) => ({ url: i.url, alt: i.alt, color: i.color, angle: i.angle }))}
              spinVideo={product.spinVideoUrl}
              rail={railGarments(colours, product.rail)}
            />
          </div>

          <div className="md:sticky md:top-8 md:col-span-5 md:col-start-8 md:self-start lg:col-span-4 lg:col-start-9">
            <nav aria-label="Where you are" className="text-xs text-espresso-soft">
              <ol className="flex flex-wrap items-center gap-x-2">
                <li>
                  <Link href="/shop" transitionTypes={["nav-back"]} className="link-draw">Shop</Link>
                </li>
                {category ? (
                  <li className="flex items-center gap-x-2">
                    <span aria-hidden="true">/</span>
                    <Link href={`/shop/${category.slug}`} transitionTypes={["nav-back"]} className="link-draw">{category.name}</Link>
                  </li>
                ) : null}
                <li className="flex items-center gap-x-2">
                  <span aria-hidden="true">/</span>
                  <span aria-current="page">{title}</span>
                </li>
              </ol>
            </nav>

            {product.pieceNumber ? <p className="mt-5 font-display text-2xl tabular-nums text-espresso-soft md:mt-8">{formatPieceNumber(product.pieceNumber)}</p> : null}
            {/* The garment is part of the heading ("Neem, linen wrap dress"): it's what people search for. */}
            <h1 className="mt-1">
              <span className="block text-6xl italic leading-none md:text-7xl">{title}</span>
              {product.pieceName ? (
                <span className="mt-3 block font-sans text-sm font-normal not-italic leading-normal tracking-normal text-espresso-soft">
                  <span className="sr-only">, </span>
                  {product.name}
                </span>
              ) : null}
            </h1>

            <div className="mt-5 flex flex-wrap items-baseline gap-x-3">
              <Price className="text-xl" priceMinor={lowest.priceMinor} compareAtMinor={lowest.compareAtMinor} from={new Set(prices).size > 1} />
              <span className="text-xs text-espresso-soft">Inclusive of all taxes</span>
            </div>

            {product.story ? (
              // A line or two reads as a caption at this size; a longer story steps down so it stays one.
              <p className={`caption mt-6 ${product.story.length > 180 ? "text-lg leading-relaxed" : "text-xl leading-snug"}`}>{product.story}</p>
            ) : null}

            {/* Live stock: never cached, read by the browser after the page has loaded. */}
            <LiveBuyPanel
              productId={product.id}
              orderingOpen={store.orderingOpen}
              fallback={<OptionsSkeleton />}
              sizeGuide={<MeasurementsTable variants={product.variants} />}
              variants={product.variants.map((v) => ({
                id: v.id,
                size: v.size,
                color: v.color,
                priceMinor: v.priceMinor,
                compareAtMinor: v.compareAtMinor,
              }))}
            />

            <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
              <AskAboutPiece piece={product} withSelection className="inline-block text-sm" />
              <HeartButton productId={product.id} name={title} variant="inline" />
            </div>

            <DeliveryFacts countryOfOrigin={product.countryOfOrigin} />

            <div className="mt-10">
              <details className="fold" open>
                <summary>About this piece</summary>
                <div className="fold-body">
                  {product.description ? <RichText text={product.description} className="text-sm leading-relaxed" /> : null}
                  <dl className={`grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 text-sm ${product.description ? "mt-5" : ""}`}>
                    {product.pieceNumber ? (
                      <>
                        <dt className="text-espresso-soft">Number</dt>
                        <dd className="tabular-nums">{formatPieceNumber(product.pieceNumber)}</dd>
                      </>
                    ) : null}
                    {category && (
                      <>
                        <dt className="text-espresso-soft">In</dt>
                        <dd>
                          <Link href={`/shop/${category.slug}`} className="link">
                            {category.name}
                          </Link>
                        </dd>
                      </>
                    )}
                    {condition && (
                      <>
                        <dt className="text-espresso-soft">Condition</dt>
                        <dd>{CONDITION_LABEL[condition]}</dd>
                      </>
                    )}
                    {colours.filter((c) => c.name).length > 1 ? (
                      <>
                        <dt className="text-espresso-soft">Colours</dt>
                        <dd>{listWords(colours.flatMap((c) => (c.name ? [c.name] : [])))}</dd>
                      </>
                    ) : null}
                  </dl>
                </div>
              </details>

              {product.fit || hasMeasurements(product.variants) ? (
                <details className="fold">
                  <summary>Size &amp; fit</summary>
                  <div className="fold-body space-y-4 text-sm">
                    {product.fit ? <p>{product.fit}</p> : null}
                    <MeasurementsTable variants={product.variants} heading={false} />
                  </div>
                </details>
              ) : null}

              {product.material || product.careInstructions ? (
                <details className="fold">
                  <summary>Fabric &amp; care</summary>
                  <dl className="fold-body grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 text-sm">
                    {product.material ? (
                      <>
                        <dt className="text-espresso-soft">Fabric</dt>
                        <dd>{product.material}</dd>
                      </>
                    ) : null}
                    {product.careInstructions ? (
                      <>
                        <dt className="text-espresso-soft">Care</dt>
                        <dd>{product.careInstructions}</dd>
                      </>
                    ) : null}
                  </dl>
                </details>
              ) : null}

              <details className="fold">
                <summary>Delivery &amp; returns</summary>
                <div className="fold-body space-y-3 text-sm leading-relaxed">
                  <p>
                    We pack and hand it to the courier within {POLICY_TERMS.dispatch}; most orders then arrive in {POLICY_TERMS.delivery}, anywhere in India.
                  </p>
                  {showPromise(PACKED_BY_HAND) ? (
                    <p>
                      {PACKED_BY_HAND.body}
                      {product.pieceNumber ? ` Its card will read ${formatPieceNumber(product.pieceNumber)}, ${title}.` : ""}
                    </p>
                  ) : null}
                  <p>You can ask to return or exchange it within {POLICY_TERMS.returnWindow} of delivery.</p>
                  <p className="text-espresso-soft">
                    The details are on our <Link href="/policies/shipping" className="link">shipping</Link> and{" "}
                    <Link href="/policies/returns" className="link">returns</Link> pages.
                  </p>
                </div>
              </details>
            </div>
          </div>
        </article>

        {product.stylingNote ? (
          <section aria-label="How to wear it" className="rise mx-auto mt-28 max-w-3xl px-4 text-center sm:px-8 md:mt-40">
            <p className="caption text-xl">How we&apos;d wear it</p>
            <blockquote className="mt-4 font-display text-3xl italic leading-snug md:text-4xl">{product.stylingNote}</blockquote>
            <p className="mt-6 font-accent text-2xl italic">Team Astitva</p>
          </section>
        ) : null}

        <YouMightAlsoLike productId={product.id} categorySlug={product.categorySlug} />

        {product.pieceNumber ? <Neighbours pieceNumber={product.pieceNumber} /> : null}
      </PieceSelection>
    </PageTransition>
  );
}

export default function PiecePage(props: PageProps<"/pieces/[slug]">) {
  return (
    <Reveal fallback={<PieceSkeleton />}>
      <PieceView params={props.params} />
    </Reveal>
  );
}
