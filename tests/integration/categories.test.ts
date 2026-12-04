import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { asc, eq } from "drizzle-orm";
import { auditLogs, categories, users } from "../../src/db/schema";
import { CategoryError, createCategory, listAllCategories, moveCategory, renameCategory, setCategoryActive } from "../../src/modules/catalog-admin/categories";
import { hasDb, makeDb, resetData } from "./helpers";

describe.skipIf(!hasDb)("categories edited in the admin", () => {
  const db = makeDb(4);
  let actorId: string;
  const names = async () => (await listAllCategories(db)).map((c) => c.name);

  beforeEach(async () => {
    await resetData(db);
    const [u] = await db.insert(users).values({ name: "Krishna", email: "k@example.com" }).returning();
    actorId = u!.id;
  });
  afterAll(async () => {
    await db.$client.end();
  });

  it("adds a category last, with an address made from its name", async () => {
    await createCategory(db, "Tops", actorId);
    const made = await createCategory(db, "  Knit   wear ", actorId);
    expect(made.slug).toBe("knit-wear");
    expect(await names()).toEqual(["Tops", "Knit wear"]);
    const log = await db.select().from(auditLogs).where(eq(auditLogs.resourceId, made.id));
    expect(log.map((l) => l.action)).toEqual(["category.created"]);
  });

  it("refuses a second category of the same name or address, and a blank name", async () => {
    await createCategory(db, "Knitwear", actorId);
    await expect(createCategory(db, "knitwear", actorId)).rejects.toBeInstanceOf(CategoryError);
    await expect(createCategory(db, "Knit-wear", actorId)).resolves.toBeTruthy(); // knit-wear is a different address
    await expect(createCategory(db, "KNIT WEAR", actorId)).rejects.toBeInstanceOf(CategoryError); // same address as Knit-wear
    await expect(createCategory(db, " ", actorId)).rejects.toBeInstanceOf(CategoryError);
  });

  it("renames without changing the address", async () => {
    const { id } = await createCategory(db, "Knits", actorId);
    await createCategory(db, "Tops", actorId);
    await renameCategory(db, id, "Knitwear", actorId);
    const [row] = await db.select().from(categories).where(eq(categories.id, id));
    expect(row).toMatchObject({ name: "Knitwear", slug: "knits" });
    await expect(renameCategory(db, id, "tops", actorId)).rejects.toBeInstanceOf(CategoryError);
  });

  it("moves a category up and down, and not past either end", async () => {
    const a = await createCategory(db, "Dresses", actorId);
    await createCategory(db, "Tops", actorId);
    const c = await createCategory(db, "Outerwear", actorId);
    await moveCategory(db, c.id, -1, actorId);
    expect(await names()).toEqual(["Dresses", "Outerwear", "Tops"]);
    await moveCategory(db, a.id, -1, actorId);
    await moveCategory(db, a.id, 1, actorId);
    expect(await names()).toEqual(["Outerwear", "Dresses", "Tops"]);
    const order = await db.select({ n: categories.sortOrder }).from(categories).orderBy(asc(categories.sortOrder));
    expect(order.map((o) => o.n)).toEqual([1, 2, 3]);
  });

  it("hides and shows a category, keeping it in the admin's list", async () => {
    const { id } = await createCategory(db, "Tops", actorId);
    await setCategoryActive(db, id, false, actorId);
    expect((await listAllCategories(db))[0]).toMatchObject({ name: "Tops", isActive: false });
    await setCategoryActive(db, id, true, actorId);
    expect((await listAllCategories(db))[0]!.isActive).toBe(true);
  });
});
