import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createResearchApi } from './researchApi'

describe('ResearchOS Supabase domain API', () => {
  it('creates projects only through the narrow project RPC', async () => {
    const client = {
      rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
      from: vi.fn(),
    }
    const api = createResearchApi(client as unknown as SupabaseClient)

    await api.createProject({
      title: 'Corpus study',
      description: 'A small study',
      researchQuestion: 'How do speakers repair?',
      discipline: 'Linguistics',
      stage: 'planning',
    })

    expect(client.rpc).toHaveBeenCalledWith('create_research_project', {
      p_title: 'Corpus study',
      p_description: 'A small study',
      p_research_question: 'How do speakers repair?',
      p_discipline: 'Linguistics',
      p_stage: 'planning',
    })
    expect(client.from).not.toHaveBeenCalled()
  })

  it('creates tasks only through the narrow task RPC', async () => {
    const client = {
      rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
      from: vi.fn(),
    }
    const api = createResearchApi(client as unknown as SupabaseClient)

    await api.createTask({
      title: 'Annotate sample',
      projectId: 'project-1',
      priority: 3,
    })

    expect(client.rpc).toHaveBeenCalledWith('create_task', {
      p_title: 'Annotate sample',
      p_project_id: 'project-1',
      p_parent_task_id: null,
      p_description: null,
      p_priority: 3,
      p_due_at: null,
      p_estimate_minutes: null,
    })
    expect(client.from).not.toHaveBeenCalled()
  })

  it('reads only the project-to-Zotero reference rows', async () => {
    const rows = [{ id: 'link-1', project_id: 'project-1', library_type: 'user', library_id: 42, item_key: 'ABCD2345', rationale: 'Key background' }]
    const order = vi.fn().mockResolvedValue({ data: rows, error: null })
    const select = vi.fn(() => ({ order }))
    const client = { from: vi.fn(() => ({ select })), rpc: vi.fn() }
    const api = createResearchApi(client as unknown as SupabaseClient)

    expect(await api.getZoteroProjectLinks()).toEqual(rows)
    expect(client.from).toHaveBeenCalledWith('project_zotero_links')
    expect(select).toHaveBeenCalledWith('id,project_id,library_type,library_id,item_key,rationale')
  })

  it('creates project references only through the narrow audited RPC', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null })
    const client = { from: vi.fn(), rpc }
    const api = createResearchApi(client as unknown as SupabaseClient)

    await api.linkZoteroItemToProject({ projectId: 'project-1', libraryType: 'user', libraryId: 42, itemKey: 'ABCD2345', rationale: 'Key background' })
    expect(rpc).toHaveBeenCalledWith('link_zotero_item_to_project', {
      p_project_id: 'project-1', p_library_type: 'user', p_library_id: 42,
      p_item_key: 'ABCD2345', p_rationale: 'Key background',
    })
    expect(client.from).not.toHaveBeenCalled()
  })

  it('starts GitHub OAuth with the requested redirect URL', async () => {
    const signInWithOAuth = vi.fn().mockResolvedValue({ data: { provider: 'github', url: 'https://github.com/login/oauth/authorize' }, error: null })
    const client = { auth: { signInWithOAuth } }
    const api = createResearchApi(client as unknown as SupabaseClient)
    await api.signInWithGitHub('http://localhost:5175')
    expect(signInWithOAuth).toHaveBeenCalledWith({ provider: 'github', options: { redirectTo: 'http://localhost:5175' } })
  })
})
