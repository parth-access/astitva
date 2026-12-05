import type { MetadataRoute } from "next";
import { GUIDES } from "@/content/guides";
import { POLICY_PAGES } from "@/content/policies";
import { cloudinaryUrl } from "@/lib/cloudinary-url";
import { env } from "@/lib/env";
import { listCategories, listPieces } from "@/modules/catalog/queries";
import { getPolicyText } from "@/modules/content/queries";

/** Public pages only: the lookbook, the shop and its categories with pieces in them, every published piece, and the help and policy pages. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = env().APP_URL.replace(/\/$/, "");
  const [pieces, categories, policies] = await Promise.all([
    listPieces({ limit: 500 }),
    listCategories(),
    Promise.all(POLICY_PAGES.map((p) => getPolicyText(p.slug))),
  ]);
  return [
    { url: `${base}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/shop`, changeFrequency: "weekly", priority: 0.9 },
    ...categories.filter((c) => c.styles > 0).map((c) => ({ url: `${base}/shop/${c.slug}`, changeFrequency: "weekly" as const, priority: 0.85 })),
    ...pieces.map((p) => ({
      url: `${base}/pieces/${p.slug}`,
      lastModified: p.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.8,
      // The photo when there is one, otherwise the piece's share card.
      images: [p.imageUrl ? cloudinaryUrl(p.imageUrl, { width: 1600 }) : `${base}/pieces/${p.slug}/share.png`],
    })),
    { url: `${base}/guides`, changeFrequency: "monthly", priority: 0.6 },
    ...GUIDES.map((g) => ({ url: `${base}/guides/${g.slug}`, lastModified: g.published, changeFrequency: "monthly" as const, priority: 0.6 })),
    ...["about", "contact", "faq", "size-guide"].map((path) => ({ url: `${base}/${path}`, changeFrequency: "monthly" as const, priority: 0.4 })),
    // Draft policies are kept out of search until they're final.
    ...policies.filter((p) => p?.status === "final").map((p) => ({ url: `${base}/policies/${p!.slug}`, changeFrequency: "yearly" as const, priority: 0.2 })),
  ];
}
