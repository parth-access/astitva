"use client";

import { useActionState, useState, useTransition } from "react";
import { resetPolicyAction, savePolicyAction, type ContentFormState } from "@/app/admin/(panel)/content/actions";
import { POLICY_TERMS, type PolicyText } from "@/content/policies";
import { Card, Field, FormError, Notice, saveBarClass, SubmitButton, TextArea } from "./ui";

const empty: ContentFormState = { errors: {} };

type Section = { key: number; heading: string; body: string };
let next = 0;
const keyed = (s: { heading: string; body: string }): Section => ({ key: next++, ...s });

/** A policy's opening and its sections: add, remove and reorder them, then save. */
export function PolicyForm({ policy }: { policy: PolicyText }) {
  const [state, action, pending] = useActionState(savePolicyAction, empty);
  const [sections, setSections] = useState<Section[]>(() => policy.sections.map(keyed));
  const [resetting, startReset] = useTransition();
  const count = Object.keys(state.errors).length;
  const set = (i: number, patch: Partial<Section>) => setSections((all) => all.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const swap = (i: number, j: number) =>
    setSections((all) => {
      const copy = [...all];
      [copy[i], copy[j]] = [copy[j]!, copy[i]!];
      return copy;
    });

  return (
    <form action={action} className="space-y-6 pb-28" noValidate>
      <input type="hidden" name="slug" value={policy.slug} />
      {count ? <FormError message={state.errors.form ?? `Please check ${count === 1 ? "the field" : `the ${count} fields`} marked below.`} /> : null}
      {state.done ? <Notice>{state.done}</Notice> : null}

      <p className="rounded-lg border-l-4 border-gold bg-champagne/50 px-4 py-2.5 text-sm">
        Keep these numbers as they are here: returns within {POLICY_TERMS.returnWindow} of delivery, dispatch within {POLICY_TERMS.dispatch}, delivery in{" "}
        {POLICY_TERMS.delivery}. Piece pages, order pages and Google show them too, from the site&apos;s code, so changing them here alone would make the
        shop promise two different things. Ask for them to be changed everywhere at once.
      </p>

      <Card title="Opening" intro="A short first paragraph (under 160 characters) is set large, like the start of a letter.">
        <TextArea label="Opening words" name="intro" rows={4} defaultValue={state.values?.intro ?? policy.intro} error={state.errors.intro} />
      </Card>

      {sections.map((s, i) => (
        <Card
          key={s.key}
          title={`Section ${i + 1}`}
          action={
            <div className="flex items-center gap-1 text-sm">
              <button type="button" className="grid size-9 place-items-center rounded hover:bg-sand/60 disabled:opacity-30" disabled={i === 0} onClick={() => swap(i, i - 1)} aria-label={`Move section ${i + 1} up`}>
                ↑
              </button>
              <button
                type="button"
                className="grid size-9 place-items-center rounded hover:bg-sand/60 disabled:opacity-30"
                disabled={i === sections.length - 1}
                onClick={() => swap(i, i + 1)}
                aria-label={`Move section ${i + 1} down`}
              >
                ↓
              </button>
              <button type="button" className="link ml-3 text-burgundy" onClick={() => setSections((all) => all.filter((_, j) => j !== i))}>
                Remove
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <Field label="Heading" name={`heading.${i}`} value={s.heading} onChange={(e) => set(i, { heading: e.target.value })} maxLength={120} error={state.errors[`heading.${i}`]} />
            <TextArea
              label="Words"
              name={`body.${i}`}
              rows={Math.min(14, Math.max(4, s.body.split("\n").length + 1))}
              value={s.body}
              onChange={(e) => set(i, { body: e.target.value })}
              error={state.errors[`body.${i}`]}
              hint="A blank line starts a new paragraph. A line starting with “- ” is a bullet. [words](/page) makes a link."
            />
          </div>
        </Card>
      ))}
      {state.errors.sections ? <FormError message={state.errors.sections} /> : null}

      <button type="button" className="btn-outline" onClick={() => setSections((all) => [...all, keyed({ heading: "", body: "" })])}>
        Add a section
      </button>

      <Card title="Status">
        <label className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" name="isFinal" defaultChecked={state.values ? state.values.isFinal === "on" : policy.status === "final"} className="mt-1 size-4 accent-olive" />
          <span>
            <span className="font-medium">These words are final</span>
            <span className="mt-0.5 block text-sm text-espresso-soft">
              Until then the page says it&apos;s being finalised and stays out of search. Tick it once you (and your CA, for refunds and tax) have checked it.
            </span>
          </span>
        </label>
        <button
          type="button"
          className="link mt-5 text-sm text-espresso-soft"
          disabled={resetting}
          onClick={() => {
            if (confirm("Put this policy back to its first wording? Your changes to it will go.")) startReset(() => resetPolicyAction(policy.slug));
          }}
        >
          Put back the first wording
        </button>
      </Card>

      <div className={saveBarClass}>
        <div className="mx-auto flex max-w-3xl items-center justify-end gap-4 px-4 py-3 sm:px-8">
          <div className="w-44">
            <SubmitButton pending={pending}>Save policy</SubmitButton>
          </div>
        </div>
      </div>
    </form>
  );
}
