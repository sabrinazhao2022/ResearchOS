import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const migrationPath = new URL('../supabase/migrations/0002_research_core.sql', import.meta.url)
const migration = readFileSync(migrationPath, 'utf8')
const db = new PGlite()
const userA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const userB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

try {
  await db.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    INSERT INTO auth.users (id) VALUES ('${userA}'), ('${userB}');
    CREATE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE
      AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  `)
  await db.exec(migration)

  const tableRows = await db.query(`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public'
    ORDER BY tablename
  `)
  assert.deepEqual(tableRows.rows.map((row) => row.tablename), [
    'action_approvals', 'audit_events', 'research_projects', 'task_dependencies', 'tasks',
  ])

  await db.exec(`
    INSERT INTO public.research_projects (owner_id, title) VALUES
      ('${userA}', 'A project'), ('${userB}', 'B project');
    INSERT INTO public.tasks (owner_id, title) VALUES
      ('${userA}', 'A task'), ('${userB}', 'B task');
  `)
  await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = '${userA}';`)
  const visibleProjects = await db.query('SELECT title FROM public.research_projects ORDER BY title')
  assert.deepEqual(visibleProjects.rows.map((row) => row.title), ['A project'])
  const visibleTasks = await db.query('SELECT title FROM public.tasks ORDER BY title')
  assert.deepEqual(visibleTasks.rows.map((row) => row.title), ['A task'])
  await db.exec('RESET ROLE')

  await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = '${userA}';`)
  await assert.rejects(
    db.query(`INSERT INTO public.tasks (owner_id, title) VALUES ('${userA}', 'blocked direct insert')`),
    /permission denied/i,
  )
  await db.exec('RESET ROLE')
  await assert.rejects(
    db.query(`INSERT INTO public.tasks (owner_id, project_id, title) VALUES ('${userA}', (SELECT id FROM public.research_projects WHERE owner_id = '${userB}'), 'cross owner task')`),
    /foreign key/i,
  )

  const deletePrivilege = await db.query(`
    SELECT has_table_privilege('authenticated', 'public.tasks', 'DELETE') AS allowed
  `)
  assert.equal(deletePrivilege.rows[0].allowed, false)
  const insertPrivilege = await db.query(`
    SELECT has_table_privilege('authenticated', 'public.tasks', 'INSERT') AS allowed
  `)
  assert.equal(insertPrivilege.rows[0].allowed, false)

  console.log('PASS: migration DDL executes in isolated PostgreSQL (PGlite)')
  console.log('PASS: expected five MVP tables are created')
  console.log('PASS: authenticated RLS reads are scoped to the current owner')
  console.log('PASS: direct authenticated insert and delete privileges are denied')
  console.log('PASS: cross-owner project/task reference is rejected')
} finally {
  await db.close()
}
