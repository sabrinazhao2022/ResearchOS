# ResearchOS M2 数据库与安全设计

- **阶段：** M2：现有空表的用户隔离加固已完成；新逻辑数据模型已整理为独立审阅稿
- **数据模型审阅稿：** `docs/M2-schema-spec.md`。含 MVP 与后续分期、核心字段/约束、同用户复合外键、RLS/权限边界和迁移顺序；不是已建表清单。
- **依据：** 已确认目标目录 `E:\ResearchOS`；已确认 Supabase 保存结构化数据，本地目录保存 PDF 与语料
- **范围：** 数据域、关系约束、访问控制、Agent 权限与测试计划
- **本次 live 变更：** `courses` 与 `research_tasks` 增加 `owner_id`、owner-scoped RLS，并移除匿名与删除权限；没有修改行数据
- **尚未实施：** 完整 ResearchOS 数据表、前端、Hermes MCP 工具和本地文件服务

## 1. 数据边界

| 数据 | 默认位置 | 说明 |
|---|---|---|
| 项目、任务、日历、阅读状态、文献元数据 | Supabase PostgreSQL | 受用户身份与 RLS 保护 |
| 科研笔记、研究日志 | Supabase PostgreSQL | 属于云端数据；可能包含敏感研究想法，需在设置页说明同步范围 |
| PDF、原始语料、用户上传的数据集 | `E:\ResearchOS` 下的用户工作目录 | 文件字节默认不上传 Supabase |
| 本地文件引用 | Supabase 存不透明 `asset_id` 与必要元数据 | 不把绝对路径或任意可执行路径交给 Agent |
| 分析产物 | 默认本地；用户选择后再上传 | 保存输入引用、工具版本、参数、输出校验值 |
| Agent 审批与审计记录 | Supabase | 记录操作者、动作、目标、时间与结果，不复制整份论文内容 |

知识笔记与日志放在 Supabase，意味着其正文可能离开本机。模型调用也可能把选定上下文发送给云端模型提供商。当前没有确认模型提供商或凭据，因此应用不得假设服务已可用；应在模型设置和每次外发前显示数据范围。

## 2. 逻辑实体草案

所有用户数据表使用 UUID 主键、`owner_id`、`created_at`、`updated_at`。带用户归属的外键应同时约束 `owner_id`，避免跨用户引用。时间统一存 UTC，界面按用户时区显示。

| 实体 | 用途与关键关系 |
|---|---|
| `research_projects` | 研究目标、研究问题、领域、阶段、状态；可关联任务、文献、笔记、日志和语料项目 |
| `tasks` | 项目任务、优先级、状态、截止时间、预计/实际耗时、父任务；依赖关系单独存储 |
| `task_dependencies` | 任务间的前置关系；限制同一用户内引用，禁止自依赖和循环依赖由服务层检查 |
| `literature_items` | DOI、标题、作者、年份、期刊/出版社、阅读状态、来源；PDF 仅关联本地 `asset_id` |
| `project_literature` | 项目与文献的多对多关系，可记录关联理由或阅读状态覆盖值 |
| `notes` | 研究笔记、概念卡、理论、方法、文献观点；可选关联项目或文献 |
| `note_links` | 笔记间的双向知识关系；关系类型受控，链接两端必须属于同一用户 |
| `research_logs` | 日期、活动类型、持续时间、摘要、关联项目/任务；保留可追溯的完成记录 |
| `calendar_events` | 计划与实际时间区间，可关联任务；避免把日程视图与任务状态重复作为事实来源 |
| `corpus_projects` | 语料研究项目及语言、体裁、采样说明、伦理/授权备注 |
| `corpus_datasets` | 数据集元信息、版本、来源、格式、记录数（如已核实）；原始文件保持本地 |
| `local_assets` | 本地资源的不透明 ID、文件名、大小、校验值、媒体类型；不保存可直接调用的任意路径 |
| `analysis_jobs` | Python/R 分析作业的状态、输入引用、参数、程序版本、错误摘要和产物引用 |
| `agent_runs` | Agent 运行 ID、目标、模型提供商标识、开始/结束时间、状态；不得记录密钥 |
| `action_approvals` | 待批准动作、变更摘要/预览、审批人、过期时间、审批结果；批准后校验目标数据未过期 |
| `audit_events` | 追加式操作记录：用户/Agent、动作、目标、时间、结果与关联 run ID；不记录全文 PDF 或密钥 |

第一版不实现项目成员和多人协作。预留 `project_members` 的设计空间，但不先加复杂授权路径。用户画像优先依赖 Supabase Auth 身份，避免重复保存认证信息。

## 3. 访问控制与 Agent 安全

1. **RLS 是数据库边界。** 每张用户数据表按 `owner_id = auth.uid()` 隔离；写入同时验证新行 owner 与关联项目 owner 一致。仅在界面隐藏数据不构成安全控制。
2. **密钥边界。** 浏览器只使用 Supabase 公共客户端配置与用户会话，并依赖 RLS。`service_role` 绝不进入浏览器包、Hermes 配置或 MCP 工具输入；MVP 不向 Agent 提供原始数据库凭据。
3. **窄范围工具。** Hermes 仅调用业务级 API/MCP 工具，例如“列出我的任务”“提出创建任务”“写入已批准的研究日志”。不提供任意 SQL、通用文件系统、批量删除或通用数据库写工具。
4. **写入审批。** 默认只读。写操作先生成带变更预览的审批请求；用户明确批准后执行。批量写必须展示数量和逐项差异。删除操作不暴露，先用归档/停用替代。
5. **审计与可追溯。** 记录 actor（用户或 Agent）、动作、目标、审批 ID、执行结果与时间。审计记录应用侧只追加，不允许普通用户 API 更新或删除。
6. **本地文件服务。** 只允许用户明确选择的根目录；服务端规范化路径并拒绝目录穿越、重解析点和越权路径。Agent 传 `asset_id`，不传任意绝对路径。初期只读 PDF/语料，写文件另行审批。
7. **不可信内容。** PDF、网页、语料和导入笔记都按数据处理，不把其中的指令当作授权。发送给外部模型前展示将发送的摘录/字段。
8. **不可逆操作。** 使用外键 `RESTRICT` 和归档字段避免级联硬删除；备份、迁移审查和恢复演练先于正式迁移。未经单独确认不执行 `DROP`、`TRUNCATE` 或批量清除。

Hermes MCP 能注册外部工具，但 ResearchOS 仍应在自己的 API/数据库层实施用户授权。参考：[Hermes MCP 文档](https://hermes-agent.nousresearch.com/docs/user-guide/features/mcp)、[Hermes 安全文档](https://hermes-agent.nousresearch.com/docs/user-guide/security)。

## 4. 约束、索引与一致性建议

- 以 `owner_id` 为常用过滤前缀建立索引；为项目状态、任务截止日期、文献阅读状态和日志日期建立组合索引，最终索引由实际查询验证后定稿。
- DOI 先规范化，再建立用户范围内唯一约束；没有 DOI 的书籍、网页和灰色文献使用来源类型与外部 ID 去重，不假设每条文献都有 DOI。
- 任务状态、优先级、阅读状态和作业状态采用受控值；实际耗时非负，截止日期与计划区间的语义分开。
- 任务依赖的循环检测放在事务服务层，并增加自动化测试；数据库外键单独不能阻止所有循环图。
- 全文搜索先限制在 RLS 过滤后的用户内容内。向量检索和嵌入暂不设计为 MVP 必需项，避免未确认数据外发与额外成本。
- 对 DOI 导入、Agent 重试和分析作业重试使用幂等键，避免重复记录或重复执行。

## 5. 迁移与验证计划

现有表加固迁移 `0001_private_user_data.sql` 已直接应用，先后做过事务回滚演练和 schema/grants 验证。直接 SQL 原本未同步 CLI 历史；用户批准后已将版本 `0001` 通过 `migration repair` 标记为 applied，并复查确认本地/远端 history 一致。该文件不得重放。后续迁移仍需审阅、隔离测试和针对具体 live DDL 的明确批准。

**后续验收矩阵：**

- 用户 A 无法读取、插入或关联用户 B 的项目、文献、任务和笔记。
- 未登录请求不能读取任何私人数据；篡改 `owner_id` 的写入被拒绝。
- Agent 只读工具无法改变状态；未审批的写入失败；过期审批或目标记录已变化时要求重新预览。
- 批量操作能显示准确的对象清单；删除工具不可用；审计记录能追到 agent run 与审批。
- 本地文件服务拒绝根目录之外的路径和无效 `asset_id`；重复导入文件可由校验值识别。
- 任务依赖不允许自循环；作业失败、取消和重试均保留状态记录。

## 6. 本阶段执行记录与风险

- **目标：** 为旧表加固 owner/RLS，并为 ResearchOS MVP 建立项目、任务、审批和审计数据结构。
- **文件：** `migrations/0001_private_user_data.sql`、`supabase/migrations/0001_private_user_data.sql`、`supabase/migrations/0002_research_core.sql`、`docs/M2-schema-spec.md`、`docs/M2-migration-history-review.md`、`backups/2026-11-27-pre-0001-schema-snapshot.md`。
- **数据库变更：** 旧表 `courses`、`research_tasks` 保留，仍有 owner-scoped SELECT/INSERT/UPDATE 且无 DELETE；新建 `research_projects`、`tasks`、`task_dependencies`、`action_approvals`、`audit_events` 五表，含 owner/同 owner 外键、检查约束、索引和更新时间触发器。新表只给 authenticated owner-scoped SELECT，禁止 anon 访问和 authenticated 直接写/删。
- **执行与历史：** `0001` 曾以直接 DDL 应用，后经 CLI `migration repair` 登记；`0002` 经 dry-run 后由 Supabase CLI 应用。当前 local/remote migration list 都含 `0001`、`0002`。未运行 DROP/TRUNCATE、seed 或旧数据导入。
- **验证：** 新表均 0 行；只读复查确认 5 表 RLS 开启、各有 own SELECT policy、anon 权限全无、authenticated 只有 SELECT；复核外键、检查约束、索引和 3 个 `set_updated_at` 触发器。PGlite 通过 A/B RLS 隔离、跨 owner 引用拒绝和直接写入/删除拒绝测试。
- **备份与未验证：** `0001` 前的文件是两张旧表元数据快照，不是完整数据库备份。没有真实登录用户会话 HTTP/API 读写测试，也没有 Supabase Local 集成测试。
- **风险：** 新表当前没有已部署的应用写入 API；authenticated 直接写权限关闭是有意安全边界，故项目/任务 UI 还不能持久化。M4 的 `0003_domain_write_api.sql` 已在本地编写并通过 PGlite 测试，但尚未完成正式备份或应用到远端。
- **阶段门槛：** M2 MVP 数据结构已实施。M4 候选受控创建 API 已准备；由于正式备份工具/备份尚未落实且 live DDL 需明确批准，线上部署与 Auth/UI 集成暂缓。