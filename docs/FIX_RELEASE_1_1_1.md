# ChainVote v1.1.1 正式发布记录

发布时间：2026-11-01（Asia/Seoul）。

## 正式发布

- 公开网址：https://chainvote-campus-2026.pages.dev/
- Cloudflare Pages 项目：`chainvote-campus-2026`。
- 环境：Production，分支main，Direct Upload。
- 部署编号：`8efbec23-fa39-4815-97bc-0bb466e1008e`。
- 本次部署专属地址：https://8efbec23.chainvote-campus-2026.pages.dev/
- 原Production部署：`992b0a9f-c6fb-4abc-80ee-e5cf166da8fb`，仍保留在部署历史中。
- Cloudflare实际显示“Success! Your site was built and deployed to”，刷新项目列表后确认新Production部署已生效。

用户明确授权上线v1.1.1，并自行完成发布ZIP选择；浏览器操作提交“Save and deploy”，没有新建账户、API密钥或改变浏览器文件访问权限。

## 发布内容

1. 同源标签页用Web Locks协调签名与广播，在锁内重新读取pending nonce，避免并发检查与落盘之间的竞争窗口。
2. 账户页区分尚无账户、账户锁定、账户解锁三种状态。
3. 增加8项回归检查，并调整集成测试时间余量。发布前完整自动化回归61项全部通过，详见[功能验收报告](FULL_ACCEPTANCE_20261101.md)。发布后没有重复声称执行新一轮61项测试。

网页发布包：`releases/chainvote-pages-v1.1.1.zip`，172958字节。

SHA256：`7157f07e12deff928ce74d04ba50883650479f548363b91d410c810397135a0c`。

合约代码和公开部署配置没有改变，没有重新部署合约或发送链上写交易。继续使用Conflux eSpace公共测试网71和既有合约：

`0x32b252b0edbd4699375eFB3E1075fAEa8aEF2EAD`

## 发布后的验证

- 真实Edge浏览器打开正式网址，页面显示`CHAINVOTE v1.1.1`。
- 首页成功连接并校验合约运行字节码，读取两场已结束活动、累计2张有效选票。
- 活动 #2 详情读取正常，选项票数为`[1,0]`。
- 通过独立HTTP读取，将线上全部8个文件逐一与已验收构建的SHA256比较，全部一致；均返回HTTP200。
- 在线编译包包含新的无账户提示和跨标签页广播锁。公开配置仍指向上述既有合约和chainId71。
- 发布后浏览器公开核验活动 #2 通过：快照区块`266701147`，区块哈希`0xe02664b80f44cfbc52c9806ec662fc65602b0e224f994cb1e53873e6b738a5a3`，合约总票/事件复算/独立地址均为1，计数`[1,0]`。结果保存在`release-1.1.1/public-audit.txt`和截图中；只读取历史投票，没有新增选票。

证据：[线上文件核对](release-1.1.1/public-files-verified.json)、[部署记录](release-1.1.1/deployment-browser.json)、[正式部署截图](release-1.1.1/cloudflare-production.jpg)、[上线首页](release-1.1.1/public-home.jpg)。

## 边界

此次发布只上线已经验收的v1.1.1。固定唯一系统入口、开发用Ganache依赖告警处理、公开资料后端、生产安全审计等未包含在本次版本中，继续按[验收报告](FULL_ACCEPTANCE_20261101.md)的待办处理。

同一正式域名下原本机钱包存储未做迁移或清除；本轮没有解锁真实管理员账户，也没有把钱包或私钥上传到Cloudflare。
