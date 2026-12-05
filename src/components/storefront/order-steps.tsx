const STEPS = [
  { status: "confirmed", label: "Paid" },
  { status: "packed", label: "Packed" },
  { status: "shipped", label: "On its way" },
  { status: "delivered", label: "With you" },
] as const;

const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

/** How far along an order is, as a step index; -1 for one that isn't moving (unpaid, cancelled, came back). */
export function stepOf(status: string): number {
  return STEPS.findIndex((s) => s.status === status);
}

/**
 * Paid → Packed → On its way → With you, with the day each happened. The
 * thread fills to the current step. `compact` leaves the dates off (lists).
 */
export function OrderSteps({ status, dates = {}, compact = false }: { status: string; dates?: Partial<Record<string, Date | null>>; compact?: boolean }) {
  const at = stepOf(status);
  if (at < 0) return null;
  return (
    <ol aria-label={`Order progress: ${STEPS[at]!.label}`} className="grid grid-cols-4">
      {STEPS.map((s, i) => {
        const done = i <= at;
        const when = dates[s.status];
        return (
          <li key={s.status} aria-current={i === at ? "step" : undefined} className="relative grid justify-items-center gap-1.5 text-center">
            {/* The thread to the next step. */}
            {i < STEPS.length - 1 ? (
              <span aria-hidden="true" className="absolute left-1/2 top-[0.4rem] h-px w-full bg-taupe/50">
                <span className={`block h-full origin-left bg-olive transition-transform duration-700 ease-[var(--ease-unhurried)] ${i < at ? "scale-x-100" : "scale-x-0"}`} />
              </span>
            ) : null}
            <span
              aria-hidden="true"
              className={`relative grid size-3.5 place-items-center rounded-full border ${done ? "border-olive bg-olive" : "border-taupe bg-paper"} ${i === at ? "ring-4 ring-olive/15" : ""}`}
            />
            <span className={`text-xs ${done ? "text-espresso" : "text-espresso-soft"} ${i === at ? "font-medium" : ""}`}>{s.label}</span>
            {!compact && when && done ? <span className="text-[0.7rem] tabular-nums text-espresso-soft">{day.format(when)}</span> : null}
          </li>
        );
      })}
    </ol>
  );
}
