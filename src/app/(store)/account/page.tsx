import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Plate } from "@/components/brand/plate";
import { Reveal } from "@/components/brand/reveal";
import { AccountShell, AccountSkeleton } from "@/components/storefront/account/account-shell";
import { STATUS } from "@/components/storefront/account/order-status";
import { VerifyNotice } from "@/components/storefront/account/verify-email";
import { OrderSteps } from "@/components/storefront/order-steps";
import { db } from "@/db/client";
import { env } from "@/lib/env";
import { formatINR } from "@/lib/money";
import { ACROSS, FORWARD } from "@/lib/transition-types";
import { listSavedIds } from "@/modules/account/saved";
import { getNewsOptIn, listAccountOrders, listAddresses, listWaitingAlerts } from "@/modules/account/service";
import { requireCustomer } from "@/modules/auth/customer";
import { listPieces } from "@/modules/catalog/queries";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };

const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/** One of the overview's cards: a heading that links to its page, and what's there now. */
function Panel({ title, href, more, className = "", children }: { title: string; href: string; more: string; className?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={`flex flex-col rounded-3xl border border-taupe/40 bg-[rgb(255_252_245/0.7)] p-5 sm:p-6 ${className}`}>
      <h2 className="caption text-xl">{title}</h2>
      <div className="mt-3 flex-1">{children}</div>
      <Link href={href} transitionTypes={ACROSS} className="group mt-5 inline-flex items-center gap-1.5 self-start text-sm text-espresso-soft hover:text-burgundy">
        {more}
        <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">
          →
        </span>
      </Link>
    </section>
  );
}

async function Overview() {
  const customer = await requireCustomer("/account");
  const owner = { userId: customer.id, email: customer.emailVerified ? customer.email : null };
  const [orders, savedIds, pieces, addresses, news, alerts] = await Promise.all([
    listAccountOrders(db, owner, env().BETTER_AUTH_SECRET),
    listSavedIds(db, customer.id),
    listPieces({ limit: 500 }),
    listAddresses(db, customer.id),
    getNewsOptIn(db, customer.id),
    customer.emailVerified && customer.email ? listWaitingAlerts(db, customer.email) : Promise.resolve([]),
  ]);
  const byId = new Map(pieces.map((p) => [p.id, p]));
  const saved = savedIds.map((i) => byId.get(i)).filter((p) => p !== undefined);
  const latest = orders[0] ?? null;
  const open = orders.filter((o) => ["confirmed", "packed", "shipped"].includes(o.status)).length;
  const home = addresses.find((a) => a.isDefault) ?? addresses[0] ?? null;

  const first = customer.name.trim().split(/\s+/)[0];
  return (
    <div className="space-y-6">
      {customer.emailVerified ? null : <VerifyNotice />}
      <p className="text-lg leading-relaxed text-espresso-soft">
        {first ? `Hello, ${first}. ` : "Hello. "}Your orders, the pieces you&apos;ve saved and how we reach you, in one place.
      </p>

      <div className="grid gap-4 md:grid-cols-2">
        <Panel title={open > 1 ? `${open} orders on their way to you` : "Your latest order"} href="/account/orders" more={orders.length > 1 ? `All ${orders.length} orders` : "Your orders"} className="md:col-span-2">
          {latest ? (
            <Link href={latest.href} transitionTypes={FORWARD} className="group block">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <span className="min-w-0">
                  <span className="block text-xs tracking-[0.18em] text-espresso-soft tabular-nums">{latest.number}</span>
                  <span className="mt-0.5 block truncate font-display text-2xl italic group-hover:text-burgundy">{latest.summary}</span>
                </span>
                <span className="rounded-full bg-champagne px-3 py-1 text-xs">{STATUS[latest.status]}</span>
              </div>
              <p className="mt-1 text-sm text-espresso-soft">
                {day.format(latest.placedAt)} · <span className="tabular-nums">{formatINR(latest.totalMinor)}</span>
              </p>
              <div className="mt-5">
                <OrderSteps status={latest.status} compact />
              </div>
            </Link>
          ) : (
            <p className="text-espresso-soft">
              No orders yet. When you order, you&apos;ll follow it here from packing to your door.{" "}
              <Link href="/shop" transitionTypes={ACROSS} className="link text-espresso">
                Browse the pieces
              </Link>
              .
            </p>
          )}
        </Panel>

        <Panel title="Saved" href="/account/saved" more={saved.length ? `See all ${saved.length}` : "Saved pieces"}>
          {saved.length ? (
            <ul className="grid grid-cols-3 gap-3">
              {saved.slice(0, 3).map((p) => (
                <li key={p.id}>
                  <Link href={`/pieces/${p.slug}`} transitionTypes={FORWARD} className="block" title={p.pieceName ?? p.name}>
                    <Plate src={p.imageUrl} alt={p.imageAlt} tone={p.tone} pieceNumber={p.pieceNumber} category={p.categorySlug} sizes="120px" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-espresso-soft">Tap the heart on any piece to keep it here, on every device you sign in on.</p>
          )}
        </Panel>

        <Panel title="Delivery address" href="/account/addresses" more={home ? "Your addresses" : "Add one"}>
          {home ? (
            <address className="not-italic leading-relaxed">
              <span className="font-medium">{home.recipientName}</span>
              <br />
              {home.line1}
              <br />
              {home.city}, {home.state} {home.pincode}
              {addresses.length > 1 ? <span className="mt-2 block text-sm text-espresso-soft">and {addresses.length - 1} more saved</span> : null}
            </address>
          ) : (
            <p className="text-sm text-espresso-soft">None saved yet. Save one at checkout or here, and checkout fills it in for you.</p>
          )}
        </Panel>

        <Panel title="Settings" href="/account/details" more="Change settings" className="md:col-span-2">
          <dl className="grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-espresso-soft">Signed in as</dt>
              <dd className="mt-0.5 break-all">{customer.email}</dd>
            </div>
            <div>
              <dt className="text-espresso-soft">New pieces by email</dt>
              <dd className="mt-0.5">{news ? "Yes, please" : "Off"}</dd>
            </div>
            <div>
              <dt className="text-espresso-soft">Back-in-stock alerts</dt>
              <dd className="mt-0.5">{alerts.length ? `${alerts.length} waiting` : "None waiting"}</dd>
            </div>
          </dl>
        </Panel>
      </div>
    </div>
  );
}

export default function AccountPage() {
  return (
    <AccountShell current="overview">
      <Reveal fallback={<AccountSkeleton />}>
        <Overview />
      </Reveal>
    </AccountShell>
  );
}
