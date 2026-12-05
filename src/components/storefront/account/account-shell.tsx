import Link from "next/link";
import type { ReactNode } from "react";
import { signOutAction } from "@/app/(store)/account/actions";
import { ACROSS } from "@/lib/transition-types";
import { SubmitButton } from "./pending";

const TABS = [
  { key: "overview", href: "/account", label: "Overview" },
  { key: "orders", href: "/account/orders", label: "Orders" },
  { key: "saved", href: "/account/saved", label: "Saved" },
  { key: "addresses", href: "/account/addresses", label: "Addresses" },
  { key: "details", href: "/account/details", label: "Settings" },
] as const;

export type AccountTab = (typeof TABS)[number]["key"];

/** The account's heading and tabs. The current tab is passed in (no usePathname, so pages stay streamable). */
export function AccountShell({ current, title, children }: { current: AccountTab; title?: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-28 pt-12 sm:px-8 md:pt-20">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="caption text-xl">Your account</p>
          <h1 className="mt-2 text-5xl italic md:text-6xl">{title ?? TABS.find((t) => t.key === current)!.label}</h1>
        </div>
        <form action={signOutAction}>
          <SubmitButton className="link text-sm text-espresso-soft" pending="Signing out…">
            Sign out
          </SubmitButton>
        </form>
      </div>
      {/* Phones: one scrolling row, so five tabs never wrap into two. */}
      <nav aria-label="Your account" className="-mx-4 mt-8 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.href}
            transitionTypes={ACROSS}
            aria-current={t.key === current ? "page" : undefined}
            className={`shrink-0 whitespace-nowrap rounded-full border px-4 py-1.5 text-sm transition-colors ${t.key === current ? "border-espresso bg-espresso text-ivory" : "border-taupe/50 hover:border-espresso"}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      <div className="mt-10">{children}</div>
    </div>
  );
}

export function AccountSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="skeleton h-24 w-full rounded-2xl" />
      ))}
    </div>
  );
}
