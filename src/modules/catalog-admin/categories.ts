/**
 * The shop's categories, edited in the admin (app/admin/(panel)/categories).
 * A category's address (/shop/<slug>) is fixed when it is made, so links to it
 * never break; renaming changes only the name shown. Categories are hidden,
 * never deleted: pieces may still be filed under them.
 */
import { asc, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/create";
import { auditLogs, categories, productCategories, products } from "@/db/schema";
import { slugify } from "./fields";

export class CategoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CategoryError";
  }
}

export async function listAllCategories(db: Db) {
  const rows = await db
    .select({
      id: categories.id,
      name: categories.name,
      slug: categories.slug,
      isActive: categories.isActive,
      pieces: sql<number>`(select count(*) from ${productCategories} pc join ${products} p on p.id = pc.product_id
                           where pc.category_id = categories.id and p.status = 'active')::int`,
    })
    .from(categories)
    .orderBy(asc(categories.sortOrder), asc(categories.name));
  return rows.map((r) => ({ ...r, pieces: Number(r.pieces) }));
}

function cleanName(name: string) {
  const n = name.trim().replace(/\s+/g, " ");
  if (n.length < 2 || n.length > 60) throw new CategoryError("A name of 2 to 60 letters, like Knitwear.");
  return n;
}

const log = (db: Db, actorId: string, action: string, id: string, metadata: Record<string, unknown>) =>
  db.insert(auditLogs).values({ actorId, action, resourceType: "category", resourceId: id, metadata });

/** A new category, last in the order. */
export async function createCategory(db: Db, name: string, actorId: string) {
  const clean = cleanName(name);
  const slug = slugify(clean);
  if (!slug) throw new CategoryError("Use letters or numbers in the name.");
  const [clash] = await db.select({ id: categories.id }).from(categories).where(sql`lower(${categories.name}) = ${clean.toLowerCase()} or ${categories.slug} = ${slug}`);
  if (clash) throw new CategoryError("There is already a category with that name.");
  const [last] = await db.select({ n: sql<number>`coalesce(max(${categories.sortOrder}), 0)::int` }).from(categories);
  const [made] = await db.insert(categories).values({ name: clean, slug, sortOrder: Number(last?.n ?? 0) + 1 }).returning({ id: categories.id });
  await log(db, actorId, "category.created", made!.id, { name: clean, slug });
  return { id: made!.id, slug };
}

export async function renameCategory(db: Db, id: string, name: string, actorId: string) {
  const clean = cleanName(name);
  const [clash] = await db.select({ id: categories.id }).from(categories).where(sql`lower(${categories.name}) = ${clean.toLowerCase()} and ${categories.id} <> ${id}`);
  if (clash) throw new CategoryError("There is already a category with that name.");
  const [row] = await db.update(categories).set({ name: clean }).where(eq(categories.id, id)).returning({ id: categories.id });
  if (!row) throw new CategoryError("That category has gone.");
  await log(db, actorId, "category.renamed", id, { name: clean });
}

export async function setCategoryActive(db: Db, id: string, isActive: boolean, actorId: string) {
  const [row] = await db.update(categories).set({ isActive }).where(eq(categories.id, id)).returning({ name: categories.name });
  if (!row) throw new CategoryError("That category has gone.");
  await log(db, actorId, isActive ? "category.shown" : "category.hidden", id, { name: row.name });
}

/** Swaps a category with its neighbour above (-1) or below (+1). The order is renumbered 1, 2, 3… */
export async function moveCategory(db: Db, id: string, by: -1 | 1, actorId: string) {
  await db.transaction(async (tx) => {
    const rows = await tx.select({ id: categories.id }).from(categories).orderBy(asc(categories.sortOrder), asc(categories.name)).for("update");
    const at = rows.findIndex((r) => r.id === id);
    const to = at + by;
    if (at < 0 || to < 0 || to >= rows.length) return;
    [rows[at], rows[to]] = [rows[to]!, rows[at]!];
    for (const [i, r] of rows.entries()) await tx.update(categories).set({ sortOrder: i + 1 }).where(eq(categories.id, r.id));
    await tx.insert(auditLogs).values({ actorId, action: "category.moved", resourceType: "category", resourceId: id, metadata: { position: to + 1 } });
  });
}
