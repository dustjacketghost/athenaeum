CREATE TABLE "recap_voice_preferences" (
	"user_id" integer PRIMARY KEY NOT NULL,
	"provider_id" integer,
	"voice_id" varchar(200),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "recap_voice_preferences" ADD CONSTRAINT "recap_voice_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recap_voice_preferences" ADD CONSTRAINT "recap_voice_preferences_provider_id_tts_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."tts_providers"("id") ON DELETE set null ON UPDATE no action;