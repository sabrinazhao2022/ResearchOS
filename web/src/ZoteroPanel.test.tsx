import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ResearchApi, ResearchProject } from './lib/researchApi'
import { getZoteroItems, type ZoteroItem } from './lib/zoteroApi'
import ZoteroPanel from './ZoteroPanel'

vi.mock('./lib/zoteroApi', () => ({ getZoteroItems: vi.fn() }))
afterEach(cleanup)

const item: ZoteroItem = {
  key: 'ABCD2345', libraryType: 'user', libraryId: 42,
  title: 'Repair in talk', creators: ['A Author'], year: '2024', doi: '10.1234/example',
  publication: 'Journal of Talk', tags: ['repair'], zoteroUrl: 'https://www.zotero.org/users/42/items/ABCD2345',
}

const projects: ResearchProject[] = [{ id: 'project-1', title: 'Repair study' } as ResearchProject]
function makeApi(overrides: Record<string, unknown> = {}) {
  return { getZoteroProjectLinks: vi.fn().mockResolvedValue([]), linkZoteroItemToProject: vi.fn().mockResolvedValue(undefined), ...overrides } as unknown as ResearchApi
}

describe('ZoteroPanel', () => {
  it('shows Zotero records as read-only references without a duplicate-entry form', async () => {
    vi.mocked(getZoteroItems).mockResolvedValue([item])
    render(<ZoteroPanel api={makeApi()} projects={projects} />)

    expect(await screen.findByRole('heading', { name: 'Repair in talk' })).toBeInTheDocument()
    expect(screen.getByText(/Zotero 是书目/)).toBeInTheDocument()
    expect(screen.getByText('ABCD2345')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '在 Zotero 中打开' })).toHaveAttribute('href', item.zoteroUrl)
    expect(screen.queryByRole('button', { name: /添加|编辑|删除/ })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('文献标题')).not.toBeInTheDocument()
  })

  it('filters the live Zotero list without changing Zotero records', async () => {
    vi.mocked(getZoteroItems).mockResolvedValue([item, { ...item, key: 'EFGH2345', title: 'Conversation analysis', zoteroUrl: null }])
    render(<ZoteroPanel api={makeApi()} projects={projects} />)
    await screen.findByRole('heading', { name: 'Repair in talk' })

    fireEvent.change(screen.getByLabelText('搜索 Zotero'), { target: { value: 'conversation' } })

    expect(screen.getByRole('heading', { name: 'Conversation analysis' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Repair in talk' })).not.toBeInTheDocument()
    expect(getZoteroItems).toHaveBeenCalledOnce()
  })

  it('stores only a Zotero identifier and rationale when linking to a ResearchOS project', async () => {
    vi.mocked(getZoteroItems).mockResolvedValue([item])
    const api = makeApi({ getZoteroProjectLinks: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([
      { id: 'link-1', project_id: 'project-1', library_type: 'user', library_id: 42, item_key: 'ABCD2345', rationale: 'Key background' },
    ]) })
    render(<ZoteroPanel api={api} projects={projects} />)
    await screen.findByRole('heading', { name: 'Repair in talk' })
    fireEvent.change(await screen.findByLabelText('关联到 ResearchOS 项目'), { target: { value: 'project-1' } })
    fireEvent.change(screen.getByLabelText('关联理由：Repair in talk'), { target: { value: 'Key background' } })
    fireEvent.click(screen.getByRole('button', { name: '关联' }))
    expect(api.linkZoteroItemToProject).toHaveBeenCalledWith({ projectId: 'project-1', libraryType: 'user', libraryId: 42, itemKey: 'ABCD2345', rationale: 'Key background' })
    expect(await screen.findByText('项目：Repair study · Key background')).toBeInTheDocument()
  })

  it('keeps project linking unavailable when the reference-only schema is not deployed', async () => {
    vi.mocked(getZoteroItems).mockResolvedValue([item])
    const api = makeApi({ getZoteroProjectLinks: vi.fn().mockRejectedValue(new Error("Could not find table 'project_zotero_links' in schema cache")) })
    render(<ZoteroPanel api={api} projects={projects} />)
    expect(await screen.findByText(/项目关联表尚未部署/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '关联' })).not.toBeInTheDocument()
  })

  it('explains how to connect when the local Zotero API is unavailable', async () => {
    vi.mocked(getZoteroItems).mockRejectedValue(new Error('无法连接 Zotero 桌面端。请确认 Zotero 正在运行，并已启用本机 API。'))
    render(<ZoteroPanel api={makeApi()} projects={projects} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('无法连接 Zotero 桌面端')
  })
})
