# ResearchOS M3 前端基础框架实施记录

## 目标与范围

建立 React + TypeScript + Vite 的可运行前端应用外壳和导航。此阶段不连接 Supabase、不创建数据库表、不填入科研模拟数据，也不实现各业务模块的数据操作。

## 实施内容

- 桌面端侧栏导航、移动端横向导航、工作区页头和研究总览空状态。
- 研究项目、任务计划、文献库、知识笔记、日历、语料实验室等模块可切换，并明确标注为待接入。
- 淡紫、白、黑及柔和灰色基础主题；键盘 focus 可见；页面使用中文语言声明。
- 使用系统字体，不依赖第三方字体网络请求。
- 保留原 Vite 初始模板文件为 `src/App.vite-template.tsx`、`src/App.vite-template.css`、`src/index.vite-template.css`，不覆盖删除。

## 涉及文件

- `web/src/App.tsx`
- `web/src/App.css`
- `web/src/index.css`
- `web/src/App.test.tsx`
- `web/index.html`
- 原模板备份：`web/src/App.vite-template.tsx`、`web/src/App.vite-template.css`、`web/src/index.vite-template.css`

## 验证

- `npm test`：2 项测试通过，覆盖总览/导航渲染及导航切换状态。
- `npm run build`：TypeScript 检查与 Vite 生产构建通过。
- `npm run lint`：通过。
- 本地浏览器打开 Vite 页面，确认总览内容正常渲染；初始浏览器视口宽度 758px，无横向溢出。
- 未完成真实移动设备视口截图验证；尚无后端连接、认证、RLS 会话读写或持久化功能。

## 风险与后续阶段门槛

当前只有可导航的 UI 框架，不代表研究项目、任务或文献功能已实现。M2 完整实体模型仍为草案，Supabase `0001` 迁移历史也尚未核对。进入 M4 或接入数据前，需要先审阅并确定 M2 数据模型、查询边界与迁移管理计划；不得重放已经直接应用的 `0001_private_user_data.sql`。
