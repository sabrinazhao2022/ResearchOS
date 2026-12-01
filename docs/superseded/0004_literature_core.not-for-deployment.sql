-- Migration 0004 candidate: owner-scoped literature metadata and project links.
-- No file bytes are stored; no DELETE capability is added.
BEGIN;

CREATE TABLE public.literature_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 1000),
  authors jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(authors) = 'array'),
  year smallint CHECK (year IS NULL OR year BETWEEN 1000 AND 9999),
  doi text CHECK (doi IS NULL OR length(doi) <= 255),
  venue text CHECK (venue IS NULL OR length(venue) <= 500),
  publisher text CHECK (publisher IS NULL OR length(publisher) <= 500),
  source_type text NOT NULL DEFAULT 'journal_article'
    CHECK (source_type IN ('journal_article', 'book', 'conference_paper', 'preprint', 'thesis', 'report', 'web', 'other')),
  external_id text CHECK (external_id IS NULL OR length(external_id) <= 255),
  reading_status text NOT NULL DEFAULT 'unread'
    CHECK (reading_status IN ('unread', 'reading', 'read', 'excluded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, id)
);

CREATE UNIQUE INDEX literature_items_owner_doi_unique_idx
  ON public.literature_items(owner_id, doi)
  WHERE doi IS NOT NULL;
CREATE UNIQUE INDEX literature_items_owner_source_external_unique_idx
  ON public.literature_items(owner_id, source_type, external_id)
  WHERE external_id IS NOT NULL;
CREATE INDEX literature_items_owner_status_updated_idx
  ON public.literature_items(owner_id, reading_status, updated_at DESC);
CREATE INDEX literature_items_owner_title_idx
  ON public.literature_items(owner_id, title);

CREATE TABLE public.project_literature (
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
  project_id uuid NOT NULL,
  literature_item_id uuid NOT NULL,
  linked_at timestamptz NOT NULL DEFAULT now(),
  rationale text CHECK (rationale IS NULL OR length(rationale) <= 2000),
  PRIMARY KEY (owner_id, project_id, literature_item_id),
  CONSTRAINT project_literature_project_owner_fkey
    FOREIGN KEY (owner_id, project_id)
    REFERENCES public.research_projects(owner_id, id) ON DELETE RESTRICT,
  CONSTRAINT project_literature_item_owner_fkey
    FOREIGN KEY (owner_id, literature_item_id)
    REFERENCES public.literature_items(owner_id, id) ON DELETE RESTRICT
);
CREATE INDEX project_literature_owner_item_idx
  ON public.project_literature(owner_id, literature_item_id);

CREATE TRIGGER literature_items_set_updated_at
  BEFORE UPDATE ON public.literature_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.literature_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_literature ENABLE ROW LEVEL SECURITY;
CREATE POLICY literature_items_select_own ON public.literature_items
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = owner_id);
CREATE POLICY project_literature_select_own ON public.project_literature
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = owner_id);

REVOKE ALL PRIVILEGES ON TABLE public.literature_items, public.project_literature
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.literature_items, public.project_literature TO authenticated;

CREATE FUNCTION public.create_literature_item(
  p_title text,
  p_authors jsonb DEFAULT '[]'::jsonb,
  p_year smallint DEFAULT NULL,
  p_doi text DEFAULT NULL,
  p_venue text DEFAULT NULL,
  p_publisher text DEFAULT NULL,
  p_source_type text DEFAULT 'journal_article',
  p_external_id text DEFAULT NULL,
  p_reading_status text DEFAULT 'unread',
  p_project_id uuid DEFAULT NULL,
  p_rationale text DEFAULT NULL
)
RETURNS public.literature_items
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_id uuid := auth.uid();
  v_doi text;
  v_item public.literature_items;
BEGIN
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Authenticated user required' USING ERRCODE = '42501';
  END IF;
  IF p_title IS NULL OR length(btrim(p_title)) = 0 OR length(btrim(p_title)) > 1000 THEN
    RAISE EXCEPTION 'Title must contain 1 to 1000 characters' USING ERRCODE = '22023';
  END IF;
  IF p_authors IS NULL OR jsonb_typeof(p_authors) <> 'array' THEN
    RAISE EXCEPTION 'Authors must be a JSON array' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_authors) AS author
    WHERE jsonb_typeof(author) <> 'string'
  ) THEN
    RAISE EXCEPTION 'Authors must contain strings only' USING ERRCODE = '22023';
  END IF;
  IF p_year IS NOT NULL AND p_year NOT BETWEEN 1000 AND 9999 THEN
    RAISE EXCEPTION 'Year must be between 1000 and 9999' USING ERRCODE = '22023';
  END IF;
  IF p_source_type NOT IN ('journal_article', 'book', 'conference_paper', 'preprint', 'thesis', 'report', 'web', 'other') THEN
    RAISE EXCEPTION 'Unsupported literature source type' USING ERRCODE = '22023';
  END IF;
  IF p_reading_status NOT IN ('unread', 'reading', 'read', 'excluded') THEN
    RAISE EXCEPTION 'Unsupported reading status' USING ERRCODE = '22023';
  END IF;
  IF p_venue IS NOT NULL AND length(p_venue) > 500 THEN
    RAISE EXCEPTION 'Venue exceeds 500 characters' USING ERRCODE = '22023';
  END IF;
  IF p_publisher IS NOT NULL AND length(p_publisher) > 500 THEN
    RAISE EXCEPTION 'Publisher exceeds 500 characters' USING ERRCODE = '22023';
  END IF;
  IF p_external_id IS NOT NULL AND length(p_external_id) > 255 THEN
    RAISE EXCEPTION 'External ID exceeds 255 characters' USING ERRCODE = '22023';
  END IF;
  IF p_rationale IS NOT NULL AND length(p_rationale) > 2000 THEN
    RAISE EXCEPTION 'Rationale exceeds 2000 characters' USING ERRCODE = '22023';
  END IF;

  v_doi := nullif(lower(btrim(coalesce(p_doi, ''))), '');
  IF v_doi IS NOT NULL THEN
    v_doi := regexp_replace(v_doi, '^https?://(dx\.)?doi\.org/', '', 'i');
    v_doi := regexp_replace(v_doi, '^doi:\s*', '', 'i');
    v_doi := nullif(btrim(v_doi), '');
    IF v_doi IS NOT NULL AND length(v_doi) > 255 THEN
      RAISE EXCEPTION 'DOI exceeds 255 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  INSERT INTO public.literature_items (
    owner_id, title, authors, year, doi, venue, publisher, source_type, external_id, reading_status
  ) VALUES (
    v_owner_id, btrim(p_title), p_authors, p_year, v_doi, p_venue, p_publisher,
    p_source_type, nullif(btrim(p_external_id), ''), p_reading_status
  ) RETURNING * INTO v_item;

  IF p_project_id IS NOT NULL THEN
    INSERT INTO public.project_literature(owner_id, project_id, literature_item_id, rationale)
    VALUES (v_owner_id, p_project_id, v_item.id, p_rationale);
  END IF;

  INSERT INTO public.audit_events (
    owner_id, actor_type, actor_ref, action, target_type, target_ref, outcome, details
  ) VALUES (
    v_owner_id, 'user', v_owner_id::text, 'literature_item.created',
    'literature_item', v_item.id::text, 'succeeded',
    jsonb_build_object('fields', jsonb_build_array('title', 'authors', 'year', 'doi', 'venue', 'publisher', 'source_type', 'external_id', 'reading_status', 'project_id'))
  );
  RETURN v_item;
END;
$$;

CREATE FUNCTION public.set_literature_reading_status(
  p_literature_item_id uuid,
  p_reading_status text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_id uuid := auth.uid();
  v_rows integer;
BEGIN
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Authenticated user required' USING ERRCODE = '42501';
  END IF;
  IF p_reading_status NOT IN ('unread', 'reading', 'read', 'excluded') THEN
    RAISE EXCEPTION 'Unsupported reading status' USING ERRCODE = '22023';
  END IF;

  UPDATE public.literature_items
  SET reading_status = p_reading_status
  WHERE id = p_literature_item_id AND owner_id = v_owner_id;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN
    RAISE EXCEPTION 'Literature item not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.audit_events (
    owner_id, actor_type, actor_ref, action, target_type, target_ref, outcome, details
  ) VALUES (
    v_owner_id, 'user', v_owner_id::text, 'literature_item.reading_status_changed',
    'literature_item', p_literature_item_id::text, 'succeeded',
    jsonb_build_object('fields', jsonb_build_array('reading_status'))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_literature_item(text, jsonb, smallint, text, text, text, text, text, text, uuid, text)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_literature_reading_status(uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_literature_item(text, jsonb, smallint, text, text, text, text, text, text, uuid, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_literature_reading_status(uuid, text)
  TO authenticated;

COMMENT ON TABLE public.literature_items IS 'Owner-scoped bibliographic metadata; file bytes remain local.';
COMMENT ON TABLE public.project_literature IS 'Owner-scoped many-to-many links between projects and literature items.';
COMMENT ON FUNCTION public.create_literature_item(text, jsonb, smallint, text, text, text, text, text, text, uuid, text)
  IS 'Creates one owner-scoped literature item, optional project link, and audit event.';
COMMENT ON FUNCTION public.set_literature_reading_status(uuid, text)
  IS 'Changes only the reading status of one owned literature item and appends an audit event.';

COMMIT;
