# Git 源码仓库说明

本仓库从当前已完成的 ChainVote v1.3.0 快照建立真实 Git 历史。此前开发阶段没有 Git 提交记录，不补造或回填历史日期。

## 纳入范围

- 前端、智能合约、主机后端、Cloudflare Worker、配置示例及运行脚本。
- npm 依赖清单和锁定文件。
- 自动测试、文字文档、公开链上的部署/交易信息及可公开的验收数据。
- 当前正式系统的公开网络、合约和 API 配置。公开地址、交易哈希、Cloudflare 资源 ID 不作为认证凭证使用。

## 留在本机的内容

- `data/`：SQLite、备份、主机配置、隧道凭证和私有控制状态。
- `.env`及其他真实环境文件、私钥/证书/钱包文件。
- `node_modules/`、`tools/`、`dist/`、`artifacts/`、`test-results/`和FISCO节点运行目录。
- `releases/`中的生成ZIP，以及原始验收截图和域名注册过程的资料。
- 应用辅助状态目录与首次部署使用的临时Worker配置。

这些文件保留在原位置，建立仓库不会删除或移动它们。历史文档中的本地截图及夹具链接，在仅克隆源码的环境中可能不可用。

## 克隆后的验证

使用Node.js24或更新版本，在项目目录运行：

```powershell
npm ci
npm run build
npm test
```

`npm run dev`使用固定正式Conflux测试网配置；独立网络实验使用`npm run dev:maintenance`。

主机公网资料服务还需要自行准备官方cloudflared程序，并通过自己的Cloudflare账户配置隧道。程序位置为`tools/cloudflared/cloudflared.exe`；主机私有配置及凭证按`HOST_BACKEND_SETUP.md`准备，不能从源码仓库恢复真实凭证。普通前端开发无需这些私有配置。

如需Wrangler部署工具，可在独立工具目录安装官方npm包；本项目已验证Wrangler4.156.1及@napi-rs/keyring1.3.0。`workers/wrangler.jsonc`保存当前配置，使用其他Cloudflare账户时需要替换资源ID。部署所需授权与配置文件分开管理。

## 版本和可见性

本次目标为GitHub私人仓库。应用的版本号、网页发布包、公开链部署和Git提交是不同记录；向源码仓库推送不会自动重新发布Pages或部署合约。
