CREATE TABLE "faq_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"topic" varchar(60) NOT NULL,
	"question" varchar(200) NOT NULL,
	"answer" text NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "faq_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "policy_texts" (
	"slug" varchar(40) PRIMARY KEY NOT NULL,
	"intro" text DEFAULT '' NOT NULL,
	"sections" jsonb NOT NULL,
	"is_final" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "policy_texts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "shipping_local_minor" bigint;--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "shipping_state_minor" bigint;--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "origin_pincode" varchar(6);--> statement-breakpoint
ALTER TABLE "store_settings" ADD COLUMN "origin_state" varchar(60);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "news_opt_in" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "faq_entries_position_idx" ON "faq_entries" USING btree ("position");--> statement-breakpoint
ALTER TABLE "store_settings" ADD CONSTRAINT "store_settings_zone_money_nonneg" CHECK (coalesce("store_settings"."shipping_local_minor", 0) >= 0 and coalesce("store_settings"."shipping_state_minor", 0) >= 0);--> statement-breakpoint
ALTER TABLE "store_settings" ADD CONSTRAINT "store_settings_origin_pincode" CHECK ("store_settings"."origin_pincode" is null or "store_settings"."origin_pincode" ~ '^[1-9][0-9]{5}$');