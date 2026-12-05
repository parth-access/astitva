import type { AccountOrder } from "@/modules/account/service";

/** An order's status in the buyer's words. */
export const STATUS: Record<AccountOrder["status"], string> = {
  pending_payment: "Waiting for payment",
  confirmed: "Being packed",
  packed: "Packed",
  shipped: "On its way",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Came back to us",
};
