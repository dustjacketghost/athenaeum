CREATE TABLE "series_drop_books" (
	"drop_id" integer NOT NULL,
	"book_id" integer NOT NULL,
	"previous_status" varchar(20) NOT NULL,
	CONSTRAINT "series_drop_books_drop_id_book_id_pk" PRIMARY KEY("drop_id","book_id")
);
--> statement-breakpoint
CREATE TABLE "series_drops" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"book_id" integer NOT NULL,
	"series_id" integer NOT NULL,
	"follow" jsonb,
	"was_unfollowed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "release_unfollows" ADD COLUMN "skip_requests" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "series_drop_books" ADD CONSTRAINT "series_drop_books_drop_id_series_drops_id_fk" FOREIGN KEY ("drop_id") REFERENCES "public"."series_drops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "series_drop_books" ADD CONSTRAINT "series_drop_books_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "series_drops" ADD CONSTRAINT "series_drops_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "series_drops" ADD CONSTRAINT "series_drops_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "series_drops" ADD CONSTRAINT "series_drops_series_id_book_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."book_series"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "series_drop_books_book_id_idx" ON "series_drop_books" USING btree ("book_id");--> statement-breakpoint
CREATE UNIQUE INDEX "series_drops_user_book_uidx" ON "series_drops" USING btree ("user_id","book_id");--> statement-breakpoint
CREATE INDEX "series_drops_book_id_idx" ON "series_drops" USING btree ("book_id");--> statement-breakpoint
CREATE INDEX "series_drops_series_id_idx" ON "series_drops" USING btree ("series_id");