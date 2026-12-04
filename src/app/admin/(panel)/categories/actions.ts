"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { db } from "@/db/client";
import { requireAdmin } from "@/modules/auth/auth";
import { CATALOG_TAG } from "@/modules/catalog/queries";
import { CategoryError, createCategory, moveCategory, renameCategory, setCategoryActive } from "@/modules/catalog-admin/categories";

export type CategoryFormState = { error?: string; done?: string };

const uuid = z.uuid();

/** Every change shows in the shop: its menu, its pages and the piece editor's list. */
function changed() {
  updateTag(CATALOG_TAG);
  revalidatePath("/admin/categories");
}

async function attempt(work: () => Promise<unknown>, done: string): Promise<CategoryFormState> {
  try {
    await work();
  } catch (err) {
    if (err instanceof CategoryError) return { error: err.message };
    throw err;
  }
  changed();
  return { done };
}

export async function createCategoryAction(_prev: CategoryFormState, form: FormData): Promise<CategoryFormState> {
  const { user } = await requireAdmin();
  const name = String(form.get("name") ?? "");
  return attempt(() => createCategory(db, name, user.id), `${name.trim()} is added. Choose it on a piece to file the piece there.`);
}

export async function renameCategoryAction(_prev: CategoryFormState, form: FormData): Promise<CategoryFormState> {
  const { user } = await requireAdmin();
  const id = String(form.get("id") ?? "");
  if (!uuid.safeParse(id).success) return { error: "That category has gone." };
  return attempt(() => renameCategory(db, id, String(form.get("name") ?? ""), user.id), "Renamed.");
}

export async function setCategoryActiveAction(id: string, isActive: boolean) {
  const { user } = await requireAdmin();
  if (!uuid.safeParse(id).success) return;
  await setCategoryActive(db, id, isActive, user.id).catch((e) => {
    if (!(e instanceof CategoryError)) throw e;
  });
  changed();
}

export async function moveCategoryAction(id: string, by: -1 | 1) {
  const { user } = await requireAdmin();
  if (!uuid.safeParse(id).success || (by !== -1 && by !== 1)) return;
  await moveCategory(db, id, by, user.id);
  changed();
}
