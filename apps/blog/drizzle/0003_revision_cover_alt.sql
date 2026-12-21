-- A page shows the cover's alt text from its published revision, so changing a media record changes nothing public until an editor publishes
ALTER TABLE "post_revisions" ADD COLUMN "cover_alt" text;
--> statement-breakpoint
-- A revision made before the column existed keeps the alt its cover has now, once: from here on the revision is the source
UPDATE "post_revisions" SET "cover_alt" = "media_assets"."alt" FROM "media_assets" WHERE "media_assets"."id" = "post_revisions"."cover_media_id";
