CREATE TABLE "scene_skip_scans" (
	"text_key" varchar(64) PRIMARY KEY NOT NULL,
	"state" varchar(16) NOT NULL,
	"scenes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sections" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"done" smallint DEFAULT 0 NOT NULL,
	"total" smallint DEFAULT 0 NOT NULL,
	"error" text,
	"model" varchar(200),
	"cost_micros" bigint,
	"started_by" integer,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "scene_skip_scans" ADD CONSTRAINT "scene_skip_scans_started_by_users_id_fk" FOREIGN KEY ("started_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;