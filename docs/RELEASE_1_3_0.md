# ChainVote 1.3.0 正式发布

准备日期：2026-11-02；正式发布与验收完成日期：2026-11-03（Asia/Seoul，UTC为2026-11-02）。

正式网站：<https://chainvote-campus-2026.pages.dev/>。

生产部署ID：`afcb7168-591a-47ab-a2ec-cdfb766d65c1`，部署地址：<https://afcb7168.chainvote-campus-2026.pages.dev/>。Cloudflare上传界面显示8/8文件成功，选择Production后发布成功。正式网址的8个静态文件逐一与本地构建SHA256核对一致。

## 本版行为

“我的账户”中的“我的资料”使用钱包签名登录，昵称保存在管理员主机SQLite中。前端调用固定API <https://chainvote-host-api.1163557278.workers.dev>，Worker经单一VPC Service和命名隧道连接127.0.0.1:8787。无需购买域名，重启主机服务后固定地址不变。

密码与明文私钥留在本机浏览器，资料签名不产生链上交易、不授予组织方或投票资格。用户仅能读写自己地址的资料。原正式合约、链上权限和选票记录未改变。

## 验证证据

- 完整回归95项通过、0失败：`fixed-gateway-20261102/tests-final.txt`。
- 正式网页8文件哈希一致：`fixed-gateway-20261102/pages-public-build.json`。
- 固定API签名读写、账户隔离、重放拒绝、退出撤销及实际重启持久化：`api-before.json`、`api-after.json`。
- 主机离线503及CORS：`offline.json`。
- 本机SQLite中存在专用测试资料行，数据库会话不保留明文token：`sqlite-verification.json`；本次检查时测试会话已退出，表中0个活动会话。
- 实际在线一致性备份已写入`data/backups/`。无真实管理员解锁或公开链写入。
- 浏览器正式页面显示v1.3.0、合约已连接及资料服务已连接；专用无资金测试账户完成签名登录、昵称保存、退出后重新签名并读回原昵称、锁定清除表单。恢复原`test1`账户选择并保持锁定，验收账户保留为`v1.3资料验收`。证据为`browser-acceptance.json`及`profile-live-verified.jpg`。

测试请求经Cloudflare公网链路，但运行在管理员电脑，尚未完成朋友电脑/另一网络上的1.3.0资料读写验收。外部抓取工具无法读取API域名，不计为成功证据。

## 发布包

`releases/chainvote-pages-v1.3.0.zip`，179656字节。

SHA256：`B819F173B70DD68A22F738DBB1342DCCB9E00E833A327F82EC1E58A11A61B6F1`。

只含两个HTML、公开合约与部署JSON、4个构建JS/CSS文件。不包含数据库、依赖、钱包、隧道凭证或OAuth凭证。

`public/contract.json` SHA256仍为`992182C05A5E51D511417FD5299C337637EB70A9C942571634522203BF100732`。

## 运维边界

主机服务已运行。`npm run fixed:status`查看，`npm run fixed:stop`停止，`npm run fixed:start`重新启动，`npm run host:backup`备份。也可使用`scripts/`中对应cmd脚本。没有安装Windows服务或配置开机启动。关机、断网、休眠或停止程序后，资料服务不可用；网页静态资源仍由Pages托管。

workers.dev为平台固定子域名，Workers受免费额度限制，VPC当前Beta免费，后续价格可能变化。当前仍使用Conflux测试网，不作为主网正式投票、安全审计或生产SLA验收。

详情见[固定入口记录](FIXED_FREE_GATEWAY_20261102.md)及[主机接入说明](HOST_BACKEND_SETUP.md)。
