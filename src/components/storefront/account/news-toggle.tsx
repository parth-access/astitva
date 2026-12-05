"use client";

import { useOptimistic, useTransition } from "react";
import { setNewsOptInAction } from "@/app/(store)/account/actions";

/** A switch that saves itself: new pieces and restocks by email. */
export function NewsToggle({ on }: { on: boolean }) {
  const [shown, setShown] = useOptimistic(on);
  const [pending, start] = useTransition();
  return (
    <label className="flex cursor-pointer items-start gap-4">
      <span className="relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center">
        <input
          type="checkbox"
          checked={shown}
          disabled={pending}
          onChange={(e) => {
            const next = e.target.checked;
            start(async () => {
              setShown(next);
              await setNewsOptInAction(next);
            });
          }}
          className="peer sr-only"
        />
        <span className="absolute inset-0 rounded-full bg-sand transition-colors duration-200 peer-checked:bg-olive peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-burgundy" />
        <span className="absolute left-1 size-5 rounded-full bg-ivory shadow transition-transform duration-200 ease-[var(--ease-unhurried)] peer-checked:translate-x-5" />
      </span>
      <span>
        <span className="font-medium">New pieces and restocks</span>
        <span className="mt-0.5 block text-sm leading-relaxed text-espresso-soft">
          {shown ? "Yes: we'll email you when a new piece arrives or a colour comes back." : "Off. Turn it on to hear when a new piece arrives or a colour comes back."}
        </span>
      </span>
    </label>
  );
}
