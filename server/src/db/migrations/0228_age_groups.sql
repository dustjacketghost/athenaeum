CREATE TABLE "age_groups" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(64) NOT NULL,
	"ages" varchar(120),
	"icon" varchar(120),
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "book_age_groups" (
	"book_id" integer PRIMARY KEY NOT NULL,
	"age_group_id" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_age_group_limits" (
	"user_id" integer PRIMARY KEY NOT NULL,
	"hidden_age_group_ids" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"hide_unassigned" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "book_age_groups" ADD CONSTRAINT "book_age_groups_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_age_groups" ADD CONSTRAINT "book_age_groups_age_group_id_age_groups_id_fk" FOREIGN KEY ("age_group_id") REFERENCES "public"."age_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_age_group_limits" ADD CONSTRAINT "user_age_group_limits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "age_groups_name_lower_uidx" ON "age_groups" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "book_age_groups_age_group_id_idx" ON "book_age_groups" USING btree ("age_group_id");