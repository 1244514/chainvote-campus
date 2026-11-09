# 免费固定后端入口验收记录

日期：2026-11-02（Asia/Seoul）。为避免免费域名注册的联系人资料和NS委派限制，改用现有Cloudflare账户的默认workers.dev固定子域名，以及Workers VPC Service连接管理员主机。

## 已完成

- 用户已明确确认创建隧道、仅指向127.0.0.1:8787的VPC Service和项目Worker。
- 隧道：`chainvote-host-fixed`，ID `c222119d-6faf-4c22-b9f3-f3037d25b7da`，连接状态Healthy。
- VPC Service：`chainvote-local-api`，ID `01a19b99-a1c5-7870-a35f-cccc31097b84`，仅HTTP 127.0.0.1:8787，未配置HTTPS或其他端口；使用具体服务绑定，不开放整个私有网络。
- Worker已创建并保留固定地址：`https://chainvote-host-api.1163557278.workers.dev`。
- 最小转发程序 `workers/host-gateway.mjs` 已编写，专项8项检查通过，完整回归95/95通过。
- 官方Wrangler部署预演通过，上传约4.46KiB，配置绑定上述单一VPC Service。
- 已编写固定主机启动/停止/状态脚本。隧道凭证保存在`data/host-fixed-token.txt`，不在命令行、公开源码或网页资源中输出。

## 当前已接通并正式发布网页

Worker转发代码已发布，生产绑定`HOST_API`已在账户页面连接上述VPC Service，预览环境未选择服务。固定HTTPS API实际连接管理员主机`data/app.sqlite`，返回`dataScope=host`。原临时演示服务已停止，演示数据库保留。前端`config/backend.public.json`已设置固定API，1.3.0网页已在正式Pages发布，8个文件逐一核对SHA256一致。

网页代码编辑器持续空白后使用官方Wrangler 4.156.1设备登录。首次`workers:write`不足以访问脚本部署接口，用户随后明确同意替换为`account:read`、`workers_scripts:write`及`offline_access`。代码上传成功；VPC绑定另需管理权限，因此在已授权的账户页面绑定现有单一Service，未扩大CLI权限。没有申请Pages、DNS或connectivity管理权限，没有升级付费计划。

授权等待有时限，首次等待超时后重新发起标准OAuth登录。未绕过网站安全校验、未读取浏览器Cookie或隐藏应用状态、未向第三方提供隧道凭证。Wrangler的OAuth存储使用Windows凭据保护后端；后续授权可在Cloudflare的Connected Applications中撤销。

代码上传版本为`9034a70c-b03d-48ca-ba8e-518b0d9243c0`，随后网页新增绑定产生配置修订。当前生产绑定以`binding-deployed.jpg`和实际HTTPS验收为准。`workers/wrangler.jsonc`保存完整配置；`wrangler.code-only.jsonc`仅用于首次上传，**不要用它再次部署**，否则可能移除网页配置的VPC绑定。后续升级应使用完整配置及适当授权或在网页维护。

## 实际验收与运行

1. 固定地址实际返回主机资料API健康状态，来源限制403、匿名资料401、私有文件404、本机资金接口404均通过。
2. 使用独立无资金测试钱包完成签名登录、昵称保存与读取、不同账户资料隔离、挑战重放401、退出后原会话401，无真实管理员解锁或链上交易。
3. 实际停止固定主机，公网返回503及正确CORS；重新启动后固定URL不变，原测试昵称可读回。
4. 证据：`fixed-gateway-20261102/api-before.json`、`api-after.json`、`offline.json`、`binding-deployed.jpg`，测试脚本为`check-fixed-api.mjs`。
5. 测试客户端运行于管理员电脑，通过Cloudflare公网链路；仍未用第二台实体设备或不同地区网络完成独立验收。

正式Pages浏览器另已完成签名登录、保存昵称、退出重新登录读回、锁定清除表单；测试后恢复原账户选择并保持锁定。证据`browser-acceptance.json`、`profile-live-verified.jpg`。

启动`npm run fixed:start`、状态`npm run fixed:status`、停止`npm run fixed:stop`，也可双击`scripts/`中对应cmd脚本。启动自动备份SQLite；停止保留数据库。未配置Windows服务或开机启动，电脑重启后需重新启动程序。关机、断网或停止程序会使资料服务不可用，静态网页仍由Pages托管。

完整回归95/95通过，结果见`tests-final.txt`。构建和ZIP哈希见`package-pages.txt`，线上文件核对见`pages-public-build.json`，发布成功截图为`pages-deployed.jpg`。正式合约产物未改变，不重新部署合约。外部网页抓取工具不能访问workers.dev健康接口，本项未计入成功证据。

## 费用与边界

workers.dev是Cloudflare分配的固定子域名，不是自有主域名。Workers有免费请求与CPU额度；Workers VPC当前Beta免费，后续政策可能变化，不能承诺永久无上限免费。此方案适合目前个人项目验证，不作为生产SLA或独立安全审计证明。

dynv6名称`chainvote2026.dynv6.net`保留，未绑定本项目。EU.org候选区域仍待验证，不影响本次固定入口准备。

证据：`fixed-gateway-20261102/tunnel-created.json`、`service-created.json`、`gateway-tests.txt`、`tests-before-deploy.txt`及`deploy-dry-run.txt`。

参考：[workers.dev默认地址](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)、[Workers VPC](https://developers.cloudflare.com/workers-vpc/)、[VPC当前价格](https://developers.cloudflare.com/workers-vpc/platform/pricing/)。
