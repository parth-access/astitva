import { describe, expect, it } from "vitest";
import { parsePolicyForm } from "../../src/modules/content/service";

describe("policy form", () => {
  it("puts an error on the section it's about, past a blank one", () => {
    const f = new FormData();
    const fields = { intro: "", "heading.0": "Where we deliver", "body.0": "Across India.", "heading.1": "", "body.1": "", "heading.2": "Costs", "body.2": "" };
    for (const [k, v] of Object.entries(fields)) f.append(k, v);
    expect(parsePolicyForm(f)).toEqual({ ok: false, errors: { "body.2": "Some words under it, please." } });
  });

  it("drops a wholly blank section", () => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ intro: "Hi", "heading.0": "", "body.0": "", "heading.1": "Costs", "body.1": "Free." })) f.append(k, v);
    expect(parsePolicyForm(f)).toEqual({ ok: true, data: { intro: "Hi", sections: [{ heading: "Costs", body: "Free." }], isFinal: false } });
  });
});
