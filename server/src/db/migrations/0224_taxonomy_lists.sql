CREATE TABLE "taxonomy_list_words" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(120) NOT NULL,
	"kind" varchar(16) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "taxonomy_translations" (
	"id" serial PRIMARY KEY NOT NULL,
	"word" varchar(200) NOT NULL,
	"action" varchar(16) NOT NULL,
	"targets" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "taxonomy_waiting_books" (
	"word_key" varchar(200) NOT NULL,
	"word" varchar(200) NOT NULL,
	"book_id" integer NOT NULL,
	"choices" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "taxonomy_waiting_books_word_key_book_id_pk" PRIMARY KEY("word_key","book_id")
);
--> statement-breakpoint
ALTER TABLE "taxonomy_waiting_books" ADD CONSTRAINT "taxonomy_waiting_books_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "taxonomy_list_words_name_lower_uidx" ON "taxonomy_list_words" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "taxonomy_list_words_kind_idx" ON "taxonomy_list_words" USING btree ("kind");--> statement-breakpoint
CREATE UNIQUE INDEX "taxonomy_translations_word_lower_uidx" ON "taxonomy_translations" USING btree (lower("word"));--> statement-breakpoint
CREATE INDEX "taxonomy_waiting_books_book_id_idx" ON "taxonomy_waiting_books" USING btree ("book_id");