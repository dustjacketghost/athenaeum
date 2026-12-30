CREATE TABLE "scene_skip_queue" (
	"book_id" integer PRIMARY KEY NOT NULL,
	"file_id" integer,
	"requested_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "scene_skip_queue" ADD CONSTRAINT "scene_skip_queue_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scene_skip_queue" ADD CONSTRAINT "scene_skip_queue_file_id_book_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."book_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scene_skip_queue" ADD CONSTRAINT "scene_skip_queue_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scene_skip_queue_created_at_idx" ON "scene_skip_queue" USING btree ("created_at");