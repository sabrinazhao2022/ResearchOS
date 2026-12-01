import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const migrationPath = new URL('../supabase/migrations/0002_research_core.sql', import.meta.url)
const migration = readFileSync(migrationPath, 'utf8')
const apiMigrationPath = new URL('../supabase/migrations/0003_domain_write_api.sql', import.meta.url)
const apiMigration = readFileSync(apiMigrationPath, 'utf8')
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
  await db.exec(apiMigration)

  await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = '${userA}';`)
  const created = await db.query(
    `SELECT * FROM public.create_research_project($1, $2, $3, $4, $5)`,
    ['Cognitive linguistics study', 'Description', 'How is meaning grounded?', 'cognitive_science', 'proposal'],
  )
  assert.equal(created.rows.length, 1)
  assert.equal(created.rows[0].owner_id, userA)

  const createdTask = await db.query(
    `SELECT * FROM public.create_task($1, $2, NULL, $3, $4, NULL, $5)`,
    ['Review semantic grounding literature', created.rows[0].id, 'Screen relevant studies', 1, 45],
  )
  assert.equal(createdTask.rows.length, 1)
  assert.equal(createdTask.rows[0].owner_id, userA)
  assert.equal(createdTask.rows[0].project_id, created.rows[0].id)
  assert.equal(createdTask.rows[0].priority, 1)

  const audit = await db.query(
    `SELECT action, target_ref, outcome FROM public.audit_events WHERE owner_id = $1 ORDER BY occurred_at, id`,
    [userA],
  )
  assert.equal(audit.rows.length, 2)
  assert.equal(audit.rows[0].action, 'research_project.created')
  assert.equal(audit.rows[0].target_ref, created.rows[0].id)
  assert.equal(audit.rows[0].outcome, 'succeeded')
  assert.equal(audit.rows[1].action, 'task.created')
  assert.equal(audit.rows[1].target_ref, createdTask.rows[0].id)
  assert.equal(audit.rows[1].outcome, 'succeeded')

  await assert.rejects(
    db.query(`SELECT * FROM public.create_research_project($1)`, ['   ']),
    /Title must contain 1 to 300 characters/,
  )
  await assert.rejects(
    db.exec(`INSERT INTO public.research_projects (owner_id, title) VALUES ('${userA}', 'bypass')`),
    /permission denied/,
  )
  await assert.rejects(
    db.exec(`UPDATE public.research_projects SET title = 'bypass' WHERE id = '${created.rows[0].id}'`),
    /permission denied/,
  )
  await assert.rejects(
    db.exec(`DELETE FROM public.research_projects WHERE id = '${created.rows[0].id}'`),
    /permission denied/,
  )
  await db.exec('RESET ROLE')

  await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = '${userB}';`)
  const hidden = await db.query(
    `SELECT id FROM public.research_projects WHERE id = $1`,
    [created.rows[0].id],
  )
  assert.equal(hidden.rows.length, 0)
  await assert.rejects(
    db.query(`SELECT * FROM public.create_task($1, $2)`, ['Cross-owner task', created.rows[0].id]),
    /violates foreign key constraint/,
  )
  await db.exec('RESET ROLE')

  await db.exec(`SET ROLE authenticated; RESET request.jwt.claim.sub;`)
  await assert.rejects(
    db.query(`SELECT * FROM public.create_research_project($1)`, ['Unauthenticated']),
    /Authenticated user required/,
  )
  await db.exec('RESET ROLE')

  await db.exec(`
    CREATE FUNCTION public.test_fail_project_audit() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.action = 'research_project.created' THEN
          RAISE EXCEPTION 'injected audit failure';
        END IF;
        RETURN NEW;
      END;
      $$;
    CREATE TRIGGER test_fail_project_audit
      BEFORE INSERT ON public.audit_events
      FOR EACH ROW EXECUTE FUNCTION public.test_fail_project_audit();
  `)
  await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = '${userA}';`)
  await assert.rejects(
    db.query(`SELECT * FROM public.create_research_project($1)`, ['Must roll back']),
    /injected audit failure/,
  )
  await db.exec('RESET ROLE')
  const projectCount = await db.query(`SELECT count(*)::int AS count FROM public.research_projects`)
  assert.equal(projectCount.rows[0].count, 1)
  await db.exec('DROP TRIGGER test_fail_project_audit ON public.audit_events; DROP FUNCTION public.test_fail_project_audit();')

  await db.exec('SET ROLE anon')
  await assert.rejects(
    db.query(`SELECT * FROM public.create_research_project($1)`, ['Anonymous']),
    /permission denied for function/,
  )
  await db.exec('RESET ROLE')

  console.log('PASS: RPC derives owner from auth.uid()')
  console.log('PASS: project/task creation writes audit events')
  console.log('PASS: RLS hides another owner\'s project')
  console.log('PASS: direct table INSERT remains denied')
  console.log('PASS: blank titles, cross-owner links, unauthenticated and anon calls are denied')
} finally {
  await db.close()
}
