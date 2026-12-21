CREATE TABLE "media_cleanup" (
	"id" uuid PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"media_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"object_keys" text[] DEFAULT '{}'::text[] NOT NULL,
	"purge_keys" text[] DEFAULT '{}'::text[] NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "media_cleanup_due_idx" ON "media_cleanup" USING btree ("next_attempt_at","created_at");