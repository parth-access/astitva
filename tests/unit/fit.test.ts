import { describe, expect, it } from "vitest";
import { bandOf, FIT_BANDS, fitOf, formatRoom } from "@/lib/fit";

const body = { bust: 92, waist: 74, hip: 98 };

describe("fit", () => {
  it("puts room into bands at their edges", () => {
    expect([-1, 0, 4, 5, 10, 11].map((r) => FIT_BANDS[bandOf(r)]!.name)).toEqual(["Too snug", "Close", "Close", "Easy", "Easy", "Roomy"]);
  });

  it("judges a piece by its tightest measurement, using only those it has", () => {
    const f = fitOf(body, { bust: 104, hip: 100 })!;
    expect(f.rooms).toEqual([
      { key: "bust", label: "Bust", room: 12 },
      { key: "hip", label: "Hip", room: 2 },
    ]);
    expect(FIT_BANDS[f.band]!.name).toBe("Close");
  });

  it("has nothing to say about an unmeasured piece", () => {
    expect(fitOf(body, {})).toBeNull();
  });

  it("writes room with its sign", () => {
    expect([formatRoom(12), formatRoom(-3), formatRoom(0)]).toEqual(["+12 cm", "−3 cm", "0 cm"]);
  });
});
