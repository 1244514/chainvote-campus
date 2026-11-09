# ChainVote 公网部署记录（2026-10-30）

最新更新（2026-11-01）：v1.2.0已在原网址正式发布，加入固定正式系统与角色界面。发布前73项回归测试通过，线上8个文件与验收构建逐一校验一致。最新版部署编号、ZIP、SHA-256与验证证据见[RELEASE_1_2_0.md](RELEASE_1_2_0.md)。以下保留首次部署记录。

- 访问地址：https://chainvote-campus-2026.pages.dev/
- 平台：Cloudflare Pages，Direct Upload。
- 项目名称：`chainvote-campus-2026`。
- 发布状态：Cloudflare 页面实际显示 `Success! Your project is deployed to Region: Earth`。
- 发布文件：`C:\Users\i5125\Desktop\实践2\chainvote-cloudflare-pages-20261030.zip`，169494 字节。
- ZIP SHA-256：`D871D3E1D7F544F6C1F625485E61A6CC98EEA18D6EFA6DC3942A3C7579DDB418`。
- 上传内容：8 个公开静态文件（页面、JS、CSS、合约 ABI/字节码和 Conflux 部署配置）；没有上传源码目录、账户备份、私钥、密码、SQLite 数据或 `.env`。

用户自行完成 Cloudflare 登录、邮箱验证及 ZIP 文件选择。随后由浏览器操作提交 Deploy site，确认部署成功，再打开实际的 HTTPS 公网地址验收。浏览器扩展缺少文件 URL 访问权限，因此使用了用户手动选择已准备 ZIP 的方式，没有更改扩展权限。

## 公网网址实测

本次在同一台电脑的 Edge 中打开公网 HTTPS 地址，观察到：

1. 首页成功加载，无需填写合约地址就自动连接到 Conflux eSpace 公共测试网（71），并校验运行字节码。
2. 已有活动 #1 可读，状态为已结束，合资格地址 1、有效票 1、各选项计数 [1, 0]。
3. 活动详情能读取说明、时间、组织方和说明哈希。
4. 点击“独立复核本场结果”完成事件扫描并显示“核验通过 · 链上统计与事件记录一致”。
5. 从公网网页下载核验 JSON，并读取核对内容。

核验记录：

- 合约：`0x32b252b0edbd4699375eFB3E1075fAEa8aEF2EAD`
- 核验快照区块：266501810
- 核验区块哈希：`0xd2c03f6fe2698f707e864aacf388a6cd1d131559e43b4effae752cb65a390b43`
- 合约票数 / 事件票数 / 独立投票地址：1 / 1 / 1
- 选项计数：[1, 0]
- 原始下载报告：[chainvote-public-audit-1.json](browser-retest-20261030/chainvote-public-audit-1.json)

真实浏览器截图：

- [Cloudflare 发布成功](browser-retest-20261030/11-pages-deployed.jpg)
- [公网首页与链上活动](browser-retest-20261030/12-public-home.jpg)
- [公网独立核验通过](browser-retest-20261030/13-public-audit-passed.jpg)

## 使用与后续更新

公开前端由 Cloudflare 托管，链上功能直接连接公共 Conflux RPC，不依赖当前电脑运行 Vite。其他电脑可使用上述公网地址；本次未进行另一台实体设备、另一网络或不同地区的连通性验证。

新域名与原来的 `127.0.0.1:5174` 使用不同的浏览器存储。已有账户需要由用户先在原页面导出加密备份，再在新网址“我的账户”导入；新参与者应创建并备份自己的账户。没有迁移或上传现有钱包备份。

活动 #1 已结束，实际多人投票需创建新活动、添加每位参与者的公开钱包地址、发布后在有效时间内投票。

可选 SQLite 昵称资料服务尚未部署；前端的昵称登录和保存不能因此视为可用。已发布的主要链上读取和核验功能通过实测，本轮没有从新域名发送写入交易。

后续修改源码后执行 `npm.cmd run build`，把最新构建产物重新打包，通过该 Pages 项目的新建部署入口上传。此次是 Direct Upload 发布，修改本机源码不会自动更新公网网站。
