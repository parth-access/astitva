"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db/client";
import { getPolicy } from "@/content/policies";
import { requireAdmin } from "@/modules/auth/auth";
import { CONTENT_TAG } from "@/modules/content/queries";
import { deleteFaq, moveFaq, parseFaqForm, parsePolicyForm, resetPolicy, saveFaq, savePolicy } from "@/modules/content/service";
import type { FieldErrors } from "@/modules/catalog-admin/input";

export type ContentFormState = { errors: FieldErrors; values?: Record<string, string>; done?: string };

const uuid = z.uuid();
const values = (form: FormData) => Object.fromEntries([...form].filter((e): e is [string, string] => typeof e[1] === "string"));

/** The FAQ and policy pages show the change at once. */
function changed() {
  updateTag(CONTENT_TAG);
  revalidatePath("/admin/content");
}

export async function saveFaqAction(_prev: ContentFormState, form: FormData): Promise<ContentFormState> {
  const { user } = await requireAdmin();
  const raw = String(form.get("id") ?? "");
  const id = raw && uuid.safeParse(raw).success ? raw : null;
  const parsed = parseFaqForm(form);
  if (!parsed.ok) return { errors: parsed.errors, values: values(form) };
  if (!(await saveFaq(db, id, parsed.data, user.id))) {
    changed();
    return { errors: { form: "That question has been removed meanwhile. Add it again below if you still want it." }, values: values(form) };
  }
  changed();
  return { errors: {}, done: id ? "Saved. The FAQ shows it now." : "Added. It's on the FAQ now." };
}

export async function deleteFaqAction(id: string) {
  const { user } = await requireAdmin();
  if (!uuid.safeParse(id).success) return;
  await deleteFaq(db, id, user.id);
  changed();
}

export async function moveFaqAction(id: string, direction: "up" | "down") {
  await requireAdmin();
  if (!uuid.safeParse(id).success) return;
  await moveFaq(db, id, direction);
  changed();
}

export async function savePolicyAction(_prev: ContentFormState, form: FormData): Promise<ContentFormState> {
  const { user } = await requireAdmin({ roles: ["owner"] });
  const slug = String(form.get("slug") ?? "");
  if (!getPolicy(slug)) return { errors: { form: "That policy isn't one of ours." } };
  const parsed = parsePolicyForm(form);
  if (!parsed.ok) return { errors: parsed.errors, values: values(form) };
  await savePolicy(db, slug, parsed.data, user.id);
  changed();
  revalidatePath(`/admin/content/policies/${slug}`);
  return { errors: {}, done: "Saved. The policy page shows it now." };
}

export async function resetPolicyAction(slug: string) {
  const { user } = await requireAdmin({ roles: ["owner"] });
  if (!getPolicy(slug)) return;
  await resetPolicy(db, slug, user.id);
  changed();
  redirect(`/admin/content/policies/${slug}?reset=1`);
}
