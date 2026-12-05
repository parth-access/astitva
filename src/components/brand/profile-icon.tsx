import type { ReactNode } from "react";
import { profileSite } from "@/lib/profiles";

/*
 * Small line marks for the brand's profiles elsewhere, drawn to match one
 * another rather than copied from each site's logo. A site without its own
 * mark gets a link.
 */
const MARKS: Record<string, ReactNode> = {
  Instagram: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.2" cy="6.8" r="0.6" fill="currentColor" />
    </>
  ),
  Pinterest: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M11.2 20.4l1.9-8.2M10 14.4c-.8-.6-1.2-1.6-1.1-2.7.2-2.1 1.9-3.6 4-3.6 2 0 3.4 1.4 3.4 3.3 0 2.3-1.3 4.1-3.1 4.1-.8 0-1.4-.4-1.6-1" />
    </>
  ),
  Facebook: <path d="M14.5 20.5v-7h2.4l.4-3h-2.8V8.8c0-.9.3-1.4 1.5-1.4h1.4V4.7c-.3 0-1.2-.2-2.2-.2-2.2 0-3.7 1.3-3.7 3.8v2.2H9.2v3h2.3v7" />,
  YouTube: (
    <>
      <rect x="2.5" y="5.5" width="19" height="13" rx="4" />
      <path d="M10.2 9.3v5.4l4.6-2.7z" fill="currentColor" />
    </>
  ),
  X: <path d="M4.5 4.5h4.2l10.8 15h-4.2zM19.2 4.5l-6.1 6.8M4.8 19.5l6.1-6.8" />,
  Threads: (
    <path d="M16.6 11.4c-.4-2.4-2.1-3.5-4.2-3.4-2.3.1-3.7 1.6-3.6 3.5.1 1.8 1.6 2.9 3.5 2.8 2.4-.1 3.5-1.8 3.5-4.5 0-3.9-2.7-6.3-6.1-6.3-3.9 0-6.2 3.3-6.2 8.3s2.6 8.6 8 8.6c3.1 0 5.4-1.3 6.4-3.5" />
  ),
  LinkedIn: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
      <path d="M8 10.5v6M8 7.5v.01M11.5 16.5v-6M11.5 13.3c0-1.8 1-2.8 2.4-2.8s2.1.9 2.1 2.6v3.4" />
    </>
  ),
  WhatsApp: (
    <>
      <path d="M4 20l1.2-4.2A8.3 8.3 0 1 1 8.3 19z" />
      <path d="M9.2 8.6c.3-.4.8-.4 1 0l.6 1.3c.1.3 0 .6-.2.8l-.4.4c.5 1.1 1.4 2 2.5 2.5l.4-.4c.2-.2.5-.3.8-.2l1.3.6c.4.2.4.7 0 1-.6.6-1.5.9-2.3.6-2-.8-3.6-2.4-4.4-4.4-.2-.8 0-1.6.7-2.2z" />
    </>
  ),
};

const LINK = (
  <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
);

/** The mark for a profile link: Instagram, Pinterest and the like by their address. */
export function ProfileIcon({ href, className = "size-5" }: { href: string; className?: string }) {
  const site = profileSite(href);
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {(site && MARKS[site]) ?? LINK}
    </svg>
  );
}
