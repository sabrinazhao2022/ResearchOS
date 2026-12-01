import { afterEach, describe, expect, it, vi } from 'vitest'
import { getZoteroItems } from './zoteroApi'

afterEach(() => vi.unstubAllGlobals())

describe('Zotero local library reader', () => {
  it('loads top-level bibliographic records and excludes attachments and notes', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([
      { key: 'ABCD2345', library: { type: 'user', id: 42 }, links: { alternate: { href: 'https://www.zotero.org/users/42/items/ABCD2345' }, enclosure: { href: 'file:///private/paper.pdf' } }, data: { itemType: 'journalArticle', title: 'Repair in talk', creators: [{ firstName: 'A', lastName: 'Author', creatorType: 'author' }], date: '2024', DOI: '10.1234/example', publicationTitle: 'Journal of Talk', tags: [] } },
      { key: 'EFGH2345', library: { type: 'user', id: 42 }, data: { itemType: 'attachment', title: 'PDF', creators: [], tags: [] } },
      { key: 'JKLM2345', library: { type: 'user', id: 42 }, data: { itemType: 'note', title: 'Private note', creators: [], tags: [] } },
    ]), { status: 200, headers: { 'Total-Results': '3' } }))
    vi.stubGlobal('fetch', fetchMock)

    const items = await getZoteroItems()

    expect(fetchMock).toHaveBeenCalledWith('/zotero-local/users/0/items/top?limit=100&start=0&format=json', expect.objectContaining({ headers: { 'Zotero-API-Version': '3' } }))
    expect(items).toEqual([{
      key: 'ABCD2345', libraryType: 'user', libraryId: 42,
      title: 'Repair in talk', creators: ['A Author'], year: '2024', doi: '10.1234/example',
      publication: 'Journal of Talk', tags: [],
      zoteroUrl: 'https://www.zotero.org/users/42/items/ABCD2345',
    }])
    expect(JSON.stringify(items)).not.toContain('file:///')
  })

  it('paginates through the full library without storing a duplicate copy', async () => {
    const page = (key: string) => [{ key, library: { type: 'user', id: 42 }, data: { itemType: 'book', title: key, creators: [], date: '', tags: [] } }]
    const firstPage = Array.from({ length: 100 }, (_, index) => page(`ABCD${String(index + 1000).slice(-4)}`)[0])
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(firstPage), { status: 200, headers: { 'Total-Results': '101' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify(page('EFGH2345')), { status: 200, headers: { 'Total-Results': '101' } }))
    vi.stubGlobal('fetch', fetchMock)

    const items = await getZoteroItems()

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/zotero-local/users/0/items/top?limit=100&start=0&format=json',
      '/zotero-local/users/0/items/top?limit=100&start=100&format=json',
    ])
    expect(items).toHaveLength(101)
    expect(items[100].key).toBe('EFGH2345')
  })

  it('reports when Zotero is not available', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(getZoteroItems()).rejects.toThrow(/无法连接 Zotero/)
  })

  it('reports a disabled local API without attempting writes', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('Forbidden', { status: 403 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(getZoteroItems()).rejects.toThrow(/请在 Zotero 设置中启用/)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
