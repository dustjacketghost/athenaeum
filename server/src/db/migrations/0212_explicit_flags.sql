CREATE TABLE "book_explicit_flags" (
	"book_id" integer PRIMARY KEY NOT NULL,
	"explicit" boolean NOT NULL,
	"source" varchar(16) NOT NULL,
	"file_id" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "book_explicit_flags" ADD CONSTRAINT "book_explicit_flags_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_explicit_flags" ADD CONSTRAINT "book_explicit_flags_file_id_book_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."book_files"("id") ON DELETE set null ON UPDATE no action;