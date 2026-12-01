import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { getZoteroItems, type ZoteroItem } from './lib/zoteroApi'
import type { ResearchApi, ResearchProject, ZoteroProjectLink } from './lib/researchApi'
import './ZoteroPanel.css'

function ZoteroLinkEditor({ item, projects, disabled, onLink }: {
  item: ZoteroItem
  projects: ResearchProject[]
  disabled: boolean
  onLink: (projectId: string, item: ZoteroItem, rationale: string) => Promise<void>
}) {
  const [projectId, setProjectId] = useState('')
  const [rationale, setRationale] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!projectId || disabled || busy) return
    setBusy(true)
    void onLink(projectId, item, rationale).then(() => {
      setMessage('已关联到项目。')
      setProjectId('')
      setRationale('')
    }).catch((error: unknown) => setMessage(error instanceof Error ? error.message : '关联失败。')).finally(() => setBusy(false))
  }
  return <form className="zotero-link-form" onSubmit={submit}>
    <label htmlFor={`zotero-project-${item.key}`}>关联到 ResearchOS 项目</label>
    <select id={`zotero-project-${item.key}`} disabled={disabled || busy || projects.length === 0} onChange={(event) => setProjectId(event.target.value)} value={projectId}>
      <option value="">选择项目…</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}
    </select>
    <input aria-label={`关联理由：${item.title}`} disabled={disabled || busy || !projectId} maxLength={2000} onChange={(event) => setRationale(event.target.value)} placeholder="关联理由（可选）" value={rationale} />
    <button className="secondary-button" disabled={disabled || busy || !projectId} type="submit">{busy ? '正在关联…' : '关联'}</button>
    {message && <span role="status">{message}</span>}
  </form>
}

export default function ZoteroPanel({ api, projects }: { api: ResearchApi; projects: ResearchProject[] }) {
  const [items, setItems] = useState<ZoteroItem[]>([])
  const [links, setLinks] = useState<ZoteroProjectLink[]>([])
  const [linksState, setLinksState] = useState<'loading' | 'ready' | 'unavailable' | 'error'>('loading')
  const [linksError, setLinksError] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    let active = true
    void getZoteroItems().then((result) => {
      if (active) setItems(result)
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : '读取 Zotero 文库失败。')
    }).finally(() => {
      if (active) setLoading(false)
    })
    void api.getZoteroProjectLinks().then((result) => {
      if (!active) return
      setLinks(result)
      setLinksState('ready')
    }).catch((reason: unknown) => {
      if (!active) return
      const message = reason instanceof Error ? reason.message : String(reason)
      if (/project_zotero_links/i.test(message) && /schema cache|not found|could not find|does not exist/i.test(message)) {
        setLinksState('unavailable')
        setLinksError('项目关联表尚未部署；文献仍直接从 Zotero 读取，不会复制到 Supabase。')
      } else {
        setLinksState('error')
        setLinksError(message)
      }
    })
    return () => { active = false }
  }, [api, reloadToken])

  function refresh() {
    setLoading(true)
    setError('')
    setLinksState('loading')
    setLinksError('')
    setReloadToken((value) => value + 1)
  }

  async function linkItem(projectId: string, item: ZoteroItem, rationale: string) {
    await api.linkZoteroItemToProject({ projectId, libraryType: item.libraryType, libraryId: item.libraryId, itemKey: item.key, rationale: rationale.trim() || null })
    setLinks(await api.getZoteroProjectLinks())
  }

  const projectNames = new Map(projects.map((project) => [project.id, project.title]))

  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase()
    if (!term) return items
    return items.filter((item) => [item.title, item.creators.join(' '), item.doi ?? '', item.publication ?? '', item.tags.join(' ')]
      .join(' ').toLocaleLowerCase().includes(term))
  }, [items, query])

  return <section className="domain-panel zotero-panel" aria-label="Zotero 文献">
    <div className="panel-heading"><div><h2>我的 Zotero</h2><p>Zotero 是书目、标签、阅读状态与附件的唯一来源；ResearchOS 不复制或修改这些记录。</p></div><span>{loading ? '连接中…' : error ? '未连接' : `${items.length} 条记录`}</span></div>
    <div className="zotero-toolbar">
      <label htmlFor="zotero-search">搜索 Zotero</label>
      <input id="zotero-search" onChange={(event) => setQuery(event.target.value)} placeholder="标题、作者、DOI、标签" value={query} />
      <button className="secondary-button" disabled={loading} onClick={refresh} type="button">{loading ? '正在同步…' : '重新读取'}</button>
    </div>
    {linksState === 'unavailable' && <p className="zotero-link-notice" role="status">项目关联表尚未部署；文献仍直接从 Zotero 读取，不会复制到 Supabase。</p>}
    {linksState === 'error' && <p className="zotero-link-notice" role="alert">项目关联读取失败：{linksError}</p>}
    {error && <div className="zotero-message" role="alert"><strong>暂时无法读取 Zotero</strong><p>{error}</p><p>此连接只读，不会把 PDF、书目元数据或阅读状态写入 Supabase。</p><button className="secondary-button" onClick={refresh} type="button">重试</button></div>}
    {loading && <p className="inline-status" role="status">正在从本机 Zotero 读取书目元数据…</p>}
    {!loading && !error && filtered.length === 0 && <p className="empty-inline">{items.length ? '没有符合搜索条件的 Zotero 记录。' : 'Zotero 文库中没有可显示的书目记录。'}</p>}
    {!loading && !error && filtered.length > 0 && <div className="record-list">{filtered.map((item) => <article className="record-card zotero-record" key={`${item.libraryType}:${item.libraryId}:${item.key}`}>
      <div className="zotero-record-heading"><div><h3>{item.title}</h3><p>{item.creators.join('；') || '作者未记录'}{item.year ? ` · ${item.year}` : ''}</p></div><code title="Zotero item key">{item.key}</code></div>
      <div className="record-meta">{item.publication && <span>{item.publication}</span>}{item.doi && <span>DOI {item.doi}</span>}{item.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>
      {links.filter((link) => link.library_type === item.libraryType && link.library_id === item.libraryId && link.item_key === item.key).map((link) => <p className="zotero-project-link" key={link.id}>项目：{projectNames.get(link.project_id) ?? '关联项目'}{link.rationale ? ` · ${link.rationale}` : ''}</p>)}
      {linksState === 'ready' && <ZoteroLinkEditor disabled={loading} item={item} onLink={linkItem} projects={projects} />}
      {item.zoteroUrl && <a className="zotero-open" href={item.zoteroUrl} rel="noreferrer" target="_blank">在 Zotero 中打开</a>}
    </article>)}</div>}
    <p className="zotero-footnote">只读取顶层书目记录；附件与笔记留在 Zotero。搜索和显示仅在当前页面内存中处理。</p>
  </section>
}
