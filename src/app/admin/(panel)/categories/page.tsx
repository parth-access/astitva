import type { Metadata } from "next";
import { CategoryItem, NewCategoryForm } from "@/components/admin/category-list";
import { cardClass, EmptyState, PageHeader, Section } from "@/components/admin/ui";
import { db } from "@/db/client";
import { requireAdmin } from "@/modules/auth/auth";
import { listAllCategories } from "@/modules/catalog-admin/categories";

export const metadata: Metadata = { title: "Categories" };

export default async function CategoriesPage() {
  await requireAdmin();
  const rows = await listAllCategories(db);
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Categories"
        subtitle="How the shop is sorted: its menu, its pages and the choice on every piece. The order here is the order buyers see. A hidden category keeps its pieces; it just leaves the shop's menu."
      />

      {rows.length ? (
        <ul className={`${cardClass} divide-y divide-sand/70`}>
          {rows.map((r, i) => (
            <CategoryItem key={r.id} row={r} first={i === 0} last={i === rows.length - 1} />
          ))}
        </ul>
      ) : (
        <EmptyState title="No categories yet">Add the first below, like Knitwear.</EmptyState>
      )}

      <div className="mt-8">
        <Section title="New category">
          <NewCategoryForm />
        </Section>
      </div>
    </div>
  );
}
