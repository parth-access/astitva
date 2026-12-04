"use client";

import { useActionState, useState, useTransition } from "react";
import {
  createCategoryAction,
  moveCategoryAction,
  renameCategoryAction,
  setCategoryActiveAction,
  type CategoryFormState,
} from "@/app/admin/(panel)/categories/actions";
import { Chip, Field, Notice, SubmitButton } from "./ui";

export type CategoryRow = { id: string; name: string; slug: string; isActive: boolean; pieces: number };

const empty: CategoryFormState = {};

export function NewCategoryForm() {
  const [state, action, pending] = useActionState(createCategoryAction, empty);
  return (
    <form action={action} className="space-y-4" key={state.done ?? "new"}>
      {state.done ? <Notice>{state.done}</Notice> : null}
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1 basis-60">
          <Field label="Name" name="name" placeholder="Knitwear" maxLength={60} required error={state.error} hint="Its shop page is made from the name, like /shop/knitwear, and keeps that address for good." />
        </div>
        <div className="w-40 pb-6">
          <SubmitButton pending={pending}>Add category</SubmitButton>
        </div>
      </div>
    </form>
  );
}

function Rename({ row, onDone }: { row: CategoryRow; onDone: () => void }) {
  const [state, action, pending] = useActionState(async (prev: CategoryFormState, form: FormData) => {
    const next = await renameCategoryAction(prev, form);
    if (next.done) onDone();
    return next;
  }, empty);
  return (
    <form action={action} className="flex flex-wrap items-start gap-3">
      <input type="hidden" name="id" value={row.id} />
      <div className="min-w-0 flex-1 basis-48">
        <Field label="New name" name="name" defaultValue={row.name} maxLength={60} required autoFocus error={state.error} />
      </div>
      <div className="flex items-center gap-4 pt-7">
        <div className="w-28">
          <SubmitButton pending={pending}>Save</SubmitButton>
        </div>
        <button type="button" className="link text-sm" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function CategoryItem({ row, first, last }: { row: CategoryRow; first: boolean; last: boolean }) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const arrow = "grid size-9 place-items-center rounded-md border border-sand text-espresso-soft transition-colors hover:border-espresso hover:text-espresso disabled:opacity-30 disabled:hover:border-sand";
  return (
    <li className={`flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4 ${pending ? "opacity-60" : ""}`}>
      <div className="flex gap-1.5">
        <button type="button" className={arrow} disabled={first || pending} aria-label={`Move ${row.name} up`} onClick={() => start(() => moveCategoryAction(row.id, -1))}>
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="M4 10l4-4 4 4" />
          </svg>
        </button>
        <button type="button" className={arrow} disabled={last || pending} aria-label={`Move ${row.name} down`} onClick={() => start(() => moveCategoryAction(row.id, 1))}>
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="M4 6l4 4 4-4" />
          </svg>
        </button>
      </div>

      {editing ? (
        <div className="min-w-0 flex-1 basis-72">
          <Rename row={row} onDone={() => setEditing(false)} />
        </div>
      ) : (
        <>
          <div className="min-w-0 flex-1">
            <span className="font-display text-lg">{row.name}</span>
            <span className="mt-0.5 block text-xs text-espresso-soft">
              /shop/{row.slug} · {row.pieces} {row.pieces === 1 ? "piece" : "pieces"} on sale
            </span>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <Chip tone={row.isActive ? "active" : "quiet"}>{row.isActive ? "In the shop" : "Hidden"}</Chip>
            <button type="button" className="link" onClick={() => setEditing(true)}>
              Rename
            </button>
            <button type="button" className="link" disabled={pending} onClick={() => start(() => setCategoryActiveAction(row.id, !row.isActive))}>
              {row.isActive ? "Hide" : "Show"}
            </button>
          </div>
        </>
      )}
    </li>
  );
}
