# ChainVote 浏览器复测（2026-10-30）

本轮直接操作用户已有的 Microsoft Edge 页面 `http://127.0.0.1:5174/`，连接 Conflux eSpace 公共测试网（Chain ID 71）。复测使用已有活动 #1 和已有本机网页账户，没有签名发送新交易。

## 浏览器实测结果

| 检查 | 实际观察 |
| --- | --- |
| 活动列表与详情 | 活动 #1 已结束，1 个合资格地址、1 张有效票，选项票数 1、0 |
| 已结束活动投票限制 | 单选框和提交按钮禁用 |
| 状态筛选 | “进行中”显示空结果；“已结束”显示活动 #1 |
| 标题搜索 | 不存在的标题显示空结果；“端到端”匹配活动 #1 |
| 组织方账户解锁 | 已有 test1 账户成功解锁 |
| 我的选票 | 从公共 RPC 检索出活动 #1、选项 #1 的投票事件 |
| 下载回执 | 下载 JSON 与活动、账户、交易哈希、区块高度一致 |
| 已投票账户详情 | 提示“你已完成本场投票，不能重复提交”，按钮禁用；活动同时已结束，此项不替代投票期间的合约拒绝测试 |
| 活动分享链接 | 包含 network=conflux、正确 RPC、合约地址和 election=1；仍是本机地址，不代表已公网托管 |
| 组织方入口 | test1 能看到创建表单、管理员授权入口和已有活动 |
| 重复选项 | 在签名前提示“请填写 2–20 个不重复选项” |
| 签名信息确认 | 展示网络 71、账户、目标合约、标题、选项、时间和测试 CFX 费用上限 |
| 取消签名 | 提示“已取消，未签名或发送交易” |
| 账户切换 | 从已解锁 test1 切换账户后立即锁定 |
| 独立事件计票 | 修复下述 RPC 限流问题后通过，详见原始下载报告 |

## 本轮发现与修复

初次及一次诊断重试均在“独立复核本场结果”遇到 `could not coalesce error`。通过浏览器网络诊断读取到实际 JSON-RPC 响应：

```json
{"code":-32005,"message":"request rate exceeded: Too many requests (exceeds 5), try again after 94ms; see https://doc.confluxnetwork.org/docs/espace/network-endpoints#common-errors for more details"}
```

失败发生于 `eth_getLogs`，不是票数不一致。原逻辑正确地避免将限流错误递归拆成更多区块请求，但会立即终止核验。

`src/chain.js` 已改为：仅对明确的限流错误重试原区间，最多额外重试 3 次，等待 350、700、1400 毫秒；持续限流仍失败，且绝不因限流拆分区间；普通断网仍立即失败。界面将持续限流显示为“公共 RPC 请求过于频繁，请稍后重新核验”。

相关测试覆盖 ethers 嵌套错误、短暂限流后完整恢复、持续限流有界停止、断网不重试以及范围限制的原有拆分逻辑。

## 实际下载的公共测试网证据

- 合约：`0x32b252b0edbd4699375efb3e1075faea8aef2ead`
- 活动：1
- 核验快照区块：266499667
- 核验区块哈希：`0x1d139ec099d1fd6495674e6c1f4732d43eacd68cc3bc98dcbdb2d213e8de6492`
- 合约票数 / 事件票数 / 唯一投票地址：1 / 1 / 1
- 选项计数：[1, 0]
- 投票事件区块：266462950
- 投票交易：`0x23f02bb108463231fd6fe9173cec010f5d27acd20f2b3d9f62c66e97ce4cc0b1`
- 原始网页下载：[chainvote-audit-1.json](browser-retest-20261030/chainvote-audit-1.json)、[vote-receipt-1.json](browser-retest-20261030/vote-receipt-1.json)

截图均来自真实浏览器页面：

1. [独立核验通过](browser-retest-20261030/01-audit-passed.jpg)
2. [历史选票回执](browser-retest-20261030/02-receipt.jpg)
3. [已投票与结束状态](browser-retest-20261030/03-voted-ended.jpg)
4. [重复选项被拒绝](browser-retest-20261030/04-duplicate-options-rejected.jpg)
5. [签名前确认窗口](browser-retest-20261030/05-signing-review.jpg)
6. [取消签名](browser-retest-20261030/06-signing-cancelled.jpg)
7. [最终代码再次核验通过（区块 266500002）](browser-retest-20261030/07-final-audit-passed.jpg)

## 源码检查与范围

- `npm test`：46 项通过、0 失败。
- `npm run build`：Solidity 编译与 Vite 生产构建通过。
- 最后补充“限流绝不进入拆分分支”保护后，相关 RPC / Conflux 测试 11 项再次通过，随后全量 46 项及生产构建也再次通过，原始输出见 [npm-test.txt](browser-retest-20261030/npm-test.txt) 和 [npm-build.txt](browser-retest-20261030/npm-build.txt)。
- 最终代码在浏览器再次核验通过，快照区块 266500002，区块哈希 `0xc5e1a7aeebe00f94aab5132e843dcd2153565a63e2381222834af40484d9c14d`，计数仍为 1 / 1 / 1，各选项仍为 [1, 0]。最终原始下载为 [chainvote-audit-1-final.json](browser-retest-20261030/chainvote-audit-1-final.json)。
- 网页下载事件等待接口曾超时，但文件已实际写入系统 Downloads；已读取并复制上述两个 JSON 到证据目录。

本轮读取并复核了已有公共链投票，没有重做已有活动的创建、名单设置、发布和投票交易，也没有重新部署合约。签名确认测试主动取消，未发送创建交易。当前已有活动已经结束，因此“投票期间重复投票的合约拒绝”和“投票期间无资格地址的合约拒绝”在本轮仅由自动化 EVM 测试覆盖。

QA-无资格测试账户未能用本轮提供的 test1 密码解锁，页面提示“密码不正确，或钱包备份已经损坏”；不能据此判定备份损坏。本轮没有修改、重建或删除该账户。

事件复算使用同一公共 RPC 的日志和区块快照，是独立计票算法验证；不等同于另一个独立节点或第二家数据源的交叉验证。浏览器扩展自身有监听器警告，本轮未将其计为应用错误。

最终选择恢复为 test1，账户保持锁定；不在证据文件记录密码或明文私钥。
