ALTER TABLE "book_requests" ADD COLUMN "release_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "book_requests" ADD COLUMN "release_check_failed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "book_requests" ADD COLUMN "release_check_sites" jsonb DEFAULT '[]'::jsonb NOT NULL;