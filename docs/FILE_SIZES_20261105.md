# ChainVote 文件大小清单

统计时间：2026-11-05T06:57:45.576Z（UTC）。
口径：逻辑文件字节数；1 KiB = 1024 B，1 MiB = 1024 KiB。仅统计大小，不读取私有配置内容。

## 汇总

| 范围 | 大小 |
|---|---:|
| src + contracts + server + Worker程序（27文件） | 164.92 KiB |
| 业务目录 + 脚本 + 配置 + 自动测试（68文件） | 262.68 KiB |
| 上项加根目录入口、配置与说明（79文件） | 345.05 KiB |
| 整个工作目录，含依赖、环境、工具、测试产物 | 1.12 GiB |

## 目录总量

| 目录 | 文件数 | 大小 |
|---|---:|---:|
| `src/` | 19 | 142.80 KiB |
| `contracts/` | 1 | 6.14 KiB |
| `server/` | 6 | 12.19 KiB |
| `workers/` | 6 | 16.10 KiB |
| `scripts/` | 21 | 29.01 KiB |
| `config/` | 2 | 165 B |
| `test/` | 15 | 67.63 KiB |
| `public/` | 4 | 38.01 KiB |
| `deployments/` | 3 | 1.65 KiB |
| `artifacts/` | 2 | 48.80 KiB |
| `dist/` | 11 | 483.95 KiB |
| `releases/` | 4 | 686.80 KiB |
| `data/` | 34 | 965.98 KiB |
| `docs/` | 359 | 5.80 MiB |
| `test-results/` | 433 | 70.18 MiB |
| `infra/` | 336 | 483.55 MiB |
| `tools/` | 1638 | 222.78 MiB |
| `node_modules/` | 11011 | 357.78 MiB |
| `.openai/` | 1 | 106 B |

workers目录总量含此前生成的部署预演文件，目录根部4个程序/配置文件合计4869 B。data包含运行数据、私有配置及备份，不作为公开源码上传。

## 主要文件

| 文件 | 字节数 | 大小 |
|---|---:|---:|
| `src/access.js` | 3391 | 3.31 KiB |
| `src/chain.js` | 10855 | 10.60 KiB |
| `src/confirm-dialog.js` | 1259 | 1.23 KiB |
| `src/main.js` | 72713 | 71.01 KiB |
| `src/networks.js` | 2124 | 2.07 KiB |
| `src/profile-ui.js` | 1801 | 1.76 KiB |
| `src/receipt.js` | 1264 | 1.23 KiB |
| `src/recovery-service.js` | 1163 | 1.14 KiB |
| `src/recovery.js` | 2539 | 2.48 KiB |
| `src/role-ui.js` | 7260 | 7.09 KiB |
| `src/rpc-provider.js` | 2493 | 2.43 KiB |
| `src/site-policy.js` | 288 | 288 B |
| `src/style.css` | 16855 | 16.46 KiB |
| `src/system-policy.js` | 2718 | 2.65 KiB |
| `src/transaction.js` | 2328 | 2.27 KiB |
| `src/tx-journal.js` | 2921 | 2.85 KiB |
| `src/ui-state.js` | 1626 | 1.59 KiB |
| `src/wallet-ui.js` | 6144 | 6.00 KiB |
| `src/wallet-vault.js` | 6490 | 6.34 KiB |
| `contracts/CampusVoting.sol` | 6283 | 6.14 KiB |
| `server/app.mjs` | 8133 | 7.94 KiB |
| `server/backup.mjs` | 528 | 528 B |
| `server/index.mjs` | 339 | 339 B |
| `server/local-faucet.mjs` | 1000 | 1000 B |
| `server/public-files.mjs` | 1582 | 1.54 KiB |
| `server/security.mjs` | 897 | 897 B |
| `workers/host-gateway.mjs` | 3881 | 3.79 KiB |
| `workers/wrangler.code-only.jsonc` | 270 | 270 B |
| `workers/wrangler.example.jsonc` | 333 | 333 B |
| `workers/wrangler.jsonc` | 385 | 385 B |
| `scripts/backup-host.mjs` | 416 | 416 B |
| `scripts/check-fisco.mjs` | 630 | 630 B |
| `scripts/compile.mjs` | 1375 | 1.34 KiB |
| `scripts/conflux.mjs` | 5228 | 5.11 KiB |
| `scripts/deploy.mjs` | 1887 | 1.84 KiB |
| `scripts/fixed-host-status.cmd` | 62 | 62 B |
| `scripts/host-common.mjs` | 1443 | 1.41 KiB |
| `scripts/host-demo.mjs` | 4669 | 4.56 KiB |
| `scripts/host-fixed.mjs` | 5216 | 5.09 KiB |
| `scripts/host-status.cmd` | 61 | 61 B |
| `scripts/local-chain.mjs` | 722 | 722 B |
| `scripts/package-pages.ps1` | 1262 | 1.23 KiB |
| `scripts/seed-local.mjs` | 3139 | 3.07 KiB |
| `scripts/start-fisco.mjs` | 704 | 704 B |
| `scripts/start-fixed-host.cmd` | 61 | 61 B |
| `scripts/start-host-demo.cmd` | 59 | 59 B |
| `scripts/start-host.mjs` | 465 | 465 B |
| `scripts/start-local.mjs` | 1274 | 1.24 KiB |
| `scripts/stop-fixed-host.cmd` | 60 | 60 B |
| `scripts/stop-host-demo.cmd` | 59 | 59 B |
| `scripts/verify.mjs` | 911 | 911 B |
| `config/backend.public.json` | 69 | 69 B |
| `config/host.example.json` | 96 | 96 B |
| `test/acceptance-regressions.test.mjs` | 5419 | 5.29 KiB |
| `test/conflux-flow.test.mjs` | 4112 | 4.02 KiB |
| `test/conflux.test.mjs` | 3602 | 3.52 KiB |
| `test/contract.test.mjs` | 8268 | 8.07 KiB |
| `test/embedded-flow.test.mjs` | 4246 | 4.15 KiB |
| `test/fisco-logs.test.mjs` | 1856 | 1.81 KiB |
| `test/fisco.test.mjs` | 2718 | 2.65 KiB |
| `test/fixed-gateway.test.mjs` | 4076 | 3.98 KiB |
| `test/host-backend.test.mjs` | 10384 | 10.14 KiB |
| `test/receipt.test.mjs` | 1488 | 1.45 KiB |
| `test/role-system.test.mjs` | 8302 | 8.11 KiB |
| `test/rpc.test.mjs` | 2347 | 2.29 KiB |
| `test/server.test.mjs` | 2509 | 2.45 KiB |
| `test/stability.test.mjs` | 6476 | 6.32 KiB |
| `test/wallet.test.mjs` | 3449 | 3.37 KiB |
| `index.html` | 426 | 426 B |
| `recovery.html` | 1058 | 1.03 KiB |
| `diagnostics.html` | 2895 | 2.83 KiB |
| `verification.html` | 5447 | 5.32 KiB |
| `package.json` | 1907 | 1.86 KiB |
| `package-lock.json` | 66434 | 64.88 KiB |
| `vite.config.js` | 501 | 501 B |
| `README.md` | 4000 | 3.91 KiB |
| `.env.example` | 397 | 397 B |
| `.gitignore` | 202 | 202 B |
| `LICENSE` | 1079 | 1.05 KiB |
| `data/app.sqlite` | 28672 | 28.00 KiB |
| `public/contract.json` | 37652 | 36.77 KiB |
| `public/deployment.conflux.json` | 654 | 654 B |
| `releases/chainvote-pages-v1.3.0.zip` | 179656 | 175.45 KiB |
