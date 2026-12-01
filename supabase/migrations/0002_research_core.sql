-- Status: applied to Supabase project dlitxexxvbeclreqbhaw as migration 0002.
-- Do not replay this SQL manually; the Supabase CLI history records version 0002.
-- This migration added the MVP project/task/approval/audit tables and their RLS.
-- Future schema changes must be recorded as new migrations.
-- All application writes are planned through authenticated domain APIs so they can
-- enforce approval and audit requirements; this script grants authenticated SELECT only.

BEGIN;

CREATE TABLE public.research_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (length(btrim(title)) > 0),
  description text,
  research_question text,
  discipline text,
  stage text,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'paused', 'completed', 'archived')),
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, id)
);

CREATE TABLE public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
  project_id uuid,
  parent_task_id uuid,
  title text NOT NULL CHECK (length(btrim(title)) > 0),
  description text,
  status text NOT NULL DEFAULT 'todo'
    CHECK (status IN ('todo', 'in_progress', 'blocked', 'done', 'cancelled')),
  priority smallint NOT NULL DEFAULT 2 CHECK (priority BETWEEN 1 AND 4),
  due_at timestamptz,
  estimate_minutes integer CHECK (estimate_minutes IS NULL OR estimate_minutes >= 0),
  actual_minutes integer CHECK (actual_minutes IS NULL OR actual_minutes >= 0),
  completed_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, id),
  CONSTRAINT tasks_owner_project_fkey
    FOREIGN KEY (owner_id, project_id)
    REFERENCES public.research_projects(owner_id, id) ON DELETE RESTRICT,
  CONSTRAINT tasks_owner_parent_fkey
    FOREIGN KEY (owner_id, parent_task_id)
    REFERENCES public.tasks(owner_id, id) ON DELETE RESTRICT,
  CONSTRAINT tasks_not_own_parent CHECK (parent_task_id IS NULL OR parent_task_id <> id)
);

CREATE TABLE public.task_dependencies (
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
  task_id uuid NOT NULL,
  depends_on_task_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, task_id, depends_on_task_id),
  CONSTRAINT task_dependencies_not_self CHECK (task_id <> depends_on_task_id),
  CONSTRAINT task_dependencies_task_fkey
    FOREIGN KEY (owner_id, task_id)
    REFERENCES public.tasks(owner_id, id) ON DELETE RESTRICT,
  CONSTRAINT task_dependencies_prerequisite_fkey
    FOREIGN KEY (owner_id, depends_on_task_id)
    REFERENCES public.tasks(owner_id, id) ON DELETE RESTRICT
);

CREATE TABLE public.action_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
  actor_type text NOT NULL CHECK (actor_type IN ('user', 'agent')),
  action_type text NOT NULL,
  target_type text NOT NULL,
  target_id uuid,
  payload jsonb NOT NULL,
  preview text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'executed', 'failed')),
  expires_at timestamptz NOT NULL,
  decided_at timestamptz,
  result_summary text,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, id),
  CONSTRAINT action_approvals_decision_time
    CHECK ((status = 'pending' AND decided_at IS NULL) OR status <> 'pending')
);

CREATE UNIQUE INDEX action_approvals_idempotency_idx
  ON public.action_approvals(owner_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE public.audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  actor_type text NOT NULL CHECK (actor_type IN ('user', 'agent', 'system')),
  actor_ref text,
  action text NOT NULL,
  target_type text,
  target_ref text,
  approval_id uuid,
  run_id uuid,
  outcome text NOT NULL CHECK (outcome IN ('requested', 'approved', 'rejected', 'succeeded', 'failed')),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT audit_events_approval_owner_fkey
    FOREIGN KEY (owner_id, approval_id)
    REFERENCES public.action_approvals(owner_id, id) ON DELETE RESTRICT
);

CREATE INDEX research_projects_owner_status_updated_idx
  ON public.research_projects(owner_id, status, updated_at DESC);
CREATE INDEX tasks_owner_status_due_idx
  ON public.tasks(owner_id, status, due_at);
CREATE INDEX tasks_owner_project_status_idx
  ON public.tasks(owner_id, project_id, status);
CREATE INDEX tasks_owner_parent_idx
  ON public.tasks(owner_id, parent_task_id);
CREATE INDEX task_dependencies_owner_prerequisite_idx
  ON public.task_dependencies(owner_id, depends_on_task_id);
CREATE INDEX action_approvals_owner_status_created_idx
  ON public.action_approvals(owner_id, status, created_at DESC);
CREATE INDEX audit_events_owner_occurred_idx
  ON public.audit_events(owner_id, occurred_at DESC);

CREATE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER research_projects_set_updated_at
  BEFORE UPDATE ON public.research_projects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER tasks_set_updated_at
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER action_approvals_set_updated_at
  BEFORE UPDATE ON public.action_approvals
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.research_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_dependencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.action_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY research_projects_select_own ON public.research_projects
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = owner_id);
CREATE POLICY tasks_select_own ON public.tasks
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = owner_id);
CREATE POLICY task_dependencies_select_own ON public.task_dependencies
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = owner_id);
CREATE POLICY action_approvals_select_own ON public.action_approvals
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = owner_id);
CREATE POLICY audit_events_select_own ON public.audit_events
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = owner_id);

REVOKE ALL PRIVILEGES ON TABLE
  public.research_projects,
  public.tasks,
  public.task_dependencies,
  public.action_approvals,
  public.audit_events
FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE
  public.research_projects,
  public.tasks,
  public.task_dependencies,
  public.action_approvals,
  public.audit_events
TO authenticated;
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;

COMMIT;
