CREATE TABLE "discover_requests" (
	"user_id" integer NOT NULL,
	"request_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discover_requests_user_id_request_id_pk" PRIMARY KEY("user_id","request_id")
);
--> statement-breakpoint
ALTER TABLE "upcoming_releases" ADD COLUMN "details" jsonb;--> statement-breakpoint
ALTER TABLE "discover_requests" ADD CONSTRAINT "discover_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discover_requests" ADD CONSTRAINT "discover_requests_request_id_book_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."book_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discover_requests_user_created_idx" ON "discover_requests" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "discover_requests_request_id_idx" ON "discover_requests" USING btree ("request_id");