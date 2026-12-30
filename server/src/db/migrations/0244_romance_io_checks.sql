CREATE TABLE "romance_io_checks" (
	"book_id" integer PRIMARY KEY NOT NULL,
	"outcome" varchar(16) NOT NULL,
	"romance_io_id" varchar(64),
	"level" real,
	"label" varchar(100),
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "romance_io_checks" ADD CONSTRAINT "romance_io_checks_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;