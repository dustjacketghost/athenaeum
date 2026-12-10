CREATE TABLE "story_so_far" (
	"id" serial PRIMARY KEY NOT NULL,
	"series_id" integer NOT NULL,
	"through_book_id" integer NOT NULL,
	"source_key" varchar(64) NOT NULL,
	"source_book_ids" integer[] NOT NULL,
	"book_count" smallint NOT NULL,
	"text" text NOT NULL,
	"model" varchar(200),
	"cost_micros" bigint,
	"written_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "story_recaps" ADD COLUMN "cast" jsonb;--> statement-breakpoint
ALTER TABLE "story_so_far" ADD CONSTRAINT "story_so_far_series_id_book_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."book_series"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "story_so_far" ADD CONSTRAINT "story_so_far_through_book_id_books_id_fk" FOREIGN KEY ("through_book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "story_so_far_series_source_idx" ON "story_so_far" USING btree ("series_id","source_key");--> statement-breakpoint
CREATE INDEX "story_so_far_series_through_idx" ON "story_so_far" USING btree ("series_id","through_book_id","written_at");