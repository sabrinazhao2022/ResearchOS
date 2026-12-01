# ResearchOS M5：Supabase Auth 与项目/任务界面

## 状态

前端代码已实现并通过本地自动化验证。用户报告在 ResearchOS 成功完成 GitHub 登录。用户此前确认 Supabase GitHub provider 保存成功，并将 `http://localhost:5175` 加入 redirect allowlist；这些外部设置及登录结果尚未由 Agent 独立读回核验。production 数据读取和 RPC 写入仍未由 Agent 验证；mock 测试不等于真实数据库证明。

## 已实现

- Supabase Auth 邮箱登录/注册、GitHub OAuth 登录入口、会话恢复、登录状态监听与登出；切换到未登录状态时清空项目/任务页面状态。GitHub OAuth 通过 `signInWithOAuth` 返回到当前 origin。
- 项目页读取当前登录用户可见的 `research_projects` 并通过 `create_research_project` RPC 创建项目。
- 任务页读取当前登录用户可见的 `tasks` 并通过 `create_task` RPC 创建任务；可选择同一用户的项目并设置优先级。
- API 错误、加载状态、无数据状态、提交状态；创建成功后重新读取列表。
- 未登录/未配置时不展示假用户或示例科研数据。
- 桌面侧栏、窄屏横向导航沿用淡紫/白/黑主题；新增身份表单与域数据面板样式。

M5 中项目/任务创建流程只经已部署的窄域 RPC，不直接对表执行 INSERT/UPDATE/DELETE。读取仅通过 Supabase 客户端 `select`，由 RLS 隔离用户数据。M5 结束时文献、知识笔记、日历与语料库均未接入；文献库后续实现与尚未部署的 schema 候选见 [`M6-literature-module.md`](M6-literature-module.md)。编辑/删除、Agent 写入与审批流仍未接入。

## 本地配置

`web/.env.example` 展示变量名和 URL；用户已在本地创建并填写 `web/.env.local`。配置检查仅确认两个变量非空及 publishable-key 前缀，未输出 key 值。`.gitignore` 已忽略 `*.local`。GitHub OAuth Client Secret 应只存于 Supabase provider 设置，不放入前端或 `.env.local`，也不要发到聊天中。

## 验证

在 `E:\ResearchOS\web` 执行：

- `npm test`：2 个测试文件、13 项测试全部通过。覆盖未配置状态、邮箱登录、GitHub OAuth API 参数与按钮、项目/任务列表及创建流程；后端交互使用 mock API。
- `npm run build`：`tsc -b` 与 Vite production build 成功。
- `npm run lint`：Oxlint 成功，无 lint 输出。
- 浏览器打开 `http://localhost:5175`：确认 Supabase 配置已加载并显示 GitHub 登录按钮；用户随后报告 OAuth 登录成功，Agent 未操作用户登录凭据。

production RPC 调用和生产数据写入尚未由 Agent 验证；本阶段没有创建线上记录。生产表此前只读复核均为零行。任何 production 写入都应先明确测试记录和清理方案。
