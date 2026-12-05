"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore, type CSSProperties } from "react";
import { cloudinaryUrl } from "@/lib/cloudinary-url";
import { FIT_BANDS, FIT_MEASURES, fitOf, formatRoom, type Body, type FitKey } from "@/lib/fit";
import { whatsappLink } from "@/lib/format";
import type { FitPiece } from "@/modules/catalog/queries";

const loader = ({ src, width, quality }: { src: string; width: number; quality?: number }) => cloudinaryUrl(src, { width, quality });
const KEY = "astitva:fit";
const START = Object.fromEntries(FIT_MEASURES.map((m) => [m.key, m.start])) as Body;

const CHANGED = "astitva:fit-changed";
const subscribe = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
};
const readSaved = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/** The visitor's own numbers, kept in this browser so the guide and their next visit remember them. */
function useBody() {
  // The server (and a browser that blocks storage) starts from the example numbers.
  const saved = useSyncExternalStore(subscribe, readSaved, () => null);
  const [unsaved, setUnsaved] = useState<Partial<Body>>({});
  const body = useMemo(() => {
    let stored: Partial<Body> = {};
    try {
      stored = JSON.parse(saved ?? "{}") as Partial<Body>;
    } catch {}
    const ok = Object.fromEntries(FIT_MEASURES.filter((m) => Number.isFinite(stored[m.key])).map((m) => [m.key, stored[m.key]]));
    return { ...START, ...ok, ...unsaved } as Body;
  }, [saved, unsaved]);
  const set = (key: FitKey, value: number) => {
    const next = { ...body, [key]: value };
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(CHANGED));
    } catch {
      // Storage blocked: keep the numbers for this visit only.
      setUnsaved((u) => ({ ...u, [key]: value }));
    }
  };
  return [body, set] as const;
}

function Tape({ m, value, onChange }: { m: (typeof FIT_MEASURES)[number]; value: number; onChange: (v: number) => void }) {
  const span = m.max - m.min;
  const labels = Array.from({ length: Math.floor(span / 10) + 1 }, (_, i) => m.min + i * 10);
  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={`tape-${m.key}`} className="text-xs uppercase tracking-[0.16em] text-espresso-soft">
          {m.label}
        </label>
        <p className="font-display text-4xl leading-none tabular-nums">
          {value}
          <span className="ml-1 text-lg text-espresso-soft">cm</span>
        </p>
      </div>
      <div className="tape" style={{ "--span": span } as CSSProperties}>
        {labels.map((cm) => (
          <span key={cm} className="tape-label" style={{ left: `${((cm - m.min) / span) * 100}%` }} aria-hidden="true">
            {cm}
          </span>
        ))}
        <input
          id={`tape-${m.key}`}
          type="range"
          min={m.min}
          max={m.max}
          step={1}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-valuetext={`${value} centimetres`}
          className="tape-range"
        />
      </div>
    </div>
  );
}

/**
 * The size guide's tapes: the visitor sets their bust, waist and hip, and
 * every measured piece says how much room it leaves. Pieces not measured yet
 * offer to ask Krishna instead.
 */
export function FitFinder({ pieces, whatsapp }: { pieces: FitPiece[]; whatsapp: string | null }) {
  const [body, set] = useBody();
  const measured = pieces.flatMap((p) => {
    const sizes = p.sizes.flatMap((s) => {
      const fit = fitOf(body, s);
      return fit ? [{ ...s, fit }] : [];
    });
    return sizes.length ? [{ ...p, sizes }] : [];
  });
  const unmeasured = pieces.filter((p) => !measured.some((m) => m.slug === p.slug));
  const mine = FIT_MEASURES.map((m) => `${m.label.toLowerCase()} ${body[m.key]}`).join(", ");

  return (
    <>
      <section aria-label="Your measurements" className="tape-paper border-b border-taupe/45 px-4 pb-14 pt-12 sm:px-8 md:pt-16">
        <div className="mx-auto grid max-w-6xl gap-10">
          <div className="flex flex-wrap items-end justify-between gap-8">
            <div className="max-w-2xl">
              <p className="text-xs uppercase tracking-[0.24em] text-espresso-soft">Size guide</p>
              <h1 className="mt-3 text-5xl leading-[0.95] md:text-7xl">
                Measure once.
                <br />
                <span className="italic">Know every piece.</span>
              </h1>
            </div>
            <p className="max-w-sm leading-relaxed text-espresso-soft">
              Most of our pieces are free size, so the label tells you little. Set your bust, waist and hip on the tapes and see how much room each piece leaves you.
            </p>
          </div>
          <div className="grid gap-8 border border-taupe/55 bg-paper px-5 py-7 shadow-[0_18px_40px_rgb(52_37_30/0.08)] sm:px-10">
            {FIT_MEASURES.map((m) => (
              <Tape key={m.key} m={m} value={body[m.key]} onChange={(v) => set(m.key, v)} />
            ))}
            <p className="text-sm text-espresso-soft">Drag the burgundy line, or tab to a tape and use the arrow keys. This browser remembers your numbers.</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="fits-h" className="px-4 py-14 sm:px-8">
        <div className="mx-auto grid max-w-6xl gap-5">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="fits-h" className="text-3xl md:text-4xl">
              How each piece fits <span className="italic">you</span>
            </h2>
            <p className="text-sm text-espresso-soft">Room = the garment&apos;s measurement minus yours</p>
          </div>

          {measured.length === 0 ? (
            <p className="border border-dashed border-taupe/80 px-6 py-8 text-espresso-soft">
              We&apos;re measuring every piece now. Until a piece&apos;s numbers are here, ask us and we&apos;ll measure it for you.
            </p>
          ) : (
            measured.map((p) => (
              <article key={p.slug} className="group flex flex-wrap items-center gap-6 border border-taupe/50 bg-paper p-5 transition-colors hover:border-taupe sm:gap-8 sm:p-6">
                <Link href={`/pieces/${p.slug}`} className="shrink-0 overflow-hidden rounded-t-full">
                  {p.imageUrl ? (
                    <Image src={p.imageUrl} alt={p.imageAlt} loader={loader} width={112} height={140} sizes="112px" className="aspect-[4/5] w-24 rounded-t-full bg-sand object-cover transition-transform duration-500 ease-[var(--ease-unhurried)] group-hover:scale-[1.04] sm:w-28" />
                  ) : (
                    <span className="block aspect-[4/5] w-24 rounded-t-full bg-sand sm:w-28" />
                  )}
                </Link>
                <div className="grid min-w-0 flex-1 basis-60 gap-1">
                  <Link href={`/pieces/${p.slug}`} className="font-display text-xl hover:text-burgundy sm:text-2xl">
                    {p.title}
                  </Link>
                </div>
                <div className="grid min-w-0 flex-[2] basis-80 gap-5">
                  {p.sizes.map((s) => {
                    const band = FIT_BANDS[s.fit.band]!;
                    return (
                      <div key={s.size ?? ""} className="grid gap-2.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                          <span className="text-sm">
                            <span className="font-medium">{s.size ?? "One size"}</span>
                            <span className="text-espresso-soft"> · {s.fit.rooms.map((r) => `${r.label} ${formatRoom(r.room)}`).join(" · ")}</span>
                          </span>
                          <span key={band.name} className={`swap-in font-accent text-2xl italic ${s.fit.band === 0 ? "text-burgundy" : "text-olive"}`}>{band.name}</span>
                        </div>
                        <div className="grid grid-cols-4 gap-1" aria-hidden="true">
                          {FIT_BANDS.map((b, i) => (
                            <span key={b.name} className="grid gap-1.5">
                              <span className={`h-2 rounded-sm transition-colors duration-300 ${i !== s.fit.band ? "bg-taupe/35" : i === 0 ? "bg-burgundy" : "bg-olive"}`} />
                              <span className={`text-xs transition-colors duration-300 ${i === s.fit.band ? "font-semibold" : "text-espresso-soft"}`}>{b.name}</span>
                            </span>
                          ))}
                        </div>
                        <p key={band.note} className="swap-in text-sm text-espresso-soft">{band.note}</p>
                      </div>
                    );
                  })}
                </div>
              </article>
            ))
          )}

          {unmeasured.length ? (
            <details className="group border border-dashed border-taupe/80 px-5 py-4 sm:px-6">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 [&::-webkit-details-marker]:hidden">
                <span>
                  <span className="font-display text-xl">Not measured yet</span>
                  <span className="ml-2 text-sm text-espresso-soft">{unmeasured.length} pieces · ask and we&apos;ll measure one for you</span>
                </span>
                <span aria-hidden="true" className="text-2xl leading-none text-espresso-soft transition-transform duration-300 group-open:rotate-45">
                  +
                </span>
              </summary>
              <ul className="mt-4 grid gap-x-8 gap-y-1 sm:grid-cols-2">
                {unmeasured.map((p) => (
                  <li key={p.slug} className="flex min-h-11 items-center justify-between gap-4 border-t border-taupe/40 py-2 text-sm">
                    <Link href={`/pieces/${p.slug}`} className="min-w-0 hover:text-burgundy">
                      {p.title}
                    </Link>
                    {whatsapp ? (
                      <a
                        href={whatsappLink(whatsapp, `Hello Astitva, could you tell me the bust, waist and hip of ${p.title}? Mine are ${mine} cm.`)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="link shrink-0 text-espresso"
                      >
                        Ask for its size
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      </section>

      {whatsapp ? (
        <section aria-label="Ask us" className="px-4 pb-6 sm:px-8">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 bg-espresso px-6 py-9 text-ivory sm:px-12">
            <div className="grid min-w-0 flex-1 basis-80 gap-2">
              <p className="font-accent text-3xl italic leading-tight">Still between two? Send us your numbers.</p>
              <p className="text-sm text-sand">The message is written for you: your {mine} cm.</p>
            </div>
            <a
              href={whatsappLink(whatsapp, `Hello Astitva, my ${mine} cm. Which pieces would fit me?`)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-13 items-center rounded-full bg-burgundy px-7 font-medium text-ivory transition-colors hover:bg-burgundy-deep"
            >
              Ask on WhatsApp
            </a>
          </div>
        </section>
      ) : null}
    </>
  );
}
