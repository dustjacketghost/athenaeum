CREATE TABLE "book_endings" (
	"user_id" integer NOT NULL,
	"book_id" integer NOT NULL,
	"state" varchar(16) NOT NULL,
	"from_section" integer NOT NULL,
	"ending" text,
	"story" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"done" smallint DEFAULT 0 NOT NULL,
	"total" smallint DEFAULT 0 NOT NULL,
	"missed" smallint DEFAULT 0 NOT NULL,
	"error" text,
	"model" varchar(200),
	"cost_micros" bigint,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "book_endings_user_id_book_id_pk" PRIMARY KEY("user_id","book_id")
);
--> statement-breakpoint
ALTER TABLE "book_endings" ADD CONSTRAINT "book_endings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_endings" ADD CONSTRAINT "book_endings_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "book_endings_book_id_idx" ON "book_endings" USING btree ("book_id");