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
    CREATE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE
      AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  `)
  await db.exec(load('../supabase/migrations/0002_research_core.sql'))
  await db.exec(load('../supabase/migrations/0003_domain_write_api.sql'))
  await db.exec(load('../supabase/migrations/0004_literature_core.sql'))

  const result = await db.query(`
    SELECT count(*)::int AS count
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN ('literature_items', 'project_literature')
  `)
  assert.equal(result.rows[0].count, 2, 'literature tables should exist after the new migration')

  const functionSecurity = await db.query(`
    SELECT p.proname, p.prosecdef, p.proconfig,
      has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute,
      has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('create_literature_item', 'set_literature_reading_status')
    ORDER BY p.proname
  `)
  assert.equal(functionSecurity.rows.length, 2)
  for (const fn of functionSecurity.rows) {
    assert.equal(fn.prosecdef, true, `${fn.proname} should be SECURITY DEFINER`)
    assert((fn.proconfig ?? []).some((setting) => /^search_path=(?:""|)$/.test(setting)), `${fn.proname} should lock search_path to empty`)
    assert.equal(fn.authenticated_can_execute, true, `${fn.proname} should be callable by authenticated`)
    assert.equal(fn.anon_can_execute, false, `${fn.proname} should not be callable by anon`)
  }

  const tableGrants = await db.query(`
    SELECT c.relname,
      has_table_privilege('authenticated', c.oid, 'SELECT') AS can_select,
      has_table_privilege('authenticated', c.oid, 'INSERT') AS can_insert,
      has_table_privilege('authenticated', c.oid, 'UPDATE') AS can_update,
      has_table_privilege('authenticated', c.oid, 'DELETE') AS can_delete
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname IN ('literature_items', 'project_literature')
  `)
  assert.equal(tableGrants.rows.length, 2)
  for (const table of tableGrants.rows) {
    assert.equal(table.can_select, true, `${table.relname} should be readable by authenticated`)
    assert.equal(table.can_insert, false, `${table.relname} should reject direct INSERT`)
    assert.equal(table.can_update, false, `${table.relname} should reject direct UPDATE`)
    assert.equal(table.can_delete, false, `${table.relname} should reject direct DELETE`)
  }

  const createItemSql = `
    SELECT * FROM public.create_literature_item(
      $1, $2::jsonb, $3, $4, $5, $6, $7, $8, $9, $10, $11
    )
  `
  const addItem = (options = {}) => {
    const values = {
      title: 'A Study of Repair', authors: ['A. Author', 'B. Author'], year: 2024,
      doi: null, venue: null, publisher: null, sourceType: 'journal_article',
      externalId: null, status: 'unread', projectId: null, rationale: null,
      ...options,
    }
    return db.query(createItemSql, [
      values.title, JSON.stringify(values.authors), values.year, values.doi,
      values.venue, values.publisher, values.sourceType, values.externalId,
      values.status, values.projectId, values.rationale,
    ])
  }

  await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = '${userA}';`)
  const project = await db.query(
    `SELECT * FROM public.create_research_project($1)`,
    ['Literature test project'],
  )
  const literature = await addItem({
    authors: ['A. Author', 'B. Author'],
    year: 2024,
    doi: 'https://doi.org/10.1234/ABC',
    venue: 'Journal of Research',
    projectId: project.rows[0].id,
    rationale: 'Relevant to the project question',
  })
  const item = literature.rows[0]
  assert.equal(item.owner_id, userA)
  assert.equal(item.doi, '10.1234/abc')
  assert.deepEqual(item.authors, ['A. Author', 'B. Author'])
  const link = await db.query(
    `SELECT project_id, literature_item_id, rationale FROM public.project_literature WHERE literature_item_id = $1`,
    [item.id],
  )
  assert.equal(link.rows.length, 1)
  assert.equal(link.rows[0].project_id, project.rows[0].id)

  await assert.rejects(
    addItem({ title: 'Duplicate DOI', doi: 'doi:10.1234/abc' }),
    /duplicate key|unique constraint/i,
  )
  await assert.rejects(addItem({ authors: {} }), /Authors must be a JSON array/)
  await assert.rejects(addItem({ authors: ['valid', 9] }), /Authors must contain strings only/)
  await assert.rejects(addItem({ status: 'unknown' }), /Unsupported reading status/)
  await assert.rejects(addItem({ year: 999 }), /Year must be between 1000 and 9999/)

  await db.query(`SELECT public.set_literature_reading_status($1, $2)`, [item.id, 'reading'])
  const updated = await db.query(`SELECT reading_status FROM public.literature_items WHERE id = $1`, [item.id])
  assert.equal(updated.rows[0].reading_status, 'reading')
  const literatureAudit = await db.query(
    `SELECT action, target_ref, details FROM public.audit_events WHERE action LIKE 'literature_item.%' ORDER BY action`,
  )
  assert.equal(literatureAudit.rows.length, 2)
  assert(literatureAudit.rows.some((row) => row.action === 'literature_item.created' && row.target_ref === item.id))
  assert(literatureAudit.rows.some((row) => row.action === 'literature_item.reading_status_changed'))
  assert(literatureAudit.rows.every((row) => !JSON.stringify(row.details).includes('A Study of Repair')))

  await assert.rejects(
    db.exec(`INSERT INTO public.literature_items (owner_id, title) VALUES ('${userA}', 'bypass')`),
    /permission denied/,
  )
  await assert.rejects(
    db.exec(`UPDATE public.literature_items SET title = 'bypass' WHERE id = '${item.id}'`),
    /permission denied/,
  )
  await assert.rejects(
    db.exec(`DELETE FROM public.literature_items WHERE id = '${item.id}'`),
    /permission denied/,
  )
  await db.exec('RESET ROLE')

  await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub = '${userB}';`)
  const hidden = await db.query(`SELECT id FROM public.literature_items WHERE id = $1`, [item.id])
  assert.equal(hidden.rows.length, 0)
  const hiddenLink = await db.query(`SELECT project_id FROM public.project_literature WHERE literature_item_id = $1`, [item.id])
  assert.equal(hiddenLink.rows.length, 0)
  await assert.rejects(
    db.query(`SELECT public.set_literature_reading_status($1, $2)`, [item.id, 'read']),
    /Literature item not found/,
  )
  const beforeCrossOwner = await db.query(`SELECT count(*)::int AS count FROM public.literature_items WHERE owner_id = $1`, [userB])
  await assert.rejects(
    addItem({ title: 'Cross-owner link', projectId: project.rows[0].id }),
    /violates foreign key constraint/,
  )
  const afterCrossOwner = await db.query(`SELECT count(*)::int AS count FROM public.literature_items WHERE owner_id = $1`, [userB])
  assert.equal(afterCrossOwner.rows[0].count, beforeCrossOwner.rows[0].count)
  const sameDoiOtherOwner = await addItem({ title: 'Other owner DOI', doi: '10.1234/abc' })
  assert.equal(sameDoiOtherOwner.rows[0].owner_id, userB)
  await db.exec('RESET ROLE')

  await db.exec(`SET ROLE authenticated; RESET request.jwt.claim.sub;`)
  await assert.rejects(addItem({ title: 'Unauthenticated' }), /Authenticated user required/)
  await db.exec('RESET ROLE')
  await db.exec('SET ROLE anon')
  await assert.rejects(addItem({ title: 'Anonymous' }), /permission denied for function/)
  await db.exec('RESET ROLE')

  console.log('PASS: literature records derive owner from auth.uid()')
  console.log('PASS: RPCs use SECURITY DEFINER, empty search_path and authenticated-only execution')
  console.log('PASS: authenticated table privileges are read-only; all direct mutations are denied')
  console.log('PASS: DOI normalization and owner-scoped uniqueness')
  console.log('PASS: optional project links enforce same-owner foreign keys')
  console.log('PASS: RLS hides another owner\'s literature and link')
  console.log('PASS: create and reading-status changes append audit events')
  console.log('PASS: direct INSERT/UPDATE/DELETE and unauthenticated calls are denied')
  console.log('PASS: invalid authors, status, year, duplicate DOI and cross-owner links are rejected')
} finally {
  await db.close()
}
