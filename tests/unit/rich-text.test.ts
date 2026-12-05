import { describe, expect, it } from "vitest";
import { parseRichText, richTextPlain, safeHref } from "../../src/lib/rich-text";

describe("rich text", () => {
  it("splits paragraphs and bullets, and finds links", () => {
    expect(parseRichText("See the [size guide](/size-guide).\n\n- One\n- Two [here](https://x.com/a)")).toEqual([
      { kind: "p", parts: [{ text: "See the " }, { text: "size guide", href: "/size-guide" }, { text: "." }] },
      { kind: "ul", items: [[{ text: "One" }], [{ text: "Two " }, { text: "here", href: "https://x.com/a" }]] },
    ]);
  });

  it("never links to script or other schemes", () => {
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("//evil.example")).toBeNull();
    expect(safeHref("/\\evil.example")).toBeNull();
    expect(safeHref("/size-guide#fit")).toBe("/size-guide#fit");
    expect(safeHref("http://plain.example")).toBeNull();
    expect(parseRichText("[x](javascript:alert(1))")[0]).toEqual({ kind: "p", parts: [{ text: "[x](javascript:alert(1)" }, { text: ")" }] });
  });

  it("gives the words alone for search engines", () => {
    expect(richTextPlain("Ask [us](/contact).\n\n- Quickly")).toBe("Ask us. Quickly");
  });
});
