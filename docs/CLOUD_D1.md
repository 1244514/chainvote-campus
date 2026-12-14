# 云端运行与维护

生产域名为 https://chainvote-campus-2026.pages.dev/ 。Pages 项目为 `chainvote-campus-2026`，生产分支为 `main`。从项目根目录发布，Wrangler 会连同 `functions/api/[[path]].js` 一起编译。D1 数据库 `chainvote-campus-prod` 绑定在生产环境的 `DB`。预览环境没有生产数据写入权限。

## 迁移与运行

2026-12-14 已停止旧主机、备份 SQLite 并将 4 条资料记录按字段摘要核对到 D1。切换时用户名钱包、名册及报名表均为空。旧登录会话和一次性挑战不迁移。旧数据库只代表切换前的状态。新报名和账户仅写入 D1。原浏览器本机钱包继续支持备份导入与绑定。

登录使用浏览器派生的登录凭据，平台保存摘要和加密钱包。钱包签名使用单次挑战，成功后创建限时会话。投票、组织方授权、名单冻结及计票仍由原合约执行。服务端查询角色时使用固定合约及 Conflux 测试网主备节点，查询失败时拒绝管理操作。

## 后续发布

1. 使用 Node.js 24 和已登录的 Wrangler，确认当前账号有 Pages 和 D1 的管理权限。Windows 本机使用系统凭据管理器。不要把授权文件、SQL 导出或 SQLite 备份放进前端目录。
2. 运行 `npm run build` 和 `npm test`。当前工作区另可运行 `node scripts/test-cloud.mjs`，使用项目工具目录内 Wrangler 配套的 Miniflare 和独立临时 D1 检查业务逻辑。这个测试会模拟链上角色。
3. 准备一个新的空目录，仅从 `dist` 复制 `index.html`、`recovery.html`、`contract.json`、`deployment.conflux.json` 和 `assets`。核对 `dist/release-policy.json` 为 production。将审核后的发布目录作为 Wrangler 的目录参数，配置默认目录为 `releases/cloud-pages`。
4. 在仓库根目录执行 `wrangler pages deploy releases/cloud-pages --project-name chainvote-campus-2026 --branch main`。从公网校验首页、资源哈希、健康接口、钱包登录、报名状态及非管理员权限。不要上传只有静态文件的旧压缩包。

## 数据维护

数据库结构见 `cloud/schema.sql`。初始导入脚本 `scripts/migrate-cloud.mjs` 的写入参数仅适用于首次迁移到空库，常规发布无需再次导入。旧主机脚本仅用于隔离测试。D1 的数据与本地库不会互相同步。

升级前使用 D1 导出到受保护的非公开目录，并记下恢复时间点。恢复前先暂停写入、保存当前数据并核对目标时间点。通过 D1 控制台检查恢复选项。回滚应用时选择兼容 D1 的 Pages 版本，避免切回旧主机导致数据分叉。恢复后核对账户、资料、报名、名册以及公开合约地址。数据库恢复不会回滚链上交易。
