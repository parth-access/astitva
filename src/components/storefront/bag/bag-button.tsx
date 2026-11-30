"use client";

import { useBag } from "./bag-context";

/** "Bag 2" in the masthead. The fly-to-bag dot lands on it; the count bounces. */
export function BagButton() {
  const { enabled, bag, open, bump } = useBag();
  if (!enabled) return null;
  const label = bag.count === 0 ? "Bag, empty" : `Bag, ${bag.count} ${bag.count === 1 ? "piece" : "pieces"}`;
  return (
    <button
      type="button"
      onClick={open}
      data-bag-target
      className="relative flex min-h-11 min-w-9 items-center justify-center gap-2 text-sm link-draw sm:min-w-0"
      aria-label={label}
      aria-haspopup="dialog"
    >
      {/* Phones: a bag with the count on its corner, to leave room for the account beside it. */}
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true" className="sm:hidden">
        <path d="M5.5 8.5h13l-1 11.75h-11z" strokeLinejoin="round" />
        <path d="M9 10.5V7a3 3 0 0 1 6 0v3.5" strokeLinecap="round" />
      </svg>
      <span className="hidden sm:inline">Bag</span>
      <span
        key={bump}
        className={`bag-count absolute -right-0.5 top-1 inline-grid size-4 place-items-center rounded-full text-[10px] tabular-nums transition-colors sm:static sm:size-6 sm:text-xs ${
          bag.count ? "bg-espresso text-ivory" : "border border-taupe text-espresso-soft"
        }`}
        data-bump={bump > 0}
      >
        {bag.count}
      </span>
    </button>
  );
}
