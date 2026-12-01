# ResearchOS M2 迁移历史核对与首批迁移执行记录

## 执行与复核

- Supabase 项目 Ref：`dlitxexxvbeclreqbhaw`（Dashboard 显示名称：LinguaResearchOS）。
- CLI 3.4.0 登录成功。修复前远端 history 为空；现已由 Supabase CLI 登记版本 `0001` 为 applied，重读确认 local/remote `0001` 一致。
- 用户明确批准后，CLI 成功应用 `0002_research_core.sql`；再次 `migration list` 确认 local/remote 均有 `0001`、`0002`。
- 新增表：`research_projects`、`tasks`、`task_dependencies`、`action_approvals`、`audit_events`。旧表 `courses`、`research_tasks` 保留；两张旧表和五张新表当前均为 0 行，未导入数据。
- 五张新表均已启用 RLS，各只有 `authenticated` 的 owner-scoped SELECT policy；`anon` 对 SELECT/INSERT/UPDATE/DELETE 全无权限；`authenticated` 只有 SELECT，INSERT/UPDATE/DELETE 均无权限。M4 候选迁移 `0003_domain_write_api.sql` 新增两个限权创建函数，但尚未应用到远端，详见 `docs/M4-domain-write-api.md`。
- 已复核 owner 外键、同 owner 复合外键、字段检查约束、索引，以及 `research_projects`、`tasks`、`action_approvals` 上的 `set_updated_at` 触发器。真实登录用户会话的 HTTP/API 读写测试尚未做。
- 0002 在 PGlite 隔离 PostgreSQL 中通过建表、用户 A/B RLS 读取隔离、跨 owner 引用拒绝、authenticated 不可直接写/删测试。PGlite 不等同 Supabase Local；当前没有 Docker/psql，未运行 Supabase Local stack。
- 正式应用命令使用 `db push --skip-vault --remote=dlitxexxvbeclreqbhaw --yes`；此前已成功 dry-run，实际命令输出显示应用迁移 0002。未运行 seed、`DROP` 或 `TRUNCATE`。

## 维护说明

- 规范迁移文件：`supabase/migrations/0001_private_user_data.sql` 和 `supabase/migrations/0002_research_core.sql`。两者均已在远端历史登记；不得手动重放或修改 DDL，后续变更另建迁移。
- `migrations/drafts/0002_research_core.sql` 是参考副本，不是第二条要执行的迁移。
- 逐表设计见 `docs/M2-schema-spec.md`；此前的本地验证脚本为 `E:\ResearchOS\.validation\verify-draft.mjs`。

## 当前限制与后续

数据库结构现在包含 MVP 项目与任务表；新建操作已有本地候选窄域 RPC 与 PGlite 测试，但迁移 `0003` 尚未应用到 Supabase。authenticated 客户端直接写表仍被禁止，这是预期安全边界。真实登录用户会话的 HTTP/API 验证和页面接入须在明确批准并部署迁移后进行。
