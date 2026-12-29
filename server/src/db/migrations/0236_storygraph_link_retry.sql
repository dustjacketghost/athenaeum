CREATE TABLE "storygraph_access" (
	"user_id" integer PRIMARY KEY NOT NULL,
	"refusal_reason" varchar(16),
	"refusal_status" integer,
	"refused_since" timestamp with time zone,
	"last_refused_at" timestamp with time zone,
	"last_answered_at" timestamp with time zone,
	"tries" integer DEFAULT 0 NOT NULL,
	"next_try_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "storygraph_pending_links" (
	"user_id" integer NOT NULL,
	"book_id" integer NOT NULL,
	"storygraph_book_id" varchar(64) NOT NULL,
	"status" varchar(16) DEFAULT 'waiting' NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_tried_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "storygraph_pending_links_user_id_book_id_pk" PRIMARY KEY("user_id","book_id")
);
--> statement-breakpoint
ALTER TABLE "storygraph_access" ADD CONSTRAINT "storygraph_access_user_id_storygraph_user_settings_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."storygraph_user_settings"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storygraph_pending_links" ADD CONSTRAINT "storygraph_pending_links_user_id_storygraph_user_settings_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."storygraph_user_settings"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storygraph_pending_links" ADD CONSTRAINT "storygraph_pending_links_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "storygraph_access_next_try_at_idx" ON "storygraph_access" USING btree ("next_try_at");--> statement-breakpoint
CREATE INDEX "storygraph_pending_links_book_id_idx" ON "storygraph_pending_links" USING btree ("book_id");--> statement-breakpoint
CREATE INDEX "storygraph_pending_links_user_status_idx" ON "storygraph_pending_links" USING btree ("user_id","status","last_tried_at");