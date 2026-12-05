import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { storeSettings } from "@/db/schema";
import { SETTINGS_TAG } from "@/modules/catalog/queries";
import { pricingFrom, type PricingSettings } from "./pricing";

export type CheckoutSettings = PricingSettings & { holdMinutes: number };

/** For display (the bag and checkout pages). Placing an order re-reads the settings under lock. */
export async function getCheckoutSettings(): Promise<CheckoutSettings> {
  "use cache";
  cacheLife("hours");
  cacheTag(SETTINGS_TAG);

  const [s] = await db
    .select({
      shippingFlatMinor: storeSettings.shippingFlatMinor,
      shippingLocalMinor: storeSettings.shippingLocalMinor,
      shippingStateMinor: storeSettings.shippingStateMinor,
      originPincode: storeSettings.originPincode,
      originState: storeSettings.originState,
      freeShippingThresholdMinor: storeSettings.freeShippingThresholdMinor,
      packagingMinor: storeSettings.packagingMinor,
      holdMinutes: storeSettings.reservationTtlMinutes,
    })
    .from(storeSettings)
    .where(eq(storeSettings.id, 1));
  return {
    ...pricingFrom(s),
    holdMinutes: s?.holdMinutes ?? 15,
  };
}
