ALTER TABLE "orders" DROP CONSTRAINT "orders_amounts_nonneg";--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT "orders_total_consistent";--> statement-breakpoint
ALTER TABLE "store_settings" DROP CONSTRAINT "store_settings_zone_money_nonneg";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "packaging_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "packaging_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_amounts_nonneg" CHECK ("orders"."subtotal_minor" >= 0 and "orders"."discount_minor" >= 0 and "orders"."shipping_minor" >= 0 and "orders"."packaging_minor" >= 0 and "orders"."cod_fee_minor" >= 0 and "orders"."tax_included_minor" >= 0);--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_total_consistent" CHECK ("orders"."total_minor" = "orders"."subtotal_minor" - "orders"."discount_minor" + "orders"."shipping_minor" + "orders"."packaging_minor" + "orders"."cod_fee_minor");--> statement-breakpoint
ALTER TABLE "store_settings" ADD CONSTRAINT "store_settings_zone_money_nonneg" CHECK (coalesce("store_settings"."shipping_local_minor", 0) >= 0 and coalesce("store_settings"."shipping_state_minor", 0) >= 0 and "store_settings"."packaging_minor" >= 0);