import type { SupabaseClient, User } from '@supabase/supabase-js'
import { supabaseClient } from './supabase'

export type AuthUser = Pick<User, 'id' | 'email'>

export type ResearchProject = {
  id: string
  title: string
  description: string | null
  research_question: string | null
  discipline: string | null
  stage: string | null
  status: string
  created_at: string
  updated_at: string
}

export type ResearchTask = {
  id: string
  title: string
  description: string | null
  project_id: string | null
  status: string
  priority: number
  due_at: string | null
  estimate_minutes: number | null
  created_at: string
}

export type CreateProjectInput = {
  title: string
  description?: string | null
  researchQuestion?: string | null
  discipline?: string | null
  stage?: string | null
}

export type CreateTaskInput = {
  title: string
  projectId?: string | null
  description?: string | null
  priority: number
}

export type ZoteroProjectLink = {
  id: string
  project_id: string
  library_type: 'user' | 'group'
  library_id: number
  item_key: string
  rationale: string | null
}

export type LinkZoteroItemInput = {
  projectId: string
  libraryType: 'user' | 'group'
  libraryId: number
  itemKey: string
  rationale?: string | null
}

export interface ResearchApi {
  getSession(): Promise<AuthUser | null>
  onAuthStateChange(callback: (user: AuthUser | null) => void): () => void
  signIn(email: string, password: string): Promise<void>
  signInWithGitHub(redirectTo: string): Promise<void>
  signUp(email: string, password: string): Promise<{ confirmationRequired: boolean }>
  signOut(): Promise<void>
  getProjects(): Promise<ResearchProject[]>
  getTasks(): Promise<ResearchTask[]>
  getZoteroProjectLinks(): Promise<ZoteroProjectLink[]>
  linkZoteroItemToProject(input: LinkZoteroItemInput): Promise<void>
  createProject(input: CreateProjectInput): Promise<void>
  createTask(input: CreateTaskInput): Promise<void>
}

function throwIfError(error: { message: string } | null): void {
  if (error) throw new Error(error.message)
}

export function createResearchApi(client: SupabaseClient): ResearchApi {
  return {
    async getSession() {
      const { data, error } = await client.auth.getSession()
      throwIfError(error)
      return data.session?.user ?? null
    },

    onAuthStateChange(callback) {
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        callback(session?.user ?? null)
      })
      return () => data.subscription.unsubscribe()
    },

    async signIn(email, password) {
      const { error } = await client.auth.signInWithPassword({ email, password })
      throwIfError(error)
    },

    async signInWithGitHub(redirectTo) {
      const { error } = await client.auth.signInWithOAuth({
        provider: 'github',
        options: { redirectTo },
      })
      throwIfError(error)
    },

    async signUp(email, password) {
      const { data, error } = await client.auth.signUp({ email, password })
      throwIfError(error)
      return { confirmationRequired: !data.session }
    },

    async signOut() {
      const { error } = await client.auth.signOut()
      throwIfError(error)
    },

    async getProjects() {
      const { data, error } = await client
        .from('research_projects')
        .select('id,title,description,research_question,discipline,stage,status,created_at,updated_at')
        .order('updated_at', { ascending: false })
      throwIfError(error)
      return (data ?? []) as ResearchProject[]
    },

    async getTasks() {
      const { data, error } = await client
        .from('tasks')
        .select('id,title,description,project_id,status,priority,due_at,estimate_minutes,created_at')
        .order('created_at', { ascending: false })
      throwIfError(error)
      return (data ?? []) as ResearchTask[]
    },

    async getZoteroProjectLinks() {
      const { data, error } = await client
        .from('project_zotero_links')
        .select('id,project_id,library_type,library_id,item_key,rationale')
        .order('created_at', { ascending: false })
      throwIfError(error)
      return (data ?? []) as ZoteroProjectLink[]
    },

    async linkZoteroItemToProject(input) {
      const { error } = await client.rpc('link_zotero_item_to_project', {
        p_project_id: input.projectId,
        p_library_type: input.libraryType,
        p_library_id: input.libraryId,
        p_item_key: input.itemKey,
        p_rationale: input.rationale?.trim() || null,
      })
      throwIfError(error)
    },

    async createProject(input) {
      const { error } = await client.rpc('create_research_project', {
        p_title: input.title,
        p_description: input.description ?? null,
        p_research_question: input.researchQuestion ?? null,
        p_discipline: input.discipline ?? null,
        p_stage: input.stage ?? null,
      })
      throwIfError(error)
    },

    async createTask(input) {
      const { error } = await client.rpc('create_task', {
        p_title: input.title,
        p_project_id: input.projectId ?? null,
        p_parent_task_id: null,
        p_description: input.description ?? null,
        p_priority: input.priority,
        p_due_at: null,
        p_estimate_minutes: null,
      })
      throwIfError(error)
    },
  }
}

export const researchApi: ResearchApi | null = supabaseClient ? createResearchApi(supabaseClient) : null
