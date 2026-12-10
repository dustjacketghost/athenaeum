CREATE TABLE "user_ai_allowances" (
	"user_id" integer PRIMARY KEY NOT NULL,
	"monthly_limit_micros" bigint NOT NULL,
	"notified_month" varchar(7),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_ai_allowances" ADD CONSTRAINT "user_ai_allowances_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;