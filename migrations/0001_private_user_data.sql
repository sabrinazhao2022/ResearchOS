-- STATUS: this change is already applied to the live project (2026-11-27).
-- Do not execute this file again. Direct SQL application did not reconcile Supabase CLI migration history.
-- Before using the CLI, inspect and reconcile its migration history.

BEGIN;

ALTER TABLE public.courses
  ADD COLUMN owner_id uuid NOT NULL DEFAULT auth.uid();
ALTER TABLE public.courses
  ADD CONSTRAINT courses_owner_id_fkey
  FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE RESTRICT;

ALTER TABLE public.research_tasks
  ADD COLUMN owner_id uuid NOT NULL DEFAULT auth.uid();
ALTER TABLE public.research_tasks
  ADD CONSTRAINT research_tasks_owner_id_fkey
  FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE RESTRICT;

ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS allow_read_research_tasks ON public.research_tasks;
DROP POLICY IF EXISTS allow_insert_tasks ON public.research_tasks;
DROP POLICY IF EXISTS allow_delete_tasks ON public.research_tasks;
DROP POLICY IF EXISTS allow_update_tasks ON public.research_tasks;

CREATE POLICY courses_select_own
  ON public.courses FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = owner_id);
CREATE POLICY courses_insert_own
  ON public.courses FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = owner_id);
CREATE POLICY courses_update_own
  ON public.courses FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

CREATE POLICY research_tasks_select_own
  ON public.research_tasks FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = owner_id);
CREATE POLICY research_tasks_insert_own
  ON public.research_tasks FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = owner_id);
CREATE POLICY research_tasks_update_own
  ON public.research_tasks FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

REVOKE ALL PRIVILEGES ON TABLE public.courses, public.research_tasks FROM PUBLIC, anon;
REVOKE DELETE ON TABLE public.courses, public.research_tasks FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.courses, public.research_tasks TO authenticated;

CREATE INDEX courses_owner_id_idx ON public.courses(owner_id);
CREATE INDEX research_tasks_owner_id_idx ON public.research_tasks(owner_id);

COMMIT;
