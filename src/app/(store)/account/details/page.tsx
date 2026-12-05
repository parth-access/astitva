import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Reveal } from "@/components/brand/reveal";
import { AccountShell, AccountSkeleton } from "@/components/storefront/account/account-shell";
import Link from "next/link";
import { DeleteAccount, DetailsForm } from "@/components/storefront/account/details-forms";
import { SubmitButton } from "@/components/storefront/account/pending";
import { VerifyEmailCard } from "@/components/storefront/account/verify-email";
import { ACROSS } from "@/lib/transition-types";
import { db } from "@/db/client";
import { formatMobile } from "@/lib/india";
import { getDetails, getNewsOptIn, listAddresses, listWaitingAlerts } from "@/modules/account/service";
import { NewsToggle } from "@/components/storefront/account/news-toggle";
import { requireCustomer } from "@/modules/auth/customer";
import { cancelAlertAction, signOutEverywhereAction } from "../actions";

export const metadata: Metadata = { title: "Settings", robots: { index: false } };

const SECTIONS = [
  { id: "you-h", label: "You" },
  { id: "emails-h", label: "Emails" },
  { id: "delivery-h", label: "Delivery" },
  { id: "password-h", label: "Password" },
  { id: "devices-h", label: "Devices" },
  { id: "delete-h", label: "Delete" },
];
const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

async function Details({ searchParams }: { searchParams: PageProps<"/account/details">["searchParams"] }) {
  const [{ id, emailVerified }, params] = await Promise.all([requireCustomer("/account/details"), searchParams]);
  const [details, news, addresses] = await Promise.all([getDetails(db, id), getNewsOptIn(db, id), listAddresses(db, id)]);
  if (!details) notFound();
  // Alerts are by email: only shown for a verified one, so nobody manages another's.
  const alerts = emailVerified ? await listWaitingAlerts(db, details.email) : [];
  const home = addresses.find((a) => a.isDefault) ?? addresses[0] ?? null;

  return (
    <div className="space-y-12">
      {params.welcome && !emailVerified ? (
        <p role="status" className="text-lg leading-relaxed">
          Welcome to Astitva{details.name ? `, ${details.name.split(/\s+/)[0]}` : ""}. One last thing:
        </p>
      ) : null}
      {emailVerified ? null : <VerifyEmailCard email={details.email} />}

      <nav aria-label="Settings" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {SECTIONS.map((s) => (
          <a key={s.id} href={`#${s.id}`} className="link text-espresso-soft">
            {s.label}
          </a>
        ))}
      </nav>

      <section aria-labelledby="you-h" className="space-y-5">
        <h2 id="you-h" className="caption scroll-mt-8 text-2xl">
          You
        </h2>
        <div>
          <p className="text-sm">Email</p>
          <p className="mt-1.5 break-all text-lg">{details.email}</p>
          <p className="mt-1 text-xs text-espresso-soft">
            {emailVerified ? "Verified. " : "Not verified yet. "}You sign in with this. To change it, message us.
          </p>
        </div>
        <DetailsForm name={details.name} phone={details.phone ? formatMobile(details.phone) : ""} />
      </section>

      <section aria-labelledby="emails-h" className="space-y-6 border-t border-taupe/40 pt-10">
        <h2 id="emails-h" className="caption scroll-mt-8 text-2xl">
          Emails from us
        </h2>
        <p className="text-sm leading-relaxed text-espresso-soft">
          Your receipt and every step of an order (packed, sent, delivered) always come to {details.email}: those you can&apos;t turn off.
        </p>
        <NewsToggle on={news} />
        <div className="space-y-3">
          <p className="font-medium">Back-in-stock alerts</p>
          {!emailVerified ? (
            <p className="text-sm text-espresso-soft">Verify your email to see the alerts you&apos;ve asked for.</p>
          ) : alerts.length === 0 ? (
            <p className="text-sm text-espresso-soft">
              None waiting. On a piece&apos;s page, choose a sold-out colour or size and tap &ldquo;Tell me when it&apos;s back&rdquo;.
            </p>
          ) : (
            <ul className="divide-y divide-taupe/40 border-y border-taupe/40">
              {alerts.map((a) => (
                <li key={a.id} className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-sm">
                  <span className="min-w-0">
                    <Link href={`/pieces/${a.slug}`} transitionTypes={ACROSS} className="link font-display text-lg italic">
                      {a.piece}
                    </Link>
                    <span className="ml-2 text-espresso-soft">
                      {[a.colour, a.size].filter(Boolean).join(" · ")} · asked {day.format(a.askedAt)}
                    </span>
                  </span>
                  <form action={cancelAlertAction}>
                    <input type="hidden" name="id" value={a.id} />
                    <SubmitButton className="link text-espresso-soft" pending="Stopping…">
                      Stop
                    </SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section aria-labelledby="delivery-h" className="space-y-3 border-t border-taupe/40 pt-10">
        <h2 id="delivery-h" className="caption scroll-mt-8 text-2xl">
          Delivery
        </h2>
        {home ? (
          <p className="text-sm leading-relaxed">
            Checkout starts with <span className="font-medium">{home.recipientName}</span>, {home.line1}, {home.city}, {home.state} {home.pincode}.
          </p>
        ) : (
          <p className="text-sm text-espresso-soft">No saved address yet: the first one you save at checkout becomes the one it starts with.</p>
        )}
        <Link href="/account/addresses" transitionTypes={ACROSS} className="btn-outline">
          {home ? "Change or add addresses" : "Add an address"}
        </Link>
      </section>

      <section aria-labelledby="password-h" className="space-y-3 border-t border-taupe/40 pt-10">
        <h2 id="password-h" className="caption scroll-mt-8 text-2xl">
          Password
        </h2>
        <p className="text-sm leading-relaxed text-espresso-soft">
          To change your password, or set one if you signed up with a code or Google, we&apos;ll email you a code.
        </p>
        <Link href="/account/forgot-password?next=%2Faccount%2Fdetails" transitionTypes={ACROSS} className="btn-outline">
          Change password
        </Link>
      </section>

      <section aria-labelledby="devices-h" className="space-y-3 border-t border-taupe/40 pt-10">
        <h2 id="devices-h" className="caption scroll-mt-8 text-2xl">
          Signed in
        </h2>
        <p className="text-sm leading-relaxed text-espresso-soft">Lost a phone, or signed in on someone else&apos;s computer? Sign out everywhere, then sign in again here.</p>
        <form action={signOutEverywhereAction}>
          <SubmitButton className="btn-outline" pending="Signing out everywhere…">
            Sign out on every device
          </SubmitButton>
        </form>
      </section>

      <section aria-labelledby="delete-h" className="space-y-3 border-t border-taupe/40 pt-10">
        <h2 id="delete-h" className="caption scroll-mt-8 text-2xl">
          Delete your account
        </h2>
        <DeleteAccount />
      </section>
    </div>
  );
}

export default function DetailsPage({ searchParams }: PageProps<"/account/details">) {
  return (
    <AccountShell current="details">
      <Reveal fallback={<AccountSkeleton />}>
        <Details searchParams={searchParams} />
      </Reveal>
    </AccountShell>
  );
}
