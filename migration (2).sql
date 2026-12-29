CREATE TABLE "broadcasts" (
	"id" serial PRIMARY KEY,
	"text" text NOT NULL,
	"with_button" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"sent" integer DEFAULT 0 NOT NULL,
	"failed" integer DEFAULT 0 NOT NULL,
	"last_user_id" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gifts" (
	"id" text PRIMARY KEY,
	"title" text NOT NULL,
	"emoji" text DEFAULT '' NOT NULL,
	"star_count" integer NOT NULL,
	"price_override" bigint,
	"active" boolean DEFAULT true NOT NULL,
	"available" boolean DEFAULT true NOT NULL,
	"limited" boolean DEFAULT false NOT NULL,
	"remaining" integer,
	"thumb_file_id" text,
	"sort" integer DEFAULT 100 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" serial PRIMARY KEY,
	"user_id" integer NOT NULL,
	"request_key" text NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"quantity" integer NOT NULL,
	"gift_id" text,
	"recipient_username" text,
	"recipient_telegram_id" bigint,
	"message" text,
	"amount" bigint NOT NULL,
	"discount" bigint DEFAULT 0 NOT NULL,
	"promo_code" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"delivery" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attempted_at" timestamp with time zone,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "premium_plans" (
	"months" integer PRIMARY KEY,
	"price" bigint NOT NULL,
	"star_cost" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "promo_codes" (
	"code" text PRIMARY KEY,
	"percent" integer NOT NULL,
	"max_uses" integer NOT NULL,
	"uses" integer DEFAULT 0 NOT NULL,
	"min_amount" bigint DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "promo_percent_range" CHECK ("percent" between 1 and 90)
);
--> statement-breakpoint
CREATE TABLE "promo_uses" (
	"code" text,
	"user_id" integer,
	"order_id" integer NOT NULL,
	CONSTRAINT "promo_uses_pkey" PRIMARY KEY("code","user_id")
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" integer PRIMARY KEY,
	"data" jsonb DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "topups" (
	"id" serial PRIMARY KEY,
	"user_id" integer NOT NULL,
	"amount" bigint NOT NULL,
	"receipt_key" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" serial PRIMARY KEY,
	"user_id" integer NOT NULL,
	"type" text NOT NULL,
	"amount" bigint NOT NULL,
	"balance_after" bigint NOT NULL,
	"order_id" integer,
	"topup_id" integer,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY,
	"telegram_id" bigint NOT NULL UNIQUE,
	"username" text,
	"first_name" text DEFAULT '' NOT NULL,
	"last_name" text,
	"balance" bigint DEFAULT 0 NOT NULL,
	"referrer_id" integer,
	"blocked" boolean DEFAULT false NOT NULL,
	"unreachable" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_balance_not_negative" CHECK ("balance" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "orders_request_key_idx" ON "orders" ("user_id","request_key");--> statement-breakpoint
CREATE INDEX "orders_status_idx" ON "orders" ("status","created_at");--> statement-breakpoint
CREATE INDEX "topups_status_idx" ON "topups" ("status","created_at");--> statement-breakpoint
CREATE INDEX "topups_user_idx" ON "topups" ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_order_once_idx" ON "transactions" ("type","order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_topup_once_idx" ON "transactions" ("type","topup_id");--> statement-breakpoint
CREATE INDEX "transactions_user_idx" ON "transactions" ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "users_username_idx" ON "users" (lower("username"));--> statement-breakpoint
CREATE INDEX "users_referrer_idx" ON "users" ("referrer_id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "promo_uses" ADD CONSTRAINT "promo_uses_code_promo_codes_code_fkey" FOREIGN KEY ("code") REFERENCES "promo_codes"("code") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "promo_uses" ADD CONSTRAINT "promo_uses_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "promo_uses" ADD CONSTRAINT "promo_uses_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id");--> statement-breakpoint
ALTER TABLE "topups" ADD CONSTRAINT "topups_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_topup_id_topups_id_fkey" FOREIGN KEY ("topup_id") REFERENCES "topups"("id");