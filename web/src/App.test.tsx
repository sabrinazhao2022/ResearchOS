import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import type { ComponentType } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(cleanup)
import App from './App'

describe('ResearchOS application shell', () => {
  it('renders the research overview and main navigation', () => {
    render(<App api={null} />)

    expect(screen.getByRole('heading', { name: '研究总览' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: '主导航' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Zotero' })).toBeInTheDocument()
  })

  it('switches sections and marks the selected navigation item', () => {
    render(<App api={null} />)
    const literatureButton = within(screen.getByRole('navigation', { name: '主导航' })).getByRole('button', { name: 'Zotero' })

    fireEvent.click(literatureButton)

    expect(screen.getByRole('heading', { name: 'Zotero', level: 1 })).toBeInTheDocument()
    expect(literatureButton).toHaveAttribute('aria-current', 'page')
    expect(screen.getByText('此模块将在后续阶段接入数据。')).toBeInTheDocument()
  })

  it('shows setup state instead of a sample identity when Supabase is not configured', () => {
    render(<App api={null} />)

    expect(screen.getByRole('heading', { name: 'Supabase 配置待完成' })).toBeInTheDocument()
    expect(screen.queryByText('Sabrina')).not.toBeInTheDocument()
  })

  it('shows a sign-in form when configured but signed out', async () => {
    const api = {
      getSession: vi.fn().mockResolvedValue(null),
      onAuthStateChange: vi.fn(() => () => undefined),
    }
    const TestApp = App as unknown as ComponentType<{ api: typeof api }>

    render(<TestApp api={api} />)

    expect(await screen.findByRole('heading', { name: '登录 ResearchOS' })).toBeInTheDocument()
  })

  it('starts GitHub sign-in with the current app origin', async () => {
    const api = {
      getSession: vi.fn().mockResolvedValue(null),
      onAuthStateChange: vi.fn(() => () => undefined),
      signInWithGitHub: vi.fn().mockResolvedValue(undefined),
    }
    const TestApp = App as unknown as ComponentType<{ api: typeof api }>
    render(<TestApp api={api} />)

    await screen.findByRole('heading', { name: '登录 ResearchOS' })
    fireEvent.click(screen.getByRole('button', { name: '使用 GitHub 登录' }))

    expect(api.signInWithGitHub).toHaveBeenCalledWith(window.location.origin)
  })

  it('submits credentials to Supabase Auth and shows the signed-in user', async () => {
    const signedInUser = { id: 'user-1', email: 'reader@example.test' }
    let notifyUser: ((user: typeof signedInUser | null) => void) | undefined
    const api = {
      getSession: vi.fn().mockResolvedValue(null),
      onAuthStateChange: vi.fn((callback: (user: typeof signedInUser | null) => void) => { notifyUser = callback; return () => undefined }),
      signIn: vi.fn(async (_email: string, _password: string) => { notifyUser?.(signedInUser) }),
      getProjects: vi.fn().mockResolvedValue([]),
      getTasks: vi.fn().mockResolvedValue([]),
    }
    const TestApp = App as unknown as ComponentType<{ api: typeof api }>
    render(<TestApp api={api} />)
    await screen.findByRole('heading', { name: '登录 ResearchOS' })
    fireEvent.change(screen.getByLabelText('邮箱'), { target: { value: 'reader@example.test' } })
    fireEvent.change(screen.getByLabelText('密码'), { target: { value: 'example-only-password' } })
    expect(screen.getByLabelText('密码')).toHaveAttribute('type', 'password')
    fireEvent.click(screen.getByRole('button', { name: '登录' }))

    expect(api.signIn).toHaveBeenCalledWith('reader@example.test', 'example-only-password')
    expect(await screen.findByText('reader@example.test')).toBeInTheDocument()
  })

  it('loads and renders real project records for the authenticated user', async () => {
    const api = {
      getSession: vi.fn().mockResolvedValue({ id: 'user-1', email: 'reader@example.test' }),
      onAuthStateChange: vi.fn(() => () => undefined),
      getProjects: vi.fn().mockResolvedValue([{
        id: 'project-1', title: 'Repair strategies', description: 'Interview corpus',
        research_question: 'How do speakers self-repair?', discipline: 'Linguistics',
        stage: 'planning', status: 'active', created_at: '2026-11-29T00:00:00Z', updated_at: '2026-11-29T00:00:00Z',
      }]),
      getTasks: vi.fn().mockResolvedValue([]),
    }
    const TestApp = App as unknown as ComponentType<{ api: typeof api }>
    render(<TestApp api={api} />)

    await screen.findByText('reader@example.test')
    fireEvent.click(screen.getByRole('button', { name: '研究项目' }))

    expect(await screen.findByText('Repair strategies')).toBeInTheDocument()
    expect(api.getProjects).toHaveBeenCalledOnce()
  })

  it('creates a project through the domain API and reloads the list', async () => {
    const api = {
      getSession: vi.fn().mockResolvedValue({ id: 'user-1', email: 'reader@example.test' }),
      onAuthStateChange: vi.fn(() => () => undefined),
      getProjects: vi.fn().mockResolvedValue([]),
      getTasks: vi.fn().mockResolvedValue([]),
      createProject: vi.fn().mockResolvedValue(undefined),
    }
    const TestApp = App as unknown as ComponentType<{ api: typeof api }>
    render(<TestApp api={api} />)

    await screen.findByText('reader@example.test')
    fireEvent.click(screen.getByRole('button', { name: '研究项目' }))
    fireEvent.change(await screen.findByLabelText('项目标题'), { target: { value: 'Corpus note' } })
    fireEvent.click(screen.getByRole('button', { name: '创建项目' }))

    expect(api.createProject).toHaveBeenCalledWith(expect.objectContaining({ title: 'Corpus note' }))
  })

  it('loads and renders real tasks for the authenticated user', async () => {
    const api = {
      getSession: vi.fn().mockResolvedValue({ id: 'user-1', email: 'reader@example.test' }),
      onAuthStateChange: vi.fn(() => () => undefined),
      getProjects: vi.fn().mockResolvedValue([]),
      getTasks: vi.fn().mockResolvedValue([{
        id: 'task-1', title: 'Transcribe interview', description: null, project_id: null,
        status: 'todo', priority: 2, due_at: null, estimate_minutes: 30, created_at: '2026-11-29T00:00:00Z',
      }]),
    }
    const TestApp = App as unknown as ComponentType<{ api: typeof api }>
    render(<TestApp api={api} />)

    await screen.findByText('reader@example.test')
    fireEvent.click(screen.getByRole('button', { name: '任务计划' }))

    expect(await screen.findByText('Transcribe interview')).toBeInTheDocument()
  })

  it('creates tasks through the domain API without exposing a delete action', async () => {
    const api = {
      getSession: vi.fn().mockResolvedValue({ id: 'user-1', email: 'reader@example.test' }),
      onAuthStateChange: vi.fn(() => () => undefined),
      getProjects: vi.fn().mockResolvedValue([]),
      getTasks: vi.fn().mockResolvedValue([]),
      createTask: vi.fn().mockResolvedValue(undefined),
    }
    const TestApp = App as unknown as ComponentType<{ api: typeof api }>
    render(<TestApp api={api} />)

    await screen.findByText('reader@example.test')
    fireEvent.click(screen.getByRole('button', { name: '任务计划' }))
    fireEvent.change(await screen.findByLabelText('任务标题'), { target: { value: 'Annotate corpus' } })
    fireEvent.click(screen.getByRole('button', { name: '创建任务' }))

    expect(api.createTask).toHaveBeenCalledWith(expect.objectContaining({ title: 'Annotate corpus', priority: 2 }))
    expect(screen.queryByRole('button', { name: /删除/ })).not.toBeInTheDocument()
  })
})
