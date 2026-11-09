# Conflux eSpace 公共测试网

新增于 2026-10-29。此网络由第三方运行节点，不需要自建 FISCO 节点或购买节点服务器。它是公链测试网，不是 FISCO 联盟链。

## 网络配置

- 网络：Conflux eSpace Testnet
- Chain ID：71（0x47）
- RPC：https://evmtestnet.confluxrpc.com
- 官方测试币入口：https://efaucet.confluxnetwork.org/
- 区块浏览器：https://evmtestnet.confluxscan.org
- 费用币种：测试 CFX，不是 ETH，不需要真实资金。

官方资料：https://doc.confluxnetwork.org/docs/espace/DeveloperQuickstart/

## 通过已有网页账户部署

1. 在项目目录执行 `npm run dev -- --port 5174`，打开 http://127.0.0.1:5174/?network=conflux 。
2. 在“网络与部署”选择 Conflux eSpace 公共测试网，保存配置。旧 FISCO 地址不能直接作为新网络的合约地址。
3. 在“我的账户”使用已有加密账户，复制当前公开地址；从页面上的官方入口领取测试 CFX，按网站要求由本人完成验证码。
4. 刷新余额。确认当前网络为 Chain ID 71，然后解锁账户。
5. 在“网络与部署”勾选部署确认，点击“在网页部署合约”，核对网络、管理员地址和费用后签名。
6. 等待成功回执。页面校验合约字节码并保存新地址，下载部署记录。用交易哈希到官方测试网浏览器核对。

私钥和账户密码不需要发送给其他人。原 FISCO 配额和历史投票不随账户自动迁移到公共测试网。

## 命令行检查与可选部署

Node.js 24+，项目依赖已安装。使用浏览器账户时，不需要配置命令行私钥。

```powershell
npm run check:conflux -- --account 你的公开地址
```

如果确实使用独立的命令行测试账户，在本地 `.env` 中配置 `DEPLOYER_PRIVATE_KEY`，先给其公开地址领取测试 CFX，再执行：

```powershell
npm run deploy:conflux
npm run verify:conflux
```

不要把私钥放入命令参数、聊天、源码或 `VITE_` 环境变量。`.env` 已被源代码忽略规则排除。部署输出交易哈希后如果等待超时，应先查询该交易；可以用 `npm run deploy:conflux -- --resume 交易哈希` 只恢复验证，不重复发送部署交易。

CLI 仅在成功回执、运行字节码、管理员和部署区块全部核验通过后，生成 `deployments/conflux.json` 和 `public/deployment.conflux.json`。不要手工填入一个尚未部署的地址冒充上链记录。

## 当前验证状态

2026-10-30 公网部署更新：前端已发布到 https://chainvote-campus-2026.pages.dev/ ，并从该 HTTPS 地址实测读取已有活动及完成事件计票核验（快照区块 266501810）。部署证据、原始 JSON、账户迁移方式和未部署的可选资料服务见 [PUBLIC_DEPLOYMENT_20261030.md](PUBLIC_DEPLOYMENT_20261030.md)。

2026-10-30 更新：已直接操作已有 Edge 页面，对公共测试网活动 #1 完成历史回执读取、下载和事件独立复算（1 张合约票 = 1 条事件，快照区块 266499667）。本轮还修复了公共 RPC 日志读取限流导致核验中断的问题。浏览器实测、真实截图、原始下载 JSON 及范围限制见 [BROWSER_RETEST_20261030.md](BROWSER_RETEST_20261030.md)。下文保留 2026-10-29 的部署记录及当时限制，不再将其“流程仍待实测”视为最新结论。

用户已领取测试 CFX，并使用网页账户完成公共测试网部署。网页显示成功，且已读取其下载的 `deployment-conflux.json`：

- 合约地址：`0x32b252b0edbd4699375eFB3E1075fAEa8aEF2EAD`
- 网络：71
- 部署区块：266461800
- 交易：`0xfabebca91181da925b5e3050edfa4c237c574b1c8bc62521c4fb3a7ef0e85b34`
- 管理员：`0x7c876574e1a062D943d8AcD94edc56E9441BfE17`

该地址与原 FISCO 合约相同是正常的：同一部署账户在两个网络中使用相同 CREATE nonce，会得到相同地址；两个网络的状态和投票仍相互独立。本次地址已按该账户 nonce 0 的 CREATE 规则核对。

网页在生成下载记录前检查了成功回执和运行字节码。执行环境独立查询公共 RPC 仍返回 `getaddrinfo ENOTFOUND evmtestnet.confluxrpc.com`，工具也无法访问测试网浏览器，因此这里不声称完成了第二个数据源的独立验证。证据与限制见 `conflux-validation-20261029.json`。公共测试网上的创建、发布、投票和独立计票流程仍待实测。

此前 FISCO 本地链的真实交易证据仅适用于 FISCO，不作为公共测试网部署证明。20 项网络、交易、回执、日志与进程内 EVM 流程测试通过，覆盖主网拦截、链 ID 不匹配、费用、重复投票与独立计票；这也不等同于真实 Conflux 上链。

公共测试网和公共 RPC 适合开发验证，其数据保留、限流和可用性由网络提供方决定。合约部署到公共链不等于网页已公网托管；分享给其他网络的用户时仍需要独立发布网站。
