# ResearchOS M2 逻辑数据模型规范（已实施 MVP）

**状态：** M2 MVP 核心模型已通过 Supabase CLI 迁移 `0002` 应用到项目 `dlitxexxvbeclreqbhaw`。下述项目/任务/审批/审计表已存在；文献、笔记、日志、日历、语料与分析表仍是后续设计，尚未创建。M4 的项目/任务创建 RPC 候选见 `docs/M4-domain-write-api.md` 和 `supabase/migrations/0003_domain_write_api.sql`，尚未应用到远端。

## 1. 边界与分期

- Supabase PostgreSQL 保存结构化记录；研究笔记和日志如存入云端，正文会离开本机。
- `E:\ResearchOS` 下由用户明确选择的工作目录保存 PDF、原始语料及分析文件；Supabase 仅保存 `asset_id` 和必要元数据，不保存本地绝对路径。
- 单人使用，不实现成员/协作权限。
- 数据库内所有用户业务表采用 `id uuid primary key default gen_random_uuid()`、`owner_id uuid not null references auth.users(id) on delete restrict`、`created_at timestamptz not null default now()`、`updated_at timestamptz not null default now()`。时间戳写入 UTC，客户端按本地时区显示。
- 所有用户归属外键使用 `(owner_id, referenced_id)` 复合引用；父子记录在数据库层保证同一用户，避免跨用户关联。owner-scoped RLS 是授权边界，不能只靠 UI 过滤。

### 分期

**MVP（项目与任务）：** `research_projects`、`tasks`、`task_dependencies`、`action_approvals`、`audit_events`。现有 `courses` 与 `research_tasks` 先保留，只读审查后再计划导入；不因新模型删除旧表或旧数据。

**后续功能阶段：** 文献和笔记、研究日志与日历、语料与本地资产、分析作业、Agent 运行记录。只有对应功能明确进入实现阶段，才添加该组表。

## 2. 逐表定义

字段表中的公共列按上文规则继承；除明确允许外，不使用级联删除。日期时间使用 `timestamptz`，纯日期使用 `date`，耗时使用非负整数分钟。

### `research_projects`

- 字段：`id`、公共列、`title text not null`、`description text`、`research_question text`、`discipline text`、`stage text`、`status text not null default 'active'`、`archived_at timestamptz`。
- `status` 受控为 `active | paused | completed | archived`；归档优先，不提供硬删除。
- 索引：`(owner_id, status, updated_at desc)`。

### `tasks`

- 字段：`id`、公共列、`project_id uuid null`、`parent_task_id uuid null`、`title text not null`、`description text`、`status text not null default 'todo'`、`priority smallint not null default 2`、`due_at timestamptz`、`estimate_minutes integer`、`actual_minutes integer`、`completed_at timestamptz`、`archived_at timestamptz`。
- 外键：`(owner_id, project_id)` 指向 `research_projects(owner_id,id)`；`(owner_id,parent_task_id)` 指向 `tasks(owner_id,id)`；两者均 `ON DELETE RESTRICT`。
- 约束：状态为 `todo | in_progress | blocked | done | cancelled`；priority 为 1–4；时长非负；父任务不得等于自身。依赖环由业务事务校验并测试。
- 索引：`(owner_id,status,due_at)`、`(owner_id,project_id,status)`、`(owner_id,parent_task_id)`。

### `task_dependencies`

- 字段：`owner_id uuid not null`、`task_id uuid not null`、`depends_on_task_id uuid not null`、`created_at timestamptz not null default now()`。
- 主键 `(owner_id,task_id,depends_on_task_id)`；两个任务外键均以 `(owner_id,id)` 复合引用 `tasks` 且 `ON DELETE RESTRICT`；`task_id <> depends_on_task_id`。
- 防环需在事务服务中检查整个依赖图，不声称普通外键能阻止任意长环。

### `action_approvals`

- 字段：`id`、公共列、`actor_type text not null`、`action_type text not null`、`target_type text not null`、`target_id uuid`、`payload jsonb not null`、`preview text not null`、`status text not null default 'pending'`、`expires_at timestamptz not null`、`decided_at timestamptz`、`result_summary text`、`idempotency_key text`。
- actor/action/status 使用受控值。审批通过时必须重新校验对象当前版本与预览一致；过期、目标改变或重复幂等键时拒绝执行。
- 用户可读取自己的审批；审批写入只通过窄业务 API，禁止客户端任意改状态。

### `audit_events`

- 字段：`id uuid primary key default gen_random_uuid()`、`owner_id uuid not null`、`actor_type text not null`、`actor_ref text`、`action text not null`、`target_type text`、`target_ref text`、`approval_id uuid`、`run_id uuid`、`outcome text not null`、`occurred_at timestamptz not null default now()`、`details jsonb not null default '{}'`。
- 不记录密钥、PDF 正文、完整语料或不必要的敏感文本。用户端只有读取自己记录的权限；插入由受控后端流程执行，普通用户无 UPDATE/DELETE。需要防篡改时依赖后端凭据与数据库策略，不把“追加式”描述成绝对不可变。

### 后续：`literature_items`、`project_literature`

- `literature_items`：UUID/公共列、`title text not null`、`authors jsonb not null default '[]'`、`year smallint`、`doi text`、`venue text`、`publisher text`、`source_type text not null`、`external_id text`、`reading_status text not null default 'unread'`、`asset_id uuid`、`archived_at`。
- `doi` 在写入前规范化；允许为空；非空 DOI 在同一 owner 内唯一。没有 DOI 的条目根据来源类型和外部 ID 做可选去重，不以标题假设全球唯一。
- `project_literature`：`owner_id`、`project_id`、`literature_item_id`、`linked_at`、`rationale text`；复合主键及同 owner 复合外键；不级联删除。

### 后续：`notes`、`note_links`

- `notes`：UUID/公共列、`title text not null`、`body text not null`、`note_type text not null`、可空 `project_id` / `literature_item_id`、`archived_at`。
- `note_links`：`owner_id`、`source_note_id`、`target_note_id`、`relation_type text not null`、`created_at`；同 owner 复合外键、禁止自链接、关系类型受控；关系方向由应用语义决定，避免重复存双向边。
- 全文检索必须在 RLS 范围内；嵌入/向量服务不属于 MVP，未审阅数据外发策略前不引入。

### 后续：`research_logs`、`calendar_events`

- `research_logs`：UUID/公共列、`activity_type text not null`、`summary text not null`、`started_at timestamptz`、`duration_minutes integer`、可空 `project_id` / `task_id`、`created_by text`；时长非负；已完成日志以新增更正记录而非无痕覆盖作为推荐策略。
- `calendar_events`：UUID/公共列、`title text not null`、`starts_at timestamptz not null`、`ends_at timestamptz not null`、`event_type text not null`、可空 `task_id`、`actual_starts_at`、`actual_ends_at`；约束结束时间晚于开始时间；计划和实际执行分列记录。

### 后续：`corpus_projects`、`corpus_datasets`、`local_assets`、`analysis_jobs`

- `corpus_projects`：UUID/公共列、`title text not null`、`language text`、`genre text`、`sampling_notes text`、`ethics_notes text`、`archived_at`。
- `local_assets`：UUID/公共列、`display_name text not null`、`byte_size bigint`、`sha256 text`、`media_type text`、`asset_kind text not null`、`root_handle uuid not null`、`availability text not null`。禁止存任意绝对路径；真实路径映射仅在本地服务受控存储。校验和不是授权凭证。
- `corpus_datasets`：UUID/公共列、`corpus_project_id uuid not null`、`asset_id uuid not null`、`version text`、`source_description text`、`format text`、`record_count bigint`、`record_count_verified boolean not null default false`；同 owner 复合外键；计数未核实时明确标为未验证。
- `analysis_jobs`：UUID/公共列、`status text not null`、`input_asset_ids jsonb not null`、`parameters jsonb not null`、`tool_name text not null`、`tool_version text`、`started_at`、`finished_at`、`error_summary text`、`output_asset_id uuid`、`idempotency_key text`。只存摘要与参数，不把任意脚本交给 Agent 直接执行。

### 后续：`agent_runs`

- `agent_runs`：UUID/公共列、`goal_summary text not null`、`provider_id text`、`model_id text`、`status text not null`、`started_at timestamptz`、`finished_at timestamptz`、`approval_id uuid`、`error_summary text`。
- 仅记录供应商/模型标识，不记 API key、私密提示词全文或整份来源材料。运行状态受控，完整工具动作由 `audit_events` 记录。

## 3. 授权与数据库约束

- 用户业务表启用 RLS；策略限定 `TO authenticated` 且 `owner_id = (select auth.uid())`。`WITH CHECK` 同样验证 owner；关联项目/任务/笔记必须通过复合 owner 外键约束。
- `anon` 无任何业务表权限。已认证客户端只获得所需的 SELECT/INSERT/UPDATE；不授权 DELETE。带有审计、审批、Agent 等敏感状态转换的写入走窄后端业务 API，不直接开放通用客户端写权限。
- 不在浏览器或 Hermes MCP 工具中使用 `service_role`、数据库口令或任意 SQL。MCP 提供“列出我的任务”“提出任务变更”等域工具；写操作先预览并要求用户批准。
- 客户端创建时不允许相信输入的 `owner_id`；数据库默认值或受控后端根据会话身份赋值，并以 RLS 再验证。

## 4. 现有 Supabase 数据与迁移顺序

1. 现有表 `courses`、`research_tasks` 已加 `owner_id` 和 RLS，当前快照记载两表为 0 行；它们不是新模型的别名。
2. `0001_private_user_data.sql` 是已应用的记录。Supabase CLI history 初次读取为空；用户批准后已使用 CLI 将版本 `0001` 标记为 applied，并通过再次 `migration list` 确认本地/远端一致。该 repair 只改迁移历史，不重放 DDL。继续迁移前仍须审阅新的 SQL、先隔离验证并获得针对具体 live DDL 的批准。
3. 新表先在隔离/本地 Supabase 环境建立并测试 RLS、复合外键、唯一约束、审计写入和回滚；MVP 首批仅新增项目与任务核心表及必要约束。
4. 保留旧表，先验证新结构与 RLS，再单独规划旧表数据导入；遇到非空数据先做 owner 映射和真实数据库备份，不自动分配 owner、不做 DROP/TRUNCATE。
5. 应用新迁移仍须对具体 SQL、目标项目和回滚路径作单独确认；此文档不构成 live DDL 批准。

## 5. 验收用例

- 未登录用户不能读取任一私人表；用户 A 无法读取或改写 B 的记录。
- 伪造 `owner_id`、跨 owner 复合外键和跨用户关联均失败。
- 创建项目/任务默认归属当前会话用户；所有状态枚举、耗时、日期区间约束正确。
- 任务依赖阻止自依赖；事务服务拒绝多节点环，并以自动化测试验证。
- RLS 不能替代授权 API；未批准写入被拒绝，重复幂等请求不重复执行。
- 审计客户端不能更新或删除；审计行不包含密钥和大段来源材料。
- 本地文件服务拒绝越根目录访问、路径穿越、伪造 asset_id；文件不可用时元数据状态正确反映。

## 6. 决策与未决限制

本模型以单用户、混合存储、先项目和任务为默认。笔记/日志云端同步风险需在设置与外发前告知。模型供应商、文件 companion service、备份等级、账号注册策略均未配置或验证。M2 设计完成不代表这些服务已连接或生产级安全已验收。
