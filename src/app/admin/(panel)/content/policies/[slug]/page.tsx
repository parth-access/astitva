import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PolicyForm } from "@/components/admin/policy-form";
import { Notice, PageHeader } from "@/components/admin/ui";
import { requireAdmin } from "@/modules/auth/auth";
import { getPolicyText } from "@/modules/content/queries";

export const metadata: Metadata = { title: "Edit policy" };

export default async function EditPolicyPage({ params, searchParams }: PageProps<"/admin/content/policies/[slug]">) {
  await requireAdmin({ roles: ["owner"] });
  const [{ slug }, { reset }] = await Promise.all([params, searchParams]);
  const policy = await getPolicyText(slug);
  if (!policy) notFound();
  return (
    <div className="max-w-3xl">
      <PageHeader
        back={{ href: "/admin/content", label: "Questions & policies" }}
        kicker="Policy"
        title={policy.title}
        subtitle={
          <a href={`/policies/${slug}`} target="_blank" rel="noopener" className="link">
            See it on the site
          </a>
        }
      />
      {reset ? (
        <div className="-mt-4 mb-6">
          <Notice>Put back to the first wording.</Notice>
        </div>
      ) : null}
      <PolicyForm policy={policy} />
    </div>
  );
}
