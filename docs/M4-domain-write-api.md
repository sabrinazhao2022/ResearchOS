# ResearchOS M4：项目/任务受控写入 API

## 状态

**已部署到 production。** 当前远端迁移历史确认 `0001`、`0002`、`0003` 均已应用；本次用户明确批准后，由 Supabase CLI 对项目 `dlitxexxvbeclreqbhaw` 执行 `db push`。部署完成后的只读复核见下文。

## 实施范围

规范文件：`supabase/migrations/0003_domain_write_api.sql`。

提供两个窄域函数：

- `public.create_research_project(...)`：创建当前用户的研究项目。
- `public.create_task(...)`：创建当前用户的任务；项目或父任务如有填写，数据库复合外键要求其属于同一用户。

两函数均为 `SECURITY DEFINER`，固定空 `search_path`，不接受调用者传入 `owner_id`，只从 `auth.uid()` 取得归属；未认证调用失败。执行权限只授予 `authenticated`，撤销 `PUBLIC` 与 `anon`。函数只开放指定字段和创建动作，不授予表级 INSERT/UPDATE/DELETE，也不实现硬删除。标题、描述、研究问题长度和任务优先级/估时均有输入检查。

每次创建在同一个数据库事务内追加 `audit_events`，仅保存动作字段名和目标 ID，不保存研究标题、正文或密钥。若审计插入失败，整个创建操作回滚。当前函数面向用户显式操作，不允许 Agent 绕过审批；Agent 写入/审批执行 API 仍未实现。

## 隔离验证

脚本：`E:\ResearchOS\.validation\test-domain-rpc.mjs`，使用 PGlite 加载 `0002` 和候选 `0003`。已验证：

- `auth.uid()` 被用作 owner，创建项目和任务均产生对应审计事件。
- 用户 B 无法读取用户 A 的项目，且不能把任务关联到 A 的项目。
- 空标题、未认证与匿名调用被拒绝。
- `authenticated` 直接 INSERT/UPDATE/DELETE 仍被拒绝。
- 故意令审计写入失败时，项目创建回滚，没有留下半条数据。

运行：`node test-domain-rpc.mjs`（工作目录 `E:\ResearchOS\.validation`）。本测试是隔离 PostgreSQL 兼容性测试，不等价于 Supabase Local 或真实登录态 HTTP/API 集成测试。前端 Auth、项目/任务界面实施与验证现状见 [`M5-auth-projects-tasks.md`](M5-auth-projects-tasks.md)。

## 部署结果与剩余验证

**0003 已应用到 production。** Supabase CLI 迁移历史确认远端 `0001`–`0003` 均已应用。项目范围只读复核确认两个函数存在，均为 `SECURITY DEFINER` 且 `search_path` 为空；`authenticated` 具有 EXECUTE，`anon` 没有；`authenticated` 对 `research_projects`、`tasks`、`audit_events` 的直接 INSERT/UPDATE/DELETE 均被拒绝。应用后这三张表的行数均为 0。该迁移只创建函数、调整函数权限并写入注释，不执行表数据写入或修改。尚未用真实 authenticated 用户会话端到端调用 RPC。

迁移前备份：`E:\ResearchOS\backups\pre-0003-public-retry.dump`（36,524 bytes），PostgreSQL custom-format `public` schema 逻辑备份。`pg_restore --list` 成功读取 95 项 TOC（源 PostgreSQL 17.11，客户端 18.7）。它不包含 Supabase 管理的 `auth`、`storage` 等 schema，也未做恢复演练。此前 `0001` 前快照只是元数据，不是数据库备份的替代品。PostgreSQL 客户端工具安装在 C 盘；意外安装的本地 PostgreSQL 服务已停止；备份写在 E 盘。

此前 CLI `db dump --dry-run` 输出曾含临时数据库登录凭据；未保存或复述，也未用于本次迁移。

**前端阶段状态：** Supabase Auth 邮箱登录/注册、GitHub OAuth 登录入口，以及项目/任务的读取、受控创建界面已实现；用户报告 GitHub 登录成功，但 production RPC 及数据读取仍未由 Agent 端到端验证。测试/构建/lint 边界见 `M5-auth-projects-tasks.md`；未创建线上业务记录。