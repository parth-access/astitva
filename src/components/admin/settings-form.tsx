"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import type { FormState } from "@/app/admin/(panel)/pieces/actions";
import { saveSettingsAction } from "@/app/admin/(panel)/settings/actions";
import { Letter } from "@/components/brand/letter";
import { INDIAN_STATES } from "@/lib/india";
import { Field, FormError, saveBarClass, Section, Select, SubmitButton, TextArea } from "./ui";

const empty: FormState = { errors: {} };

export function SettingsForm({ initial, pieces }: { initial: Record<string, string>; pieces: { id: string; label: string }[] }) {
  const [state, action, pending] = useActionState(saveSettingsAction, empty);
  const values = state.values ?? initial;
  const v = (k: string) => values[k] ?? "";
  const e = (k: string) => state.errors[k];
  const [note, setNote] = useState(v("note"));
  const [signature, setSignature] = useState(v("noteSignature"));
  const [preview, setPreview] = useState(false);
  const [open, setOpen] = useState(v("orderingOpen") === "on");
  const count = Object.keys(state.errors).length;

  return (
    <form action={action} className="space-y-6 pb-28" noValidate>
      {count ? <FormError message={`Please check ${count === 1 ? "the field" : `the ${count} fields`} marked below.`} /> : null}

      <Section title="Ordering">
        <label className="flex cursor-pointer items-start gap-4">
          <span className="relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center">
            <input
              type="checkbox"
              name="orderingOpen"
              checked={open}
              onChange={(ev) => setOpen(ev.target.checked)}
              className="peer sr-only"
            />
            <span className="absolute inset-0 rounded-full bg-sand transition-colors peer-checked:bg-olive peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-burgundy" />
            <span className="absolute left-1 size-5 rounded-full bg-ivory shadow transition-transform duration-200 peer-checked:translate-x-5" />
          </span>
          <span>
            <span className="font-medium">{open ? "Customers can order" : "Preview only: ordering is closed"}</span>
            <span className="mt-1 block text-sm text-espresso-soft">
              While closed, the site says so at the top and there is no bag or checkout. Open it at launch.
            </span>
          </span>
        </label>
      </Section>

      <Section
        title="Delivery"
        intro="Delivery is charged by how far the buyer lives from where you send parcels. Same city means the same first three pincode digits (the post office's district). Amounts in rupees, tax included; 0 for free."
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="You send parcels from (pincode)"
            name="originPincode"
            inputMode="numeric"
            maxLength={6}
            defaultValue={v("originPincode")}
            error={e("originPincode")}
            hint="Blank: everyone pays the Rest of India rate."
          />
          <Select label="In the state" name="originState" defaultValue={v("originState")} error={e("originState")}>
            <option value="">Choose</option>
            {INDIAN_STATES.map((st) => (
              <option key={st}>{st}</option>
            ))}
          </Select>
        </div>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field
            label="Same city"
            name="shippingLocalMinor"
            inputMode="decimal"
            defaultValue={v("shippingLocalMinor")}
            error={e("shippingLocalMinor")}
            hint="Blank: same as the state."
          />
          <Field
            label="Same state"
            name="shippingStateMinor"
            inputMode="decimal"
            defaultValue={v("shippingStateMinor")}
            error={e("shippingStateMinor")}
            hint="Blank: same as the rest of India."
          />
          <Field
            label="Rest of India"
            name="shippingFlatMinor"
            inputMode="decimal"
            defaultValue={v("shippingFlatMinor")}
            error={e("shippingFlatMinor")}
            hint="Per order."
          />
        </div>
        <Field
          label="Free delivery from"
          name="freeShippingThresholdMinor"
          inputMode="decimal"
          defaultValue={v("freeShippingThresholdMinor")}
          error={e("freeShippingThresholdMinor")}
          hint="Orders at or above this ship free anywhere. Blank: never."
        />
        <Field
          label="Packaging"
          name="packagingMinor"
          inputMode="decimal"
          defaultValue={v("packagingMinor")}
          error={e("packagingMinor")}
          hint="Once per order, shown as its own line. It still applies when delivery is free. 0 for none."
        />
      </Section>

      <Section title="The lookbook" intro="The home page opens with these.">
        <Field label="Title" name="lookbookTitle" defaultValue={v("lookbookTitle")} maxLength={80} placeholder="Autumn–Winter 2026" error={e("lookbookTitle")} />
        <Field
          label="One line under it"
          name="lookbookSubtitle"
          defaultValue={v("lookbookSubtitle")}
          maxLength={200}
          error={e("lookbookSubtitle")}
        />
      </Section>

      <Section
        title="The Contents page"
        intro="The home page's Contents page shows three pieces; the shop below it shows every one. Choose them here, in order. A place left on “Random” gets a different piece every few minutes."
      >
        <div className="grid gap-5 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Select key={i} label={`Place ${i + 1}`} name={`contentsPick${i}`} defaultValue={v(`contentsPick${i}`)} error={i === 0 ? e("contentsPicks") : undefined}>
              <option value="">Random</option>
              {pieces.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </Select>
          ))}
        </div>
      </Section>

      <Section title="A note from Krishna" intro="Shown on the home page. A blank line starts a new paragraph. A draft until she confirms it.">
        <div className="flex gap-4 text-sm" role="tablist">
          <button type="button" role="tab" aria-selected={!preview} className={preview ? "link" : "font-medium"} onClick={() => setPreview(false)}>
            Write
          </button>
          <button type="button" role="tab" aria-selected={preview} className={preview ? "font-medium" : "link"} onClick={() => setPreview(true)}>
            Preview
          </button>
        </div>
        <div hidden={preview} className="space-y-5">
          <TextArea label="Note" name="note" rows={10} value={note} onChange={(ev) => setNote(ev.target.value)} error={e("note")} />
          <Field label="Signed" name="noteSignature" value={signature} onChange={(ev) => setSignature(ev.target.value)} maxLength={60} placeholder="Krishna" error={e("noteSignature")} />
        </div>
        {preview ? (
          <div className="-mx-4 border-y border-sand py-10">
            {note.trim() ? <Letter text={note} signature={signature.trim() || null} id="note-preview" /> : <p className="px-4 text-sm text-espresso-soft">Nothing written yet.</p>}
          </div>
        ) : null}
      </Section>

      <Section title="The About page" intro="Who Astitva is, in your words. Search engines read this page to learn what the shop is. A blank line starts a new paragraph.">
        <Field label="One line under the title" name="aboutIntro" defaultValue={v("aboutIntro")} maxLength={200} error={e("aboutIntro")} />
        <TextArea label="The story" name="aboutBody" rows={14} defaultValue={v("aboutBody")} error={e("aboutBody")} hint="Clear it to go back to the default words." />
        <Link href="/about" target="_blank" className="link text-sm">
          See the About page
        </Link>
      </Section>

      <Section title="How buyers reach you" intro="Shown on the contact page, in every email, and behind “Ask us about the fit” on every piece.">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            label="WhatsApp number"
            name="supportWhatsapp"
            inputMode="tel"
            defaultValue={v("supportWhatsapp")}
            placeholder="919812345678"
            error={e("supportWhatsapp")}
            hint="With the country code, no +."
          />
          <Field
            label="Who answers (optional)"
            name="conciergeName"
            defaultValue={v("conciergeName")}
            placeholder="Leave blank for “we”"
            maxLength={40}
            error={e("conciergeName")}
            hint="Blank reads “We'll message you”, “Ask us”. A name reads “Ask Krishna”."
          />
        </div>
        <Field label="Support email" name="supportEmail" type="email" defaultValue={v("supportEmail")} error={e("supportEmail")} />
        <TextArea
          label="Profiles elsewhere (optional)"
          name="profileLinks"
          rows={3}
          defaultValue={v("profileLinks")}
          placeholder="https://www.instagram.com/astitva"
          error={e("profileLinks")}
          hint="One link per line. Each shows in the footer as its own icon: Instagram, Pinterest, Facebook, YouTube, X, Threads, LinkedIn and WhatsApp have theirs; any other site gets a link icon. Search engines use them to know these accounts are Astitva."
        />
      </Section>

      <div className={saveBarClass}>
        <div className="mx-auto flex max-w-6xl items-center justify-end gap-4 px-4 py-3">
          <Link href="/" target="_blank" className="link text-sm">
            View the site
          </Link>
          <div className="w-40">
            <SubmitButton pending={pending}>Save</SubmitButton>
          </div>
        </div>
      </div>
    </form>
  );
}
