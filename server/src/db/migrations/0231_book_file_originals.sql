CREATE TABLE "book_file_originals" (
	"book_file_id" integer PRIMARY KEY NOT NULL,
	"file_name" varchar(500) NOT NULL,
	"folder" text,
	"format" varchar(20),
	"search_name" varchar(500),
	"file_metadata" jsonb,
	"abs_metadata" jsonb,
	"filed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "book_file_originals" ADD CONSTRAINT "book_file_originals_book_file_id_book_files_id_fk" FOREIGN KEY ("book_file_id") REFERENCES "public"."book_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "book_file_originals_search_name_trgm_idx" ON "book_file_originals" USING gin (public.bookorbit_unaccent("search_name") gin_trgm_ops);