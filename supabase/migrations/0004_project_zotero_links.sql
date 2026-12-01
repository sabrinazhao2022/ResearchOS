-- Candidate migration 0004: project links store Zotero identifiers, not records.
-- Zotero remains the source of bibliographic metadata, tags, status and files.
-- Do not apply to production without a verified pre-migration backup and approval.
BEGIN;

CREATE TABLE public.project_zotero_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
  project_id uuid NOT NULL,
  library_type text NOT NULL CHECK (library_type IN ('user', 'group')),
  library_id bigint NOT NULL CHECK (library_id > 0),
  item_key text NOT NULL CHECK (item_key ~ '^[23456789ABCDEFGHIJKLMNPQRSTUVWXYZ]{8}$'),
  rationale text CHECK (rationale IS NULL OR length(rationale) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, id),
  UNIQUE (owner_id, project_id, library_type, library_id, item_key),
  CONSTRAINT project_zotero_links_project_owner_fkey
    FOREIGN KEY (owner_id, project_id)
    REFERENCES public.research_projects(owner_id, id) ON DELETE RESTRICT
);
CREATE INDEX project_zotero_links_owner_project_idx
  ON public.project_zotero_links(owner_id, project_id, created_at DESC);

ALTER TABLE public.project_zotero_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY project_zotero_links_select_own ON public.project_zotero_links
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = owner_id);
REVOKE ALL PRIVILEGES ON TABLE public.project_zotero_links FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.project_zotero_links TO authenticated;

CREATE FUNCTION public.link_zotero_item_to_project(
  p_project_id uuid,
  p_library_type text,
  p_library_id bigint,
  p_item_key text,
  p_rationale text DEFAULT NULL
)
RETURNS public.project_zotero_links
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_id uuid := auth.uid();
  v_link public.project_zotero_links;
BEGIN
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Authenticated user required' USING ERRCODE = '42501';
  END IF;
  IF p_library_type NOT IN ('user', 'group') THEN
    RAISE EXCEPTION 'Unsupported Zotero library type' USING ERRCODE = '22023';
  END IF;
  IF p_library_id IS NULL OR p_library_id <= 0 THEN
    RAISE EXCEPTION 'Zotero library ID must be positive' USING ERRCODE = '22023';
  END IF;
  IF p_item_key IS NULL OR p_item_key !~ '^[23456789ABCDEFGHIJKLMNPQRSTUVWXYZ]{8}$' THEN
    RAISE EXCEPTION 'Invalid Zotero item key' USING ERRCODE = '22023';
  END IF;
  IF p_rationale IS NOT NULL AND length(p_rationale) > 2000 THEN
    RAISE EXCEPTION 'Rationale exceeds 2000 characters' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.project_zotero_links(owner_id, project_id, library_type, library_id, item_key, rationale)
  VALUES (v_owner_id, p_project_id, p_library_type, p_library_id, p_item_key, nullif(btrim(p_rationale), ''))
  ON CONFLICT (owner_id, project_id, library_type, library_id, item_key) DO NOTHING
  RETURNING * INTO v_link;

  IF NOT FOUND THEN
    SELECT * INTO v_link FROM public.project_zotero_links
    WHERE owner_id = v_owner_id AND project_id = p_project_id
      AND library_type = p_library_type AND library_id = p_library_id AND item_key = p_item_key;
    RETURN v_link;
  END IF;

  INSERT INTO public.audit_events(owner_id, actor_type, actor_ref, action, target_type, target_ref, outcome, details)
  VALUES (
    v_owner_id, 'user', v_owner_id::text, 'project_zotero_item.linked',
    'project_zotero_link', v_link.id::text, 'succeeded',
    jsonb_build_object('fields', jsonb_build_array('project_id', 'library_type', 'library_id', 'item_key', 'rationale'))
  );
  RETURN v_link;
END;
$$;

REVOKE ALL ON FUNCTION public.link_zotero_item_to_project(uuid, text, bigint, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.link_zotero_item_to_project(uuid, text, bigint, text, text) TO authenticated;
COMMENT ON TABLE public.project_zotero_links IS 'Owner-scoped Zotero item references; bibliographic metadata and files remain in Zotero.';
COMMENT ON FUNCTION public.link_zotero_item_to_project(uuid, text, bigint, text, text)
  IS 'Links one existing Zotero item reference to an owned project; duplicate links are idempotent.';

COMMIT;
