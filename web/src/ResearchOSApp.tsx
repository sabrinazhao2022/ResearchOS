import { useEffect, useState, type FormEvent } from 'react'
import { BookOpen, CalendarDays, CheckSquare, FlaskConical, FolderKanban, LayoutDashboard, NotebookPen, Settings } from 'lucide-react'
import { researchApi, type AuthUser, type CreateProjectInput, type CreateTaskInput, type ResearchApi, type ResearchProject, type ResearchTask } from './lib/researchApi'
import ZoteroPanel from './ZoteroPanel'
import './App.css'
import './ResearchOSApp.css'

type Section = { id: string; label: string; icon: typeof LayoutDashboard }
const sections: Section[] = [
  { id: 'overview', label: '研究总览', icon: LayoutDashboard },
  { id: 'projects', label: '研究项目', icon: FolderKanban },
  { id: 'tasks', label: '任务计划', icon: CheckSquare },
  { id: 'zotero', label: 'Zotero', icon: BookOpen },
  { id: 'knowledge', label: '知识笔记', icon: NotebookPen },
  { id: 'calendar', label: '日历', icon: CalendarDays },
  { id: 'corpus', label: '语料实验室', icon: FlaskConical },
]
type AppProps = { api?: ResearchApi | null }
type AuthStatus = 'checking' | 'signed-out' | 'signed-in'

type ProjectPanelProps = {
  projects: ResearchProject[]
  loading: boolean
  error: string
  submitting: boolean
  onCreate: (input: CreateProjectInput) => Promise<void>
}

function ProjectPanel({ projects, loading, error, submitting, onCreate }: ProjectPanelProps) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [question, setQuestion] = useState('')
  const [discipline, setDiscipline] = useState('')
  const [stage, setStage] = useState('')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void onCreate({ title: title.trim(), description: description.trim() || null, researchQuestion: question.trim() || null, discipline: discipline.trim() || null, stage: stage.trim() || null }).then(() => {
      setTitle(''); setDescription(''); setQuestion(''); setDiscipline(''); setStage('')
    }).catch(() => undefined)
  }
  return <section className="domain-panel" aria-label="研究项目">
    <div className="panel-heading"><div><h2>研究项目</h2><p>仅显示当前登录账户拥有的项目。</p></div><span>{loading ? '读取中…' : `${projects.length} 个项目`}</span></div>
    <form className="domain-form" onSubmit={submit}>
      <h3>创建项目</h3>
      <label htmlFor="project-title">项目标题</label><input id="project-title" maxLength={300} onChange={(event) => setTitle(event.target.value)} required value={title} />
      <label htmlFor="project-description">项目说明</label><textarea id="project-description" maxLength={10000} onChange={(event) => setDescription(event.target.value)} rows={3} value={description} />
      <label htmlFor="project-question">研究问题</label><textarea id="project-question" maxLength={4000} onChange={(event) => setQuestion(event.target.value)} rows={2} value={question} />
      <div className="form-grid"><div><label htmlFor="project-discipline">学科</label><input id="project-discipline" onChange={(event) => setDiscipline(event.target.value)} value={discipline} /></div><div><label htmlFor="project-stage">阶段</label><input id="project-stage" onChange={(event) => setStage(event.target.value)} value={stage} /></div></div>
      <button className="primary-button" disabled={submitting || !title.trim()} type="submit">{submitting ? '正在创建…' : '创建项目'}</button>
    </form>
    {error && <p className="form-error" role="alert">{error}</p>}
    {loading ? <p className="inline-status" role="status">正在读取项目…</p> : projects.length === 0 ? <p className="empty-inline">当前账户还没有项目。</p> : <div className="record-list">{projects.map((project) => <article className="record-card" key={project.id}><div className="record-title-row"><h3>{project.title}</h3><span className="record-status">{project.status}</span></div>{project.description && <p>{project.description}</p>}{project.research_question && <p className="record-question">研究问题：{project.research_question}</p>}<div className="record-meta">{project.discipline && <span>{project.discipline}</span>}{project.stage && <span>{project.stage}</span>}</div></article>)}</div>}
  </section>
}

function TaskPanel({ tasks, projects, loading, error, submitting, onCreate }: { tasks: ResearchTask[]; projects: ResearchProject[]; loading: boolean; error: string; submitting: boolean; onCreate: (input: CreateTaskInput) => Promise<void> }) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [projectId, setProjectId] = useState('')
  const [priority, setPriority] = useState('2')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void onCreate({ title: title.trim(), projectId: projectId || null, description: description.trim() || null, priority: Number(priority) }).then(() => { setTitle(''); setDescription(''); setProjectId(''); setPriority('2') }).catch(() => undefined)
  }
  const statuses: Record<string, string> = { todo: '待开始', in_progress: '进行中', blocked: '受阻', done: '已完成', cancelled: '已取消' }
  const projectNames = new Map(projects.map((project) => [project.id, project.title]))
  return <section className="domain-panel" aria-label="任务计划">
    <div className="panel-heading"><div><h2>任务计划</h2><p>仅显示当前登录账户拥有的任务。</p></div><span>{loading ? '读取中…' : `${tasks.length} 个任务`}</span></div>
    <form className="domain-form" onSubmit={submit}>
      <h3>创建任务</h3>
      <label htmlFor="task-title">任务标题</label><input id="task-title" maxLength={300} onChange={(event) => setTitle(event.target.value)} required value={title} />
      <label htmlFor="task-description">任务说明</label><textarea id="task-description" maxLength={10000} onChange={(event) => setDescription(event.target.value)} rows={2} value={description} />
      <div className="form-grid"><div><label htmlFor="task-project">所属项目（可选）</label><select id="task-project" onChange={(event) => setProjectId(event.target.value)} value={projectId}><option value="">不关联项目</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}</select></div><div><label htmlFor="task-priority">优先级</label><select id="task-priority" onChange={(event) => setPriority(event.target.value)} value={priority}><option value="1">1 — 最高</option><option value="2">2 — 普通</option><option value="3">3 — 较低</option><option value="4">4 — 最低</option></select></div></div>
      <button className="primary-button" disabled={submitting || !title.trim()} type="submit">{submitting ? '正在创建…' : '创建任务'}</button>
    </form>
    {error && <p className="form-error" role="alert">{error}</p>}
    {loading ? <p className="inline-status" role="status">正在读取任务…</p> : tasks.length === 0 ? <p className="empty-inline">当前账户还没有任务。</p> : <div className="record-list">{tasks.map((task) => <article className="record-card task-card" key={task.id}><div className="record-title-row"><h3>{task.title}</h3><span className="record-status">{statuses[task.status] ?? task.status}</span></div>{task.description && <p>{task.description}</p>}<div className="record-meta">{task.project_id && <span>{projectNames.get(task.project_id) ?? '关联项目'}</span>}<span>优先级 {task.priority}</span>{task.estimate_minutes !== null && <span>{task.estimate_minutes} 分钟</span>}</div></article>)}</div>}
  </section>
}

function App({ api = researchApi }: AppProps = {}) {
  const [activeId, setActiveId] = useState('overview')
  const [user, setUser] = useState<AuthUser | null>(null)
  const [authStatus, setAuthStatus] = useState<AuthStatus>(api ? 'checking' : 'signed-out')
  const [authMode, setAuthMode] = useState<'sign-in' | 'sign-up'>('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')
  const [authMessage, setAuthMessage] = useState('')
  const [projects, setProjects] = useState<ResearchProject[]>([])
  const [tasks, setTasks] = useState<ResearchTask[]>([])
  const [dataLoading, setDataLoading] = useState(false)
  const [dataError, setDataError] = useState('')
  const [reloadToken, setReloadToken] = useState(0)
  const [projectSubmitting, setProjectSubmitting] = useState(false)
  const [taskSubmitting, setTaskSubmitting] = useState(false)
  const activeSection = sections.find((section) => section.id === activeId) ?? sections[0]

  useEffect(() => {
    if (!api) return
    let active = true
    let receivedAuthEvent = false
    const unsubscribe = api.onAuthStateChange((nextUser) => {
      if (!active) return
      receivedAuthEvent = true
      setUser(nextUser)
      setAuthStatus(nextUser ? 'signed-in' : 'signed-out')
      if (!nextUser) { setProjects([]); setTasks([]); setDataError('') }
    })
    void api.getSession().then((sessionUser) => {
      if (!active || receivedAuthEvent) return
      setUser(sessionUser)
      setAuthStatus(sessionUser ? 'signed-in' : 'signed-out')
    }).catch((error: unknown) => {
      if (!active || receivedAuthEvent) return
      setAuthError(error instanceof Error ? error.message : '无法读取登录状态。')
      setAuthStatus('signed-out')
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [api])

  const userId = user?.id
  useEffect(() => {
    if (!api || !userId || authStatus !== 'signed-in') return
    let active = true
    void Promise.resolve().then(() => {
      if (!active) return null
      setDataLoading(true)
      setDataError('')
      return Promise.all([api.getProjects(), api.getTasks()])
    }).then((result) => {
      if (!active || !result) return
      const [nextProjects, nextTasks] = result
      setProjects(nextProjects)
      setTasks(nextTasks)
    }).catch((error: unknown) => {
      if (active) setDataError(error instanceof Error ? error.message : '读取研究数据失败。')
    }).finally(() => {
      if (active) setDataLoading(false)
    })
    return () => { active = false }
  }, [api, userId, authStatus, reloadToken])

  async function handleAuthSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!api) return
    setAuthBusy(true)
    setAuthError('')
    setAuthMessage('')
    try {
      if (authMode === 'sign-in') {
        await api.signIn(email.trim(), password)
        setAuthMessage('登录请求已提交。')
      } else {
        const result = await api.signUp(email.trim(), password)
        setAuthMessage(result.confirmationRequired ? '注册请求已提交，请按邮件提示完成验证。' : '账户已创建并登录。')
      }
      setPassword('')
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : '认证失败，请检查输入后重试。')
    } finally {
      setAuthBusy(false)
    }
  }

  async function handleGitHubSignIn() {
    if (!api) return
    setAuthBusy(true)
    setAuthError('')
    setAuthMessage('')
    try {
      await api.signInWithGitHub(window.location.origin)
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'GitHub 登录启动失败。')
    } finally {
      setAuthBusy(false)
    }
  }

  async function handleSignOut() {
    if (!api) return
    setAuthError('')
    try {
      await api.signOut()
      setUser(null)
      setAuthStatus('signed-out')
      setProjects([])
      setTasks([])
      setDataError('')
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : '退出登录失败。')
    }
  }

  async function handleCreateProject(input: CreateProjectInput) {
    if (!api) return
    setProjectSubmitting(true)
    setDataError('')
    try {
      await api.createProject(input)
      setReloadToken((value) => value + 1)
    } catch (error) {
      const message = error instanceof Error ? error.message : '创建项目失败。'
      setDataError(message)
      throw new Error(message)
    } finally {
      setProjectSubmitting(false)
    }
  }

  async function handleCreateTask(input: CreateTaskInput) {
    if (!api) return
    setTaskSubmitting(true)
    setDataError('')
    try {
      await api.createTask(input)
      setReloadToken((value) => value + 1)
    } catch (error) {
      const message = error instanceof Error ? error.message : '创建任务失败。'
      setDataError(message)
      throw new Error(message)
    } finally {
      setTaskSubmitting(false)
    }
  }

  function handleNavigate(nextId: string) {
    setActiveId(nextId)
  }

  const configured = Boolean(api)
  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#overview" onClick={() => setActiveId('overview')}><span className="brand-mark" aria-hidden="true">R</span><span><strong>ResearchOS</strong><small>个人科研工作台</small></span></a>
      <div className="nav-caption">工作空间</div>
      <nav aria-label="主导航">{sections.map(({ id, label, icon: Icon }) => <button aria-current={activeId === id ? 'page' : undefined} className={`nav-item${activeId === id ? ' active' : ''}`} key={id} onClick={() => handleNavigate(id)} type="button"><Icon aria-hidden="true" size={18} strokeWidth={1.8} /><span>{label}</span></button>)}</nav>
      <div className="sidebar-bottom"><button className="nav-item" type="button" onClick={() => setActiveId('settings')}><Settings aria-hidden="true" size={18} /><span>设置</span></button><div className="profile"><span className="avatar">{user?.email?.slice(0, 1).toUpperCase() ?? 'R'}</span><span><strong>{user?.email ?? (configured ? '尚未登录' : '未连接 Supabase')}</strong><small>{user ? '已登录' : (configured ? '等待账户登录' : '需要公开客户端配置')}</small></span></div></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><div className="breadcrumb">ResearchOS <span>/</span> {activeSection.label}</div><div className="topbar-actions"><div className="topbar-note"><span className={`status-dot ${user ? 'connected' : configured ? 'waiting' : 'disconnected'}`} />{user ? '已连接 Supabase' : (configured ? '等待登录' : 'Supabase 未连接')}</div>{user && <button className="text-button" onClick={() => void handleSignOut()} type="button">退出登录</button>}</div></header>
      <section className="page-content" aria-labelledby="page-title">
        <div className="page-heading"><div><p className="eyebrow">RESEARCH WORKSPACE</p><h1 id="page-title">{activeId === 'overview' ? '研究总览' : activeSection.label}</h1><p className="page-subtitle">让研究问题、文献与下一步行动保持清晰。</p></div><span className="date-chip">个人研究空间</span></div>
        {!api && <section className="connection-setup" role="status"><h2>Supabase 配置待完成</h2><p>请在本地 `.env.local` 中设置项目 URL 与公开的 anon/publishable key，然后重启开发服务器。不要放入 service_role key。</p><code>VITE_SUPABASE_URL<br />VITE_SUPABASE_PUBLISHABLE_KEY</code></section>}
        {api && authStatus === 'checking' && <p className="inline-status" role="status">正在检查登录状态…</p>}
        {api && authStatus === 'signed-out' && <section className="auth-card" aria-labelledby="auth-heading">
          <p className="eyebrow">SUPABASE AUTH</p>
          <h2 id="auth-heading">{authMode === 'sign-in' ? '登录 ResearchOS' : '创建账户'}</h2>
          <p className="auth-intro">使用你的 ResearchOS 账户继续。密码只提交给 Supabase Auth，不会写入本地日志。</p>
          <form aria-label={authMode === 'sign-in' ? '账户登录' : '账户注册'} onSubmit={(event) => void handleAuthSubmit(event)}>
            <label htmlFor="auth-email">邮箱</label>
            <input autoComplete="email" id="auth-email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
            <label htmlFor="auth-password">密码</label>
            <input autoComplete={authMode === 'sign-in' ? 'current-password' : 'new-password'} id="auth-password" onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
            <button className="primary-button" disabled={authBusy} type="submit">{authBusy ? '请稍候…' : (authMode === 'sign-in' ? '登录' : '注册')}</button>
          </form>
          <button className="oauth-button" disabled={authBusy} onClick={() => void handleGitHubSignIn()} type="button">{authBusy ? '正在跳转…' : '使用 GitHub 登录'}</button>
          {authError && <p className="form-error" role="alert">{authError}</p>}
          {authMessage && <p className="form-message" role="status">{authMessage}</p>}
          <button className="text-button auth-switch" onClick={() => { setAuthMode(authMode === 'sign-in' ? 'sign-up' : 'sign-in'); setAuthError(''); setAuthMessage('') }} type="button">{authMode === 'sign-in' ? '还没有账户？注册' : '已有账户？返回登录'}</button>
        </section>}
        {api && authStatus === 'signed-in' && activeId === 'overview' && <>
          <section className="welcome-strip" aria-label="工作区说明"><div><span className="welcome-kicker">从一个问题开始</span><h2>把研究过程，整理成可持续的系统。</h2><p>项目和任务数据将在对应模块中显示。</p></div><div className="welcome-symbol" aria-hidden="true">R<span>O</span></div></section>
          <div className="section-title-row"><h2>研究空间</h2><span>模块状态</span></div>
          <div className="module-list">{sections.slice(1).map(({ id, label, icon: Icon }) => { const ready = id === 'projects' || id === 'tasks'; const zotero = id === 'zotero'; const detail = ready ? '读取与创建已接入真实数据' : zotero ? '读取本机 Zotero 文库（只读）' : '后续阶段接入数据与工作流'; const state = ready ? '已接入' : zotero ? '本地只读' : '待接入'; return <button className="module-row" key={id} onClick={() => handleNavigate(id)} type="button"><span className="module-icon"><Icon aria-hidden="true" size={19} /></span><span className="module-copy"><strong>{label}</strong><small>{detail}</small></span><span className={`module-state${ready ? ' ready' : ''}`}>{state}</span><span className="row-arrow" aria-hidden="true">↗</span></button> })}</div>
        </>}
        {api && authStatus === 'signed-in' && activeId === 'projects' && <ProjectPanel projects={projects} loading={dataLoading} error={dataError} submitting={projectSubmitting} onCreate={handleCreateProject} />}
        {api && authStatus === 'signed-in' && activeId === 'tasks' && <TaskPanel tasks={tasks} projects={projects} loading={dataLoading} error={dataError} submitting={taskSubmitting} onCreate={handleCreateTask} />}
        {api && authStatus === 'signed-in' && activeId === 'zotero' && <ZoteroPanel api={api} projects={projects} />}
        {api && authStatus === 'signed-in' && !['overview', 'projects', 'tasks', 'zotero'].includes(activeId) && <div className="empty-state"><span className="empty-icon"><activeSection.icon aria-hidden="true" size={22} /></span><h2>{activeSection.label}</h2><p>此模块将在后续阶段接入数据。</p><button className="text-button" onClick={() => setActiveId('overview')} type="button">返回研究总览</button></div>}
        {!api && activeId === 'overview' && <>
          <section className="welcome-strip" aria-label="工作区说明"><div><span className="welcome-kicker">从一个问题开始</span><h2>把研究过程，整理成可持续的系统。</h2><p>项目、阅读与研究日志将在后续阶段逐步接入。</p></div><div className="welcome-symbol" aria-hidden="true">R<span>O</span></div></section>
          <div className="section-title-row"><h2>研究空间</h2><span>模块状态</span></div>
          <div className="module-list">{sections.slice(1).map(({ id, label, icon: Icon }) => <button className="module-row" key={id} onClick={() => handleNavigate(id)} type="button"><span className="module-icon"><Icon aria-hidden="true" size={19} /></span><span className="module-copy"><strong>{label}</strong><small>后续阶段接入数据与工作流</small></span><span className="module-state">待接入</span><span className="row-arrow" aria-hidden="true">↗</span></button>)}</div>
          <p className="data-note">当前为应用基础框架。页面不展示模拟科研数据，也尚未连接 Supabase。</p>
        </>}
        {!api && activeId !== 'overview' && <div className="empty-state"><span className="empty-icon"><activeSection.icon aria-hidden="true" size={22} /></span><h2>{activeSection.label}</h2><p>此模块将在后续阶段接入数据。</p><button className="text-button" onClick={() => setActiveId('overview')} type="button">返回研究总览</button></div>}
        {authError && authStatus !== 'signed-out' && <p className="form-error" role="alert">{authError}</p>}
      </section>
    </main>
  </div>
}

export default App
