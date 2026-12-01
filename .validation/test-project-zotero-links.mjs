import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const load = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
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
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
      AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  `)
  await db.exec(load('../supabase/migrations/0002_research_core.sql'))
  await db.exec(load('../supabase/migrations/0003_domain_write_api.sql'))
  await db.exec(load('../supabase/migrations/0004_project_zotero_links.sql'))

  const table = await db.query(`SELECT count(*)::int AS count FROM information_schema.tables WHERE table_schema='public' AND table_name='project_zotero_links'`)
  assert.equal(table.rows[0].count, 1)
  const fn = await db.query(`
    SELECT p.prosecdef, p.proconfig,
      has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec,
      has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname='link_zotero_item_to_project'
  `)
  assert.equal(fn.rows.length, 1)
  assert.equal(fn.rows[0].prosecdef, true)
  assert((fn.rows[0].proconfig ?? []).some((setting) => /^search_path=(?:""|)$/.test(setting)))
  assert.equal(fn.rows[0].auth_exec, true)
  assert.equal(fn.rows[0].anon_exec, false)
  const grants = await db.query(`SELECT has_table_privilege('authenticated','public.project_zotero_links','SELECT') AS sel, has_table_privilege('authenticated','public.project_zotero_links','INSERT') AS ins, has_table_privilege('authenticated','public.project_zotero_links','UPDATE') AS upd, has_table_privilege('authenticated','public.project_zotero_links','DELETE') AS del`)
  assert.deepEqual(grants.rows[0], { sel: true, ins: false, upd: false, del: false })

  await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub='${userA}';`)
  const projectA = await db.query(`SELECT * FROM public.create_research_project($1)`, ['Zotero link test'])
  const link = await db.query(`SELECT * FROM public.link_zotero_item_to_project($1, $2, $3, $4, $5)`, [projectA.rows[0].id, 'user', 42, 'ABCD2345', 'Relevant to project'])
  assert.equal(link.rows[0].owner_id, userA)
  assert.equal(link.rows[0].project_id, projectA.rows[0].id)
  assert.equal(link.rows[0].library_id, 42)
  assert.equal(link.rows[0].item_key, 'ABCD2345')
  const repeat = await db.query(`SELECT * FROM public.link_zotero_item_to_project($1, $2, $3, $4, $5)`, [projectA.rows[0].id, 'user', 42, 'ABCD2345', 'ignored duplicate rationale'])
  assert.equal(repeat.rows[0].id, link.rows[0].id)
  assert.equal((await db.query(`SELECT count(*)::int AS count FROM public.project_zotero_links`)).rows[0].count, 1)
  await assert.rejects(db.query(`SELECT * FROM public.link_zotero_item_to_project($1, $2, $3, $4, $5)`, [projectA.rows[0].id, 'user', 42, 'OOOO0000', null]), /Invalid Zotero item key/)
  await assert.rejects(db.query(`SELECT * FROM public.link_zotero_item_to_project($1, $2, $3, $4, $5)`, [projectA.rows[0].id, 'library', 42, 'ABCD2345', null]), /Unsupported Zotero library type/)
  await assert.rejects(db.query(`SELECT * FROM public.link_zotero_item_to_project($1, $2, $3, $4, $5)`, [projectA.rows[0].id, 'user', 42, 'ABCD2345', 'x'.repeat(2001)]), /Rationale exceeds/)
  await assert.rejects(db.exec(`INSERT INTO public.project_zotero_links(owner_id,project_id,library_type,library_id,item_key) VALUES ('${userA}','${projectA.rows[0].id}','user',42,'EFGH2345')`), /permission denied/)
  await db.exec('RESET ROLE')

  await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub='${userB}';`)
  assert.equal((await db.query(`SELECT id FROM public.project_zotero_links WHERE id=$1`, [link.rows[0].id])).rows.length, 0)
  const projectB = await db.query(`SELECT * FROM public.create_research_project($1)`, ['Other owner project'])
  await assert.rejects(db.query(`SELECT * FROM public.link_zotero_item_to_project($1, $2, $3, $4, $5)`, [projectA.rows[0].id, 'user', 42, 'EFGH2345', null]), /violates foreign key constraint/)
  const crossOwner = await db.query(`SELECT * FROM public.link_zotero_item_to_project($1, $2, $3, $4, $5)`, [projectB.rows[0].id, 'group', 77, 'EFGH2345', null])
  assert.equal(crossOwner.rows[0].owner_id, userB)
  await db.exec('RESET ROLE')
  await db.exec(`SET ROLE anon`)
  await assert.rejects(db.query(`SELECT * FROM public.link_zotero_item_to_project($1, $2, $3, $4, $5)`, [projectA.rows[0].id, 'user', 42, 'ABCD2345', null]), /permission denied for function/)
  await db.exec('RESET ROLE')

  const audit = await db.query(`SELECT action, count(*)::int AS count FROM public.audit_events WHERE action='project_zotero_item.linked' GROUP BY action`)
  assert.equal(audit.rows[0].count, 2, 'only newly created links append audit events')
  console.log('PASS: one project-to-Zotero mapping table stores identifiers and rationale only')
  console.log('PASS: authenticated users can read only their own links; direct writes and anon RPC are denied')
  console.log('PASS: RPC enforces auth.uid ownership, SECURITY DEFINER, empty search_path, and grants')
  console.log('PASS: item-key/type/ID/rationale validation and owner-scoped project FK')
  console.log('PASS: duplicate links are idempotent without duplicate audit events')
} finally {
  await db.close()
}
