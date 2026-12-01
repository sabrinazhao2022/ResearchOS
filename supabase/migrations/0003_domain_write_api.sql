-- Migration 0003: narrow authenticated write API for projects and tasks.
-- Direct table INSERT/UPDATE/DELETE remain revoked. These SECURITY DEFINER
-- functions derive ownership from auth.uid() and append audit events atomically.
BEGIN;

CREATE FUNCTION public.create_research_project(
  p_title text,
  p_description text DEFAULT NULL,
  p_research_question text DEFAULT NULL,
  p_discipline text DEFAULT NULL,
  p_stage text DEFAULT NULL
)
RETURNS public.research_projects
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_id uuid := auth.uid();
  v_project public.research_projects;
BEGIN
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Authenticated user required' USING ERRCODE = '42501';
  END IF;
  IF p_title IS NULL OR length(btrim(p_title)) = 0 OR length(btrim(p_title)) > 300 THEN
    RAISE EXCEPTION 'Title must contain 1 to 300 characters' USING ERRCODE = '22023';
  END IF;
  IF p_description IS NOT NULL AND length(p_description) > 10000 THEN
    RAISE EXCEPTION 'Description exceeds 10000 characters' USING ERRCODE = '22023';
  END IF;
  IF p_research_question IS NOT NULL AND length(p_research_question) > 4000 THEN
    RAISE EXCEPTION 'Research question exceeds 4000 characters' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.research_projects (
    owner_id, title, description, research_question, discipline, stage
  ) VALUES (
    v_owner_id, btrim(p_title), p_description, p_research_question, p_discipline, p_stage
  ) RETURNING * INTO v_project;

  INSERT INTO public.audit_events (
    owner_id, actor_type, actor_ref, action, target_type, target_ref, outcome, details
  ) VALUES (
    v_owner_id, 'user', v_owner_id::text, 'research_project.created',
    'research_project', v_project.id::text, 'succeeded',
    jsonb_build_object('fields', jsonb_build_array('title', 'description', 'research_question', 'discipline', 'stage'))
  );
  RETURN v_project;
END;
$$;

CREATE FUNCTION public.create_task(
  p_title text,
  p_project_id uuid DEFAULT NULL,
  p_parent_task_id uuid DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_priority smallint DEFAULT 2,
  p_due_at timestamptz DEFAULT NULL,
  p_estimate_minutes integer DEFAULT NULL
)
RETURNS public.tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_id uuid := auth.uid();
  v_task public.tasks;
BEGIN
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Authenticated user required' USING ERRCODE = '42501';
  END IF;
  IF p_title IS NULL OR length(btrim(p_title)) = 0 OR length(btrim(p_title)) > 300 THEN
    RAISE EXCEPTION 'Title must contain 1 to 300 characters' USING ERRCODE = '22023';
  END IF;
  IF p_description IS NOT NULL AND length(p_description) > 10000 THEN
    RAISE EXCEPTION 'Description exceeds 10000 characters' USING ERRCODE = '22023';
  END IF;
  IF p_priority IS NULL OR p_priority NOT BETWEEN 1 AND 4 THEN
    RAISE EXCEPTION 'Priority must be between 1 and 4' USING ERRCODE = '22023';
  END IF;
  IF p_estimate_minutes IS NOT NULL AND p_estimate_minutes < 0 THEN
    RAISE EXCEPTION 'Estimate must be zero or greater' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.tasks (
    owner_id, project_id, parent_task_id, title, description, priority, due_at, estimate_minutes
  ) VALUES (
    v_owner_id, p_project_id, p_parent_task_id, btrim(p_title), p_description,
    p_priority, p_due_at, p_estimate_minutes
  ) RETURNING * INTO v_task;

  INSERT INTO public.audit_events (
    owner_id, actor_type, actor_ref, action, target_type, target_ref, outcome, details
  ) VALUES (
    v_owner_id, 'user', v_owner_id::text, 'task.created',
    'task', v_task.id::text, 'succeeded',
    jsonb_build_object('fields', jsonb_build_array('title', 'project_id', 'parent_task_id', 'description', 'priority', 'due_at', 'estimate_minutes'))
  );
  RETURN v_task;
END;
$$;

REVOKE ALL ON FUNCTION public.create_research_project(text, text, text, text, text)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_task(text, uuid, uuid, text, smallint, timestamptz, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_research_project(text, text, text, text, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_task(text, uuid, uuid, text, smallint, timestamptz, integer)
  TO authenticated;

COMMENT ON FUNCTION public.create_research_project(text, text, text, text, text)
  IS 'Creates one owner-scoped research project and its audit event; no delete capability.';
COMMENT ON FUNCTION public.create_task(text, uuid, uuid, text, smallint, timestamptz, integer)
  IS 'Creates one owner-scoped task and its audit event; no delete capability.';

COMMIT;
