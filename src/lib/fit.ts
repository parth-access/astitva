/**
 * How a garment fits a body, from the size guide's tapes. Room is the
 * garment's measurement minus the body's, in centimetres (garments are
 * measured flat and doubled, so both are all the way round). Safe for the browser.
 */

export const FIT_MEASURES = [
  { key: "bust", label: "Bust", garment: "bustCm", min: 70, max: 130, start: 88 },
  { key: "waist", label: "Waist", garment: "waistCm", min: 55, max: 115, start: 72 },
  { key: "hip", label: "Hip", garment: "hipCm", min: 75, max: 135, start: 96 },
] as const;

export type FitKey = (typeof FIT_MEASURES)[number]["key"];
export type Body = Record<FitKey, number>;
export type GarmentFit = Partial<Record<FitKey, number>>;

/** The bands, tightest first. Thresholds are Krishna's to adjust: room up to `upTo` cm falls in the band. */
export const FIT_BANDS = [
  { name: "Too snug", upTo: -1, note: "Smaller than you here. Ask us about another piece." },
  { name: "Close", upTo: 4, note: "Sits close to the body, with little room." },
  { name: "Easy", upTo: 10, note: "A little room to move." },
  { name: "Roomy", upTo: Infinity, note: "Relaxed and loose, with plenty of room." },
] as const;

export function bandOf(room: number): number {
  return FIT_BANDS.findIndex((b) => room <= b.upTo);
}

/**
 * Room at each measurement the garment has, and the band of the tightest one
 * (a piece fits only as well as its tightest place). Null when the garment
 * has none of the measurements.
 */
export function fitOf(body: Body, garment: GarmentFit) {
  const rooms = FIT_MEASURES.filter((m) => garment[m.key] != null).map((m) => ({ key: m.key, label: m.label, room: garment[m.key]! - body[m.key] }));
  if (rooms.length === 0) return null;
  const tightest = Math.min(...rooms.map((r) => r.room));
  return { rooms, band: bandOf(tightest) };
}

/** "+12 cm", "−3 cm", "0 cm". */
export function formatRoom(room: number): string {
  return room > 0 ? `+${room} cm` : room < 0 ? `−${-room} cm` : "0 cm";
}
