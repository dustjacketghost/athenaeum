CREATE TABLE "storygraph_rating_checks" (
	"book_id" integer PRIMARY KEY NOT NULL,
	"user_id" integer,
	"storygraph_book_id" varchar(64),
	"outcome" varchar(16) NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "storygraph_rating_settings" (
	"user_id" integer PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "storygraph_rating_checks" ADD CONSTRAINT "storygraph_rating_checks_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storygraph_rating_checks" ADD CONSTRAINT "storygraph_rating_checks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storygraph_rating_settings" ADD CONSTRAINT "storygraph_rating_settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "storygraph_rating_checks_user_outcome_idx" ON "storygraph_rating_checks" USING btree ("user_id","outcome");