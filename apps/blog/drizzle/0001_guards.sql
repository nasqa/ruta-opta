-- A handle is the author's public address (/es/blog/@handle): it never changes once created
CREATE FUNCTION authors_handle_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.handle IS DISTINCT FROM OLD.handle THEN
    RAISE EXCEPTION 'authors.handle is immutable' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER authors_handle_immutable BEFORE UPDATE OF handle ON authors FOR EACH ROW EXECUTE FUNCTION authors_handle_immutable();
--> statement-breakpoint
-- Co-author order: one author per position, checked at commit so a reorder can swap positions inside one transaction
ALTER TABLE post_authors ADD CONSTRAINT post_authors_position_unique UNIQUE (post_id, position) DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
-- A slug-history row never moves to another kind or slug; only entity_id changes (a term merge repoints history to the survivor)
CREATE FUNCTION slug_history_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.entity_type IS DISTINCT FROM OLD.entity_type OR NEW.locale IS DISTINCT FROM OLD.locale OR NEW.slug IS DISTINCT FROM OLD.slug THEN
    RAISE EXCEPTION 'slug_history rows keep their slug' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER slug_history_immutable BEFORE UPDATE ON slug_history FOR EACH ROW EXECUTE FUNCTION slug_history_immutable();
