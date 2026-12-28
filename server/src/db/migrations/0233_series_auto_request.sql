ALTER TABLE "release_follows" ADD COLUMN "auto_request" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "release_follows" ADD COLUMN "hardcover_ids" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "release_follows" ADD COLUMN "audible_asins" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "upcoming_releases" ADD COLUMN "series_keys" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
CREATE INDEX "upcoming_releases_series_keys_idx" ON "upcoming_releases" USING gin ("series_keys");