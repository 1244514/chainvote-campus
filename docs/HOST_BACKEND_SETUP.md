# 管理员主机数据库与公网接入

更新日期：2026-11-02（Asia/Seoul）。本地代码及正式Pages均为1.3.0。先完成临时联调，后经用户明确确认创建固定隧道、单一VPC Service和workers.dev入口。固定入口已经连接正式主机数据库，正式网页8个文件的哈希与发布包一致。不购买域名或升级付费计划。

## 当前固定入口

固定API：`https://chainvote-host-api.1163557278.workers.dev`。访客继续使用原Pages网址，1.3.0网页已调用此API。Workers仅转发资料接口，VPC Service仅连接本机127.0.0.1:8787，SQLite位于`data/app.sqlite`。临时演示隧道已停止，演示数据库保留。

在项目目录运行`npm run fixed:start`，或双击`scripts/start-fixed-host.cmd`。用`npm run fixed:status`查看状态，`npm run fixed:stop`停止；对应双击脚本为`fixed-host-status.cmd`和`stop-fixed-host.cmd`。停止不会删除数据库，启动前自动备份。主机重启后需要重新启动程序，尚未配置系统服务或开机启动。

固定地址已通过主机停止返回503、重启后地址不变、原资料可读回、签名重放被拒、账户资料隔离及退出失效验收。测试请求从本机经过公网Cloudflare路径发起，仍需朋友用另一网络验收。具体证据见[固定入口记录](FIXED_FREE_GATEWAY_20261102.md)。

`config/backend.public.json`已配置固定API。`data/host-fixed-token.txt`是隧道凭证，`data/host-fixed-state.json`含本机控制凭证，不能作为源码或静态网页公开。以下临时入口部分保留为此前验收记录。

## 已实现

- Node后端和SQLite数据库留在当前管理员主机。
- Cloudflare Tunnel连接到本机127.0.0.1:8787，不开放数据库文件或项目目录。
- 同一临时入口提供已构建网页和`/api/*`，方便未准备域名时测试。静态文件仅允许两个HTML、公开合约/部署配置和构建JS/CSS，其他路径返回404。
- “我的账户”增加“我的资料”：检测服务、钱包签名登录、保存昵称、重新读取、退出资料登录。
- 密码和明文私钥不发送给后端；签名登录不投票、不授权、不花Gas。
- API精确限制来源；签名挑战和会话绑定网页来源；会话只保存SHA256摘要，退出后撤销；切换/锁定钱包清除本地资料状态并尝试撤销远端会话。
- 隧道模式只信任回环代理提供的有效Cloudflare访客IP，按访客限流。禁用本机测试资金接口。
- 启动前自动生成SQLite一致性备份，也提供独立在线备份命令。

## 数据在哪里

| 用途 | 本机位置 |
|---|---|
| 本轮独立演示数据库 | `data/host-demo.sqlite` |
| 当前正式主机数据库 | `data/app.sqlite` |
| 一致性备份 | `data/backups/` |
| 主机配置（可选） | `data/host-config.json`，模板为`config/host.example.json` |
| 临时进程状态 | `data/host-demo-state.json`，包含仅本机控制使用的随机凭证，不对外共享 |
| 隧道程序 | `tools/cloudflared/cloudflared.exe` |
| 正式前端API配置 | `config/backend.public.json`，已配置固定workers.dev API |

数据库文件不上传Cloudflare，HTTP请求与返回内容通过Cloudflare隧道中转。`data/`、`tools/`和测试夹具被Git忽略，不进入网页发布包。原真实管理员钱包未解锁；临时阶段使用演示数据库，固定入口阶段已使用`data/app.sqlite`，仅以专用测试钱包验证资料读写。

## 使用临时入口

当前地址与运行状态见 `host-backend-20261102/current-service.json`。临时网址由Cloudflare随机分配，重新建立隧道后会改变。

在项目目录执行：

```powershell
npm run host:status
```

启动（会先构建网页，再启动主机API和临时隧道）：

```powershell
npm run host:demo
```

也可以双击 `scripts/start-host-demo.cmd`。已有服务运行时会显示当前地址，避免启动第二个实例。升级代码后应先停止旧服务再启动。

停止：

```powershell
npm run host:stop
```

或者双击 `scripts/stop-host-demo.cmd`。停止不会删除数据库。启动时未修改Windows防火墙、开机启动或系统服务设置。

单独备份演示数据库：

```powershell
node scripts/backup-host.mjs --demo
```

正式主机数据库备份：

```powershell
npm run host:backup
```

临时联调建议新建测试账户。浏览器的钱包保存在各自网站来源的本机存储，临时域名改变后不会自动带过去；数据库中的旧资料仍保留，需要原钱包重新签名才能读取。不要把临时域名当成长期固定入口。

## 当前验证结果

- 最终完整回归87项，通过87项、失败0项。日志：`host-backend-20261102/tests-verified.txt`。
- 真实浏览器经临时HTTPS入口创建测试钱包、确认签名、保存昵称、退出、重新登录读回昵称、锁定后清除资料表单。
- HTTPS客户端验证匿名401、非允许来源403、私有文件404、nonce重放401、退出后token失效。
- 实际停止并重启服务，通过新分配的公网地址登录原测试客户端，读回重启前昵称。记录：`public-api-before.json`、`public-api-after-first-restart.json`及`public-api-after.json`。
- 直接检查本机演示数据库确认资料行存在、会话保存摘要，在线备份可独立打开并包含WAL中已确认数据。
- 两项首轮新增测试因测试客户端未实际发送Host头、测试SQL字符串使用双引号而失败，修正夹具后通过；原日志保留。
- 浏览器与HTTPS测试客户端均运行于管理员电脑，通过公网Cloudflare路径访问；未声称已使用第二台实体设备或不同地区网络验证。外部网页抓取工具未能访问临时域名，不能把该抓取当作成功证据。

临时服务会在管理员主机关机、断网或停止程序后不可用。界面保留了此提示。

联调期间有一次新分配的临时域名发生公网TLS连接关闭，本机API仍正常；保留故障记录后重新建立临时隧道，最终入口再次通过浏览器和HTTPS客户端验证。进程状态“running”只表示本机进程存活，外部连通性仍应以实际HTTPS请求为准。详见`host-backend-20261102/transient-tunnel-failure.json`。

## 有固定域名后

1. 在Cloudflare中接入自有域名，创建固定Tunnel及公开API主机名。
2. 在管理员主机持续运行后端，隧道只转发至127.0.0.1:8787。
3. 复制`config/host.example.json`为`data/host-config.json`，配置正式网页来源及必要的额外来源。
4. 用`npm run host:start`启动正式主机服务，使用`data/app.sqlite`，与演示数据库分开。
5. 将固定HTTPS API来源写入`config/backend.public.json`，重新构建、测试和发布Pages网页。不得把临时域名或凭证写进正式配置。
6. 验证不同网络访问、来源限制、钱包签名、资料隔离、断线提示、备份恢复，再决定正式使用。

本轮没有新增实名/手机号审核数据库，也没有修改组织方和投票资格的链上权威。数据库中的昵称与资料登录不会授予组织方权限或投票资格。

## 参考

- [Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/get-started/)
- [Quick Tunnels：临时地址与开发测试用途](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)
- cloudflared来源与SHA256见 `host-backend-20261102/cloudflared-source.json`。本次下载官方2026.10.7 Windows amd64可执行文件，并核对GitHub发布资产SHA256。
