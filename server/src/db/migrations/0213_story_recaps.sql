CREATE TABLE "story_recaps" (
	"text_key" varchar(64) PRIMARY KEY NOT NULL,
	"guide_built_at" timestamp with time zone NOT NULL,
	"text" text NOT NULL,
	"model" varchar(200),
	"cost_micros" bigint,
	"written_at" timestamp with time zone DEFAULT now() NOT NULL
);
