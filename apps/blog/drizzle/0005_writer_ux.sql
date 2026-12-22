ALTER TYPE "public"."revision_kind" ADD VALUE 'conflict';--> statement-breakpoint
ALTER TABLE "media_assets" ALTER COLUMN "people_presence" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "media_assets" ALTER COLUMN "people_presence" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "post_revisions" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "posts" ADD COLUMN "cover_alt" text;