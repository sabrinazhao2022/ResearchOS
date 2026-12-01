export type ZoteroItem = {
  key: string
  libraryType: 'user' | 'group'
  libraryId: number
  title: string
  creators: string[]
  year: string | null
  doi: string | null
  publication: string | null
  tags: string[]
  zoteroUrl: string | null
}

type RawItem = {
  key?: unknown
  library?: { type?: unknown; id?: unknown }
  links?: { alternate?: { href?: unknown } }
  data?: {
    itemType?: unknown
    title?: unknown
    creators?: Array<{ name?: unknown; firstName?: unknown; lastName?: unknown }>
    date?: unknown
    DOI?: unknown
    publicationTitle?: unknown
    conferenceName?: unknown
    bookTitle?: unknown
    tags?: Array<{ tag?: unknown }>
  }
}

const pageSize = 100
const endpoint = '/zotero-local/users/0/items/top'

function mapItem(raw: RawItem): ZoteroItem | null {
  const data = raw.data
  const libraryType = raw.library?.type
  const libraryId = Number(raw.library?.id)
  if (!data || typeof raw.key !== 'string' || !Number.isSafeInteger(libraryId) || libraryId <= 0) return null
  if (libraryType !== 'user' && libraryType !== 'group') return null
  if (data.itemType === 'attachment' || data.itemType === 'note' || typeof data.title !== 'string') return null
  const alternate = raw.links?.alternate?.href
  let zoteroUrl: string | null = null
  if (typeof alternate === 'string') {
    try {
      const parsed = new URL(alternate)
      if (parsed.protocol === 'https:' && parsed.hostname === 'www.zotero.org') zoteroUrl = parsed.href
    } catch { /* Ignore malformed external links. */ }
  }
  const creators = (data.creators ?? []).map((creator) => {
    if (typeof creator.name === 'string' && creator.name.trim()) return creator.name.trim()
    return [creator.firstName, creator.lastName].filter((part): part is string => typeof part === 'string' && Boolean(part.trim())).join(' ').trim()
  }).filter(Boolean)
  const date = typeof data.date === 'string' ? data.date : ''
  const yearMatch = date.match(/\b\d{4}\b/)
  const tags = (data.tags ?? []).map(({ tag }) => typeof tag === 'string' ? tag : '').filter(Boolean)
  const publication = [data.publicationTitle, data.conferenceName, data.bookTitle].find((value) => typeof value === 'string' && value.trim())
  return {
    key: raw.key,
    libraryType,
    libraryId,
    title: data.title,
    creators,
    year: yearMatch?.[0] ?? null,
    doi: typeof data.DOI === 'string' && data.DOI.trim() ? data.DOI.trim() : null,
    publication: typeof publication === 'string' ? publication : null,
    tags,
    zoteroUrl,
  }
}

export async function getZoteroItems(): Promise<ZoteroItem[]> {
  const items: ZoteroItem[] = []
  let start = 0
  let total: number | null = null
  try {
    do {
      const query = new URLSearchParams({ limit: String(pageSize), start: String(start), format: 'json' })
      const response = await fetch(`${endpoint}?${query}`, { headers: { 'Zotero-API-Version': '3' } })
      if (response.status === 403) throw new Error('请在 Zotero 设置中启用“允许本机其他应用与 Zotero 通信”。')
      if (!response.ok) throw new Error(`Zotero 本地 API 返回 HTTP ${response.status}。`)
      const page = await response.json() as RawItem[]
      if (!Array.isArray(page)) throw new Error('Zotero 返回的数据格式不正确。')
      const reportedTotal = Number(response.headers.get('Total-Results'))
      if (Number.isFinite(reportedTotal) && reportedTotal >= 0) total = reportedTotal
      items.push(...page.map(mapItem).filter((item): item is ZoteroItem => item !== null))
      start += page.length
      if (page.length < pageSize) break
    } while (total === null || start < total)
    return items
  } catch (error) {
    if (error instanceof Error && (error.message.startsWith('请在 Zotero') || error.message.startsWith('Zotero '))) throw error
    throw new Error('无法连接 Zotero 桌面端。请确认 Zotero 正在运行，并已启用本机 API。')
  }
}
