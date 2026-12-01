# ResearchOS M6：Zotero 接入

## 决策与边界

Zotero 是书目元数据、附件、标签、阅读状态与笔记的唯一来源。ResearchOS 不建立文献副本，只读取 Zotero 桌面端顶层书目，在用户登录并具备已部署关系表时允许将 Zotero 稳定标识关联到一个 ResearchOS 项目。该接入不是云端 Zotero 同步：Vite 本机代理只访问运行应用的同一台电脑上的 Zotero Desktop Local API。

ResearchOS 关联表只保存 `project_id`、Zotero `library_type`、`library_id`、`item_key`、可选关联理由及审计/创建字段；不保存标题、作者、DOI、标签、PDF、笔记或阅读状态。未部署关系表时，界面明确说明项目关联不可用，不展示写入表单。ResearchOS 不向 Zotero 写入任何内容。

## 本地实现

- `web/src/lib/zoteroApi.ts`：经 `/zotero-local` 只读读取本机 Zotero 顶层条目，分页映射有限书目字段；前端不直接访问 Zotero 端口。
- `web/vite.config.ts`：将 `/zotero-local` 代理到 `127.0.0.1:23119/api`，Vite 仅绑定 `127.0.0.1`，CORS 仅允许本地开发端口范围；转发前移除浏览器 `Origin` 与 `User-Agent`，避免 Zotero Local API 对浏览器 UA 请求断开连接。
- `web/src/ZoteroPanel.tsx`：搜索、显示实际 Zotero 响应和项目关联；关联写入只调用 `link_zotero_item_to_project` 窄域 RPC；读取和关联错误分开展示。
- `web/src/lib/researchApi.ts`：项目关联行只读查询；关联创建通过 RPC，不允许客户端直接 INSERT。
- `supabase/migrations/0004_project_zotero_links.sql`：尚未部署的候选迁移，仅建 Zotero 引用与项目关联表、owner-scoped RLS、受限创建 RPC、审计事件及必要约束。没有 DROP、TRUNCATE 或文献元数据表。
- `docs/superseded/0004_literature_core.not-for-deployment.sql`：旧的独立文献库提案，仅存档，不可部署；`0004_literature_core.sql` 不是当前设计。

## 验证

本地测试验证 Zotero 分页/映射、面板搜索与错误状态、关联字段/RPC 参数以及 API 读写边界。候选迁移使用 `.validation/test-project-zotero-links.mjs` 在 PGlite 隔离验证，覆盖 owner-scoped 读取、匿名/直接写入拒绝、RPC 认证与约束、重复关联幂等和审计。PGlite 隔离结果不等价于 Supabase 生产集成测试。

最新本地检查：`npm test -- --run` 通过（5 个测试文件、25 个测试）；`npm run build` 与 `npm run lint` 通过。登录态下的预览页实际显示 41 条映射后的 Zotero 书目；浏览器 UA/Origin 请求经 Vite 代理成功，HTTP 200，Zotero API `Total-Results` 为 57。Zotero Desktop 和本机代理需在用户设备运行；不能据此声称线上部署可以访问本机文库。

## 部署门槛

目前 Supabase 生产远端已核对为 `0001`–`0003`；本地 `0004_project_zotero_links.sql` 尚未应用。没有执行任何生产 DDL 或业务数据写入。旧 `0004_literature_core.sql` 明确不部署。

部署候选关系迁移前仍需：

1. 为目标 schema 准备并验证迁移前备份与恢复方案；已有 `pre-0003-public-retry.dump` 不含 Supabase 管理的 `auth`、`storage` 等 schema，也没有恢复演练，不能单独作为完整迁移前备份。
2. 审查实际远端 schema、迁移 SQL、RLS、grants、RPC 与审计写入；在隔离环境完成测试并预览待执行迁移。
3. 用户针对具体 `0004_project_zotero_links.sql` 另行明确批准后才部署。笼统的“继续建设”不构成生产迁移批准。
4. 部署后只读回查迁移历史、表结构、约束、RLS、有效权限和 RPC；生产业务数据写入另需具体批准。

在上述门槛完成前，项目关联只作为本地已实现但未部署的功能呈现为不可用状态，不伪装真实生产数据或部署状态。
