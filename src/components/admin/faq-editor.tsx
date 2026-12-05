"use client";

import { useActionState, useState, useTransition } from "react";
import { deleteFaqAction, moveFaqAction, saveFaqAction, type ContentFormState } from "@/app/admin/(panel)/content/actions";
import { Field, FormError, Notice, SubmitButton, TextArea } from "./ui";

export type FaqRow = { id: string; topic: string; question: string; answer: string };

const empty: ContentFormState = { errors: {} };

function FaqFields({ row, topics, state, listId }: { row?: FaqRow; topics: string[]; state: ContentFormState; listId: string }) {
  const v = (k: keyof FaqRow) => state.values?.[k] ?? row?.[k] ?? "";
  return (
    <>
      <FormError message={state.errors.form ?? null} />
      {row ? <input type="hidden" name="id" value={row.id} /> : null}
      <Field label="Topic" name="topic" list={listId} defaultValue={v("topic")} maxLength={60} required error={state.errors.topic} />
      <datalist id={listId}>
        {topics.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <Field label="Question" name="question" defaultValue={v("question")} maxLength={200} required error={state.errors.question} />
      <TextArea label="Answer" name="answer" rows={5} defaultValue={v("answer")} maxLength={4000} required error={state.errors.answer} />
    </>
  );
}

export function NewFaqForm({ topics }: { topics: string[] }) {
  const [state, action, pending] = useActionState(saveFaqAction, empty);
  return (
    // A fresh form after each question added.
    <form action={action} className="space-y-4" key={state.done ?? "new"}>
      {state.done ? <Notice>{state.done}</Notice> : null}
      <FaqFields topics={topics} state={state} listId="faq-topics-new" />
      <div className="w-48">
        <SubmitButton pending={pending}>Add question</SubmitButton>
      </div>
    </form>
  );
}

export function FaqItem({ row, topics, first, last }: { row: FaqRow; topics: string[]; first: boolean; last: boolean }) {
  const [editing, setEditing] = useState(false);
  const [busy, start] = useTransition();
  const [state, action, pending] = useActionState(async (prev: ContentFormState, form: FormData) => {
    const next = await saveFaqAction(prev, form);
    if (next.done) setEditing(false);
    return next;
  }, empty);

  if (editing) {
    return (
      <li className="py-4">
        <form action={action} className="space-y-4">
          <FaqFields row={row} topics={topics} state={state} listId={`faq-topics-${row.id}`} />
          <div className="flex flex-wrap items-center gap-4">
            <div className="w-32">
              <SubmitButton pending={pending}>Save</SubmitButton>
            </div>
            <button type="button" className="link text-sm" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </form>
      </li>
    );
  }

  const move = (direction: "up" | "down") => start(() => moveFaqAction(row.id, direction));
  return (
    <li className={`flex items-start gap-3 py-3 ${busy ? "opacity-60" : ""}`}>
      <div className="flex flex-col">
        <button type="button" className="grid size-8 place-items-center rounded text-espresso-soft hover:bg-sand/60 disabled:opacity-30" disabled={first || busy} onClick={() => move("up")} aria-label={`Move “${row.question}” up`}>
          ↑
        </button>
        <button type="button" className="grid size-8 place-items-center rounded text-espresso-soft hover:bg-sand/60 disabled:opacity-30" disabled={last || busy} onClick={() => move("down")} aria-label={`Move “${row.question}” down`}>
          ↓
        </button>
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-medium">{row.question}</p>
        <p className="mt-0.5 line-clamp-2 text-sm text-espresso-soft">{row.answer}</p>
      </div>
      <div className="flex shrink-0 items-center gap-4 pt-1 text-sm">
        <button type="button" className="link" onClick={() => setEditing(true)}>
          Edit
        </button>
        <button
          type="button"
          className="link text-burgundy"
          disabled={busy}
          onClick={() => {
            if (confirm(`Take “${row.question}” off the FAQ?`)) start(() => deleteFaqAction(row.id));
          }}
        >
          Remove
        </button>
      </div>
    </li>
  );
}
