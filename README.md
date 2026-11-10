# ChainVote · 公开可核验投票系统

当前版本 **1.4.0，已于2026-11-10更新公网系统**：新增按管理账户隔离的人员名册，支持姓名、地址、分组管理，以及在投票草稿中勾选人员并分批登记资格。主机后端、固定API Worker与正式Pages均已更新，8个公开文件与本地构建哈希一致。详见[1.4.0公网发布记录](docs/RELEASE_1_4_0.md)和[人员名册说明](docs/ROSTER_1_4_0.md)。

后续[真实公网专项验证](docs/PUBLIC_ROSTER_ACCEPTANCE_20261110.md)已完成名册增删与真实投票，并发现历史名单扫描可阻塞界面刷新，仍待修复；请预留足够的资格登记和发布确认时间。

1.3.0固定正式系统、按链上身份显示功能，并通过固定HTTPS入口连接管理员主机资料数据库。[1.3.0发布记录](docs/RELEASE_1_3_0.md)记录部署与线上验证，原角色规则见[角色系统说明](docs/ROLE_SYSTEM_1_2_0.md)。

**1.3.0 主机后端**：数据库保存在管理员电脑，固定API入口 `https://chainvote-host-api.1163557278.workers.dev` 已连接正式主机数据库并通过签名读写及重启持久化验收。无需购买域名，正式Pages已发布并逐文件核对哈希。启动、停止、备份及测试结果见[主机数据库接入说明](docs/HOST_BACKEND_SETUP.md)和[固定入口记录](docs/FIXED_FREE_GATEWAY_20261102.md)。

公开网址：https://chainvote-campus-2026.pages.dev/

源码仓库的收录范围、忽略项和克隆后验证步骤见[Git源码仓库说明](docs/SOURCE_REPOSITORY.md)。数据库、钱包、隧道凭证、依赖和节点运行环境保留在本机。

正式合约：`0x32b252b0edbd4699375eFB3E1075fAEa8aEF2EAD`，Conflux eSpace公共测试网71。配置来自构建时的 `public/deployment.conflux.json`。链接及旧浏览器配置不能替换正式合约，其他人的合约不会自动进入首页。

## 权限

- 访客查看公开活动、结果和核验。
- 解锁账户查看“我的参与”和“我的选票”，资格按活动确定。
- 管理员在独立中心授权/撤销组织方，查询链上授权历史。
- 组织方创建活动，为自己草稿登记资格并发布。
- 撤销组织方后不能新建；原创建者仍管理自己的未发布草稿。
- 发布后规则与名单冻结，管理员不能改票，也没有自动投票资格。
- 正式管理员可以部署备用合约，但不会更换正式系统。启用新正式合约需要单独发布配置。

角色可以叠加。账户切换、锁定、手动刷新、页面恢复可见、交易确认及可见页面约30秒轮询会更新界面。签名前重新核对权限，最终由合约执行约束。

账户在本机浏览器加密保存及签名，密码不能通过网站找回，需要备份。旧钱包存储键和加密备份格式继续兼容。

## 运行

使用Node.js24或更新版本：

```powershell
npm ci
npm run dev
```

默认运行固定正式系统。普通参与者无需部署合约。

独立合约和FISCO开发测试显式运行维护环境：

```powershell
npm run dev:maintenance
```

维护环境清楚标识，允许配置其他测试网络/合约，不改变正式站。维护构建命令 `npm run build:maintenance` 输出到 `test-results/maintenance-dist`，正式打包拒绝维护构建。Ganache只用作隔离EVM测试，不能作为FISCO或公开Conflux部署证据。

开发时可选本地资料服务用 `npm run server` 启动，默认允许来源 `http://127.0.0.1:5173`；其他来源需配置 `ALLOWED_ORIGIN`。固定公网资料服务用 `npm run fixed:start` 启动，`npm run fixed:status` 查看状态，`npm run fixed:stop` 停止。SQLite仍在管理员主机上，昵称不授予链上权限。

FISCO节点及历史记录见 [FISCO说明](docs/FISCO_MIGRATION_STATUS.md)，Conflux开发说明见 [Conflux说明](docs/CONFLUX_TESTNET.md)。历史文档中的网络切换及独立网页部署应在维护环境操作。

## 验证和发布

```powershell
npm run build
npm test
npm run package:pages
```

当前版本Pages包为 `releases/chainvote-pages-v1.4.0.zip`。人员名册上线还需要同步更新主机后端和Worker，见1.4.0说明。只含正式网页、资源、公开合约产物和公开部署信息，不上传依赖、钱包、环境文件、数据库或测试数据。

1.4.0本地完整回归112项通过，构建、名册与隔离链流程验收见[本轮验收记录](docs/roster-20261110/ACCEPTANCE.md)。1.3.0正式发布时95项回归通过，正式网页8个文件与本地构建哈希一致，并完成固定API签名读写和重启持久化验收。原角色流程有独立隔离链复核。修改源码不会自动更新Pages，线上更新必须完成正式发布。

当前合约不可升级、管理员不可转移。本版没有增加管理员交接、匿名投票或实名申请后端。身份由组织方核实，一个地址不能天然证明一个真实的人。当前使用测试网络，安全审计、压测、运维及开发依赖告警需另行处理。
