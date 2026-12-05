import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db/client";
import {
  categories,
  productCategories,
  productImages,
  railPhotos,
  productVariants,
  products,
  storeSettings,
} from "@/db/schema";
import type { Measurements } from "@/db/schema";
import { whatsappNumber } from "@/lib/india";
import { compareSizes } from "@/lib/sizes";
import type { ProductSort } from "@/lib/shop-sort";
import type { RailPhoto } from "@/lib/rail";
import { ABOUT_DEFAULT } from "@/content/about";
import { pickRelated } from "./related";

/**
 * Storefront reads. Content is cached and tagged "catalog"; admin edits and
 * committed sales call updateTag("catalog") in server actions, or
 * revalidateTag("catalog", "max") elsewhere. Live stock for the buy button
 * is read separately (uncached) on the piece page.
 *
 * Internal fields (supplier, acquisition cost, internal ref) are never selected here.
 */

import { displayName, formatPieceNumber } from "@/lib/format";

export const CATALOG_TAG = "catalog";

export { PRODUCT_SORTS, type ProductSort } from "@/lib/shop-sort";

/** One colour of a style, as the storefront offers it. */
export type PieceColour = {
  /** Null for a style that has no colour choice. */
  name: string | null;
  hex: string | null;
  /** Units in stock across this colour's sizes. */
  available: number;
  imageUrl: string | null;
  imageAlt: string | null;
  /** The colour's next photo (often the back), shown when a shopper points at the card. */
  hoverUrl: string | null;
};

export type PieceCard = {
  id: string;
  slug: string;
  /** Plain description, e.g. "Taupe knit midi dress". */
  name: string;
  pieceNumber: number | null;
  pieceName: string | null;
  story: string | null;
  tone: string | null;
  priceMinor: number;
  compareAtMinor: number | null;
  imageUrl: string | null;
  imageAlt: string;
  categorySlug: string | null;
  onHand: number;
  variantCount: number;
  /** Colours that exist for this style (active variants only), in the order they were added. */
  colours: PieceColour[];
  /** Last edit, for the sitemap. */
  updatedAt: Date;
  /** When it first went on sale, for "Newest". */
  publishedAt: Date | null;
};

const minPrice = sql<number>`min(${productVariants.priceMinor})::bigint`;
/** The piece's first category (it picks the sketch drawn until there is a photograph). Outer table written out: see listCategories. */
const firstCategorySlug = sql<string | null>`(select c.slug from product_categories pc join categories c on c.id = pc.category_id where pc.product_id = products.id order by c.sort_order limit 1)`;

export async function listPieces(
  opts: { categorySlug?: string; sort?: ProductSort; featuredOnly?: boolean; limit?: number } = {},
) {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);

  const sort = opts.sort ?? "sequence";

  const categoryFilter = opts.categorySlug
    ? inArray(
        products.id,
        db
          .select({ id: productCategories.productId })
          .from(productCategories)
          .innerJoin(categories, eq(categories.id, productCategories.categoryId))
          .where(eq(categories.slug, opts.categorySlug)),
      )
    : undefined;

  const rows = await db
    .select({
      id: products.id,
      slug: products.slug,
      name: products.name,
      pieceNumber: products.pieceNumber,
      pieceName: products.pieceName,
      story: products.story,
      tone: products.tone,
      categorySlug: firstCategorySlug,
      priceMinor: minPrice,
      compareAtMinor: sql<number | null>`max(${productVariants.compareAtMinor})::bigint`,
      onHand: sql<number>`sum(${productVariants.onHand})::int`,
      variantCount: sql<number>`count(${productVariants.id})::int`,
      updatedAt: products.updatedAt,
      publishedAt: products.publishedAt,
    })
    .from(products)
    .innerJoin(productVariants, and(eq(productVariants.productId, products.id), eq(productVariants.isActive, true)))
    .where(
      and(
        eq(products.status, "active"),
        opts.featuredOnly ? eq(products.isFeatured, true) : undefined,
        categoryFilter,
      ),
    )
    .groupBy(products.id)
    .orderBy(
      sort === "price_asc"
        ? asc(minPrice)
        : sort === "price_desc"
          ? desc(minPrice)
          : sort === "newest"
            ? desc(products.publishedAt)
            : sql`${products.pieceNumber} asc nulls last`,
      asc(products.name),
    )
    .limit(opts.limit ?? 200);

  const ids = rows.map((r) => r.id);
  const [images, colours] = await Promise.all([firstImages(ids), coloursOf(ids)]);

  return rows.map(
    (r): PieceCard => ({
      ...r,
      pieceName: displayName(r.pieceName),
      priceMinor: Number(r.priceMinor),
      compareAtMinor: r.compareAtMinor === null ? null : Number(r.compareAtMinor),
      imageUrl: images.get(r.id)?.url ?? null,
      imageAlt: images.get(r.id)?.alt || r.name,
      onHand: Number(r.onHand),
      variantCount: Number(r.variantCount),
      colours: colours.get(r.id) ?? [],
    }),
  );
}

/**
 * The colours each style is offered in, with stock and the first photo of
 * each colour (a photo with no colour counts for every colour).
 */
async function coloursOf(productIds: string[]): Promise<Map<string, PieceColour[]>> {
  const out = new Map<string, PieceColour[]>();
  if (productIds.length === 0) return out;
  const [variants, images] = await Promise.all([
    db
      .select({
        productId: productVariants.productId,
        color: productVariants.color,
        hex: productVariants.colorHex,
        onHand: productVariants.onHand,
      })
      .from(productVariants)
      .where(and(inArray(productVariants.productId, productIds), eq(productVariants.isActive, true)))
      .orderBy(asc(productVariants.createdAt), asc(productVariants.id)),
    db
      .select({ productId: productImages.productId, color: productImages.color, url: productImages.url, alt: productImages.altText })
      .from(productImages)
      .where(inArray(productImages.productId, productIds))
      .orderBy(asc(productImages.sortOrder)),
  ]);
  for (const v of variants) {
    const list = out.get(v.productId) ?? [];
    let c = list.find((x) => x.name === v.color);
    if (!c) {
      // The colour's own photos first, then those that count for every colour.
      const own = images.filter((i) => i.productId === v.productId && i.color === v.color);
      const shared = images.filter((i) => i.productId === v.productId && !i.color);
      const [photo, next] = own.length ? [own[0], own[1] ?? shared[0]] : [shared[0], shared[1]];
      c = { name: v.color, hex: v.hex, available: 0, imageUrl: photo?.url ?? null, imageAlt: photo?.alt || null, hoverUrl: next?.url ?? null };
      list.push(c);
    }
    c.available += Math.max(0, v.onHand);
    c.hex ??= v.hex;
    out.set(v.productId, list);
  }
  for (const [productId, list] of out) {
    const rank = colourOrder(
      variants.filter((v) => v.productId === productId),
      images.filter((i) => i.productId === productId),
    );
    list.sort((a, b) => rank(a.name) - rank(b.name));
  }
  return out;
}

async function firstImages(productIds: string[]) {
  if (productIds.length === 0) return new Map<string, { url: string; alt: string }>();
  const rows = await db
    .selectDistinctOn([productImages.productId], {
      productId: productImages.productId,
      url: productImages.url,
      alt: productImages.altText,
    })
    .from(productImages)
    .where(inArray(productImages.productId, productIds))
    .orderBy(productImages.productId, asc(productImages.sortOrder));
  return new Map(rows.map((r) => [r.productId, { url: r.url, alt: r.alt }]));
}

export type FitPiece = {
  slug: string;
  /** "Nº 03 The Good Mood Club", or the plain name for an unnumbered style. */
  title: string;
  imageUrl: string | null;
  imageAlt: string;
  /** Each size on sale with its garment bust, waist and hip (cm), where measured. */
  sizes: { size: string | null; bust?: number; waist?: number; hip?: number }[];
};

/**
 * The size guide's pieces: every style on sale, its sizes in order and what
 * each size measures. Measurements belong to a size; every colour of it shares them.
 */
export async function listFitPieces(): Promise<FitPiece[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);

  const rows = await db
    .select({
      id: products.id,
      slug: products.slug,
      name: products.name,
      pieceNumber: products.pieceNumber,
      pieceName: products.pieceName,
      size: productVariants.size,
      measurements: productVariants.measurements,
    })
    .from(products)
    .innerJoin(productVariants, and(eq(productVariants.productId, products.id), eq(productVariants.isActive, true)))
    .where(eq(products.status, "active"))
    .orderBy(sql`${products.pieceNumber} asc nulls last`, asc(products.name));

  const images = await firstImages([...new Set(rows.map((r) => r.id))]);
  const pieces = new Map<string, FitPiece>();
  for (const r of rows) {
    let p = pieces.get(r.id);
    if (!p) {
      const name = displayName(r.pieceName);
      const title = r.pieceNumber && name ? `${formatPieceNumber(r.pieceNumber)} ${name}` : r.name;
      p = { slug: r.slug, title, imageUrl: images.get(r.id)?.url ?? null, imageAlt: images.get(r.id)?.alt || r.name, sizes: [] };
      pieces.set(r.id, p);
    }
    let s = p.sizes.find((x) => x.size === r.size);
    if (!s) p.sizes.push((s = { size: r.size }));
    const m = r.measurements;
    s.bust ??= m?.bustCm;
    s.waist ??= m?.waistCm;
    s.hip ??= m?.hipCm;
  }
  for (const p of pieces.values()) p.sizes.sort((a, b) => compareSizes(a.size, b.size));
  return [...pieces.values()];
}

/**
 * Every active category, with how many published styles are in it. Empty
 * ones stay in the shop's list, marked "soon", so the range reads as planned.
 */
export async function listCategories() {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);

  const rows = await db
    .select({
      id: categories.id,
      name: categories.name,
      slug: categories.slug,
      // The outer table is spelled out: in a one-table query Drizzle writes ${categories.id}
      // as a bare "id", which inside this subquery would mean p.id.
      styles: sql<number>`(select count(*) from ${productCategories} pc join ${products} p on p.id = pc.product_id
                           where pc.category_id = categories.id and p.status = 'active')::int`,
    })
    .from(categories)
    .where(eq(categories.isActive, true))
    .orderBy(asc(categories.sortOrder), asc(categories.name));
  return rows.map((r) => ({ ...r, styles: Number(r.styles) }));
}

/** "You might also like" for a piece: see ./related. Cached with the catalogue. */
export async function listRelatedPieces(productId: string, categorySlug: string | null): Promise<PieceCard[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);
  const [pieces, cats] = await Promise.all([listPieces({ limit: 500 }), listCategories()]);
  return pickRelated({ id: productId, categorySlug }, pieces, cats.map((c) => c.slug));
}

/* ------------------------------------------------------------------ */
/* Piece detail                                                        */
/* ------------------------------------------------------------------ */

export type ProductDetail = NonNullable<Awaited<ReturnType<typeof getProductBySlug>>>;

export async function getProductBySlug(slug: string) {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);

  const [product] = await db
    .select({
      id: products.id,
      slug: products.slug,
      name: products.name,
      description: products.description,
      material: products.material,
      fit: products.fit,
      careInstructions: products.careInstructions,
      countryOfOrigin: products.countryOfOrigin,
      sourceType: products.sourceType,
      pieceNumber: products.pieceNumber,
      pieceName: products.pieceName,
      story: products.story,
      stylingNote: products.stylingNote,
      tone: products.tone,
      spinVideoUrl: products.spinVideoUrl,
      categorySlug: firstCategorySlug,
      seoTitle: products.seoTitle,
      seoDescription: products.seoDescription,
    })
    .from(products)
    .where(and(eq(products.slug, slug), eq(products.status, "active")));
  if (!product) return null;

  const [variants, images, rail] = await Promise.all([
    db
      .select({
        id: productVariants.id,
        sku: productVariants.sku,
        size: productVariants.size,
        color: productVariants.color,
        colorHex: productVariants.colorHex,
        priceMinor: productVariants.priceMinor,
        compareAtMinor: productVariants.compareAtMinor,
        condition: productVariants.condition,
        onHand: productVariants.onHand,
        measurements: productVariants.measurements,
      })
      .from(productVariants)
      .where(and(eq(productVariants.productId, product.id), eq(productVariants.isActive, true)))
      .orderBy(asc(productVariants.createdAt), asc(productVariants.id)),
    db
      .select({
        url: productImages.url,
        alt: productImages.altText,
        color: productImages.color,
        angle: productImages.angle,
        width: productImages.width,
        height: productImages.height,
      })
      .from(productImages)
      .where(eq(productImages.productId, product.id))
      .orderBy(asc(productImages.sortOrder)),
    // Hanger shots whose background has been removed; one still being cut out isn't hung yet.
    db
      .select({ color: railPhotos.color, side: railPhotos.side, url: railPhotos.url, width: railPhotos.width, height: railPhotos.height })
      .from(railPhotos)
      .where(and(eq(railPhotos.productId, product.id), isNotNull(railPhotos.url))),
  ]);
  const rank = colourOrder(variants, images);

  return {
    ...product,
    pieceName: displayName(product.pieceName),
    // Colours in the one order every page uses (colourOrder); sizes within a colour run small to large.
    variants: variants
      .map((v, i) => ({ v, i }))
      .sort((a, b) => rank(a.v.color) - rank(b.v.color) || compareSizes(a.v.size, b.v.size) || a.i - b.i)
      .map(({ v }) => v)
      .map((v) => ({ ...v, measurements: (v.measurements ?? null) as Measurements | null })),
    images,
    rail: rail.map((r) => ({ ...r, url: r.url! })) satisfies RailPhoto[],
  };
}

/**
 * The order a piece's colours show in, the same on every page (the home page,
 * the shop, the piece page and its rail): the order of each colour's first
 * photo as Krishna arranged them, then colours without a photo in the order
 * they were added. `variants` come oldest first (ties broken by id), so the
 * order never shuffles between pages.
 */
function colourOrder(variants: { color: string | null }[], images: { color: string | null }[]) {
  const photo = (c: string | null) => images.findIndex((i) => i.color !== null && i.color === c);
  const added = (c: string | null) => variants.findIndex((v) => v.color === c);
  return (c: string | null) => {
    const p = photo(c);
    return p >= 0 ? p : images.length + added(c);
  };
}

/** Neighbouring pieces in the house sequence, for "previous / next piece". */
export async function getAdjacentPieces(pieceNumber: number) {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);

  const pick = { slug: products.slug, pieceNumber: products.pieceNumber, pieceName: products.pieceName, name: products.name };
  const live = and(eq(products.status, "active"), isNotNull(products.pieceNumber));
  const [prev, next] = await Promise.all([
    db
      .select(pick)
      .from(products)
      .where(and(live, sql`${products.pieceNumber} < ${pieceNumber}`))
      .orderBy(desc(products.pieceNumber))
      .limit(1),
    db
      .select(pick)
      .from(products)
      .where(and(live, sql`${products.pieceNumber} > ${pieceNumber}`))
      .orderBy(asc(products.pieceNumber))
      .limit(1),
  ]);
  const shown = (p: (typeof prev)[number] | undefined) => (p ? { ...p, pieceName: displayName(p.pieceName) } : null);
  return { prev: shown(prev[0]), next: shown(next[0]) };
}

/* ------------------------------------------------------------------ */
/* Store-facing settings                                               */
/* ------------------------------------------------------------------ */

export const SETTINGS_TAG = "settings";

/** The few settings the storefront shows. Never returns GSTIN-adjacent or internal fields beyond these. */
export async function getConcierge() {
  "use cache";
  cacheLife("hours");
  cacheTag(SETTINGS_TAG);

  const [row] = await db
    .select({ whatsapp: storeSettings.supportWhatsapp, name: storeSettings.conciergeName, email: storeSettings.supportEmail, profileLinks: storeSettings.profileLinks })
    .from(storeSettings)
    .where(eq(storeSettings.id, 1));
  // A number saved without its country code: "9812345678" → "919812345678".
  return row ? { ...row, whatsapp: whatsappNumber(row.whatsapp) } : { whatsapp: null, name: null, email: null, profileLinks: [] };
}

/** The About page's words; the default copy until Krishna saves her own. */
export async function getAbout() {
  "use cache";
  cacheLife("hours");
  cacheTag(SETTINGS_TAG);

  const [row] = await db.select({ intro: storeSettings.aboutIntro, body: storeSettings.aboutBody }).from(storeSettings).where(eq(storeSettings.id, 1));
  return row?.body.trim() ? { intro: row.intro, body: row.body } : ABOUT_DEFAULT;
}

/** The home page lookbook's words, and whether customers can order yet. */
export async function getStorefront() {
  "use cache";
  cacheLife("hours");
  cacheTag(SETTINGS_TAG);

  const [row] = await db
    .select({
      orderingOpen: storeSettings.orderingOpen,
      title: storeSettings.lookbookTitle,
      subtitle: storeSettings.lookbookSubtitle,
      note: storeSettings.note,
      noteSignature: storeSettings.noteSignature,
      contentsPicks: storeSettings.contentsPicks,
    })
    .from(storeSettings)
    .where(eq(storeSettings.id, 1));
  return row ?? { orderingOpen: false, title: null, subtitle: null, note: "", noteSignature: null, contentsPicks: [] };
}

export type Storefront = Awaited<ReturnType<typeof getStorefront>>;

/* Lookbook ------------------------------------------------------------ */

export type LookbookPiece = {
  id: string;
  slug: string;
  name: string;
  pieceNumber: number | null;
  pieceName: string | null;
  story: string | null;
  stylingNote: string | null;
  tone: string | null;
  categorySlug: string | null;
  priceMinor: number;
  compareAtMinor: number | null;
  onHand: number;
  variantCount: number;
  imageUrl: string | null;
  imageAlt: string;
  colours: PieceColour[];
};

/** Every published style, in house order, with what a lookbook page shows. */
export async function listLookbookPieces(): Promise<LookbookPiece[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATALOG_TAG);

  const rows = await db
    .select({
      id: products.id,
      slug: products.slug,
      name: products.name,
      pieceNumber: products.pieceNumber,
      pieceName: products.pieceName,
      story: products.story,
      stylingNote: products.stylingNote,
      tone: products.tone,
      categorySlug: firstCategorySlug,
      priceMinor: minPrice,
      compareAtMinor: sql<number | null>`max(${productVariants.compareAtMinor})::bigint`,
      onHand: sql<number>`sum(${productVariants.onHand})::int`,
      variantCount: sql<number>`count(${productVariants.id})::int`,
    })
    .from(products)
    .innerJoin(productVariants, and(eq(productVariants.productId, products.id), eq(productVariants.isActive, true)))
    .where(eq(products.status, "active"))
    .groupBy(products.id)
    .orderBy(sql`${products.pieceNumber} asc nulls last`, asc(products.name));

  const ids = rows.map((r) => r.id);
  const [images, colours] = await Promise.all([firstImages(ids), coloursOf(ids)]);
  return rows.map((r) => ({
    ...r,
    pieceName: displayName(r.pieceName),
    priceMinor: Number(r.priceMinor),
    compareAtMinor: r.compareAtMinor === null ? null : Number(r.compareAtMinor),
    imageUrl: images.get(r.id)?.url ?? null,
    imageAlt: images.get(r.id)?.alt || r.name,
    colours: colours.get(r.id) ?? [],
  }));
}
