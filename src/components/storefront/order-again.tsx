"use client";

import { useState, useTransition } from "react";
import { orderAgainAction } from "@/app/(store)/bag/actions";
import { useBag } from "./bag/bag-context";

/** Puts a past order's pieces back in the bag and opens it. */
export function OrderAgain({ orderNumber, linkKey, className = "btn-outline" }: { orderNumber: string; linkKey: string; className?: string }) {
  const { enabled, seed, open } = useBag();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  if (!enabled) return null;
  return (
    <span className="inline-grid justify-items-center gap-2">
      <button
        type="button"
        className={className}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await orderAgainAction(orderNumber, linkKey);
            seed(r.bag);
            if (r.error) setNote(r.error);
            else if (!r.added) setNote("None of these pieces can be bought just now.");
            else {
              setNote(r.missed ? `${r.missed === 1 ? "One piece is" : `${r.missed} pieces are`} sold out or no longer offered; the rest are in your bag.` : null);
              open();
            }
          })
        }
      >
        {pending ? "Adding…" : "Order again"}
      </button>
      {note ? (
        <span role="status" className="max-w-xs text-xs text-espresso-soft">
          {note}
        </span>
      ) : null}
    </span>
  );
}
