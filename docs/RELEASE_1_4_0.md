# ChainVote 1.4.0 公网发布记录

发布及核验日期：2026-11-10（Asia/Seoul）。本次在用户追加“更新公网网站”的授权后，完成主机后端、固定API Worker与正式Pages更新。

## 当前部署

- 正式网站：https://chainvote-campus-2026.pages.dev/
- Pages环境：Production，main。
- Pages部署ID：`aa789acf-3029-4c60-9615-652fb83dc78d`。
- Pages部署地址：https://aa789acf.chainvote-campus-2026.pages.dev/
- 固定API：https://chainvote-host-api.1163557278.workers.dev/
- Worker版本：`5f55ed87-5ddf-40a1-aeea-0ce859b3740d`，100%流量。
- Worker部署ID：`c2278de1-1e60-481a-bc3b-a719266b1cbd`。
- 功能源码提交：`95c8d37`，本地验收和说明提交：`abd840b`。
- 正式合约沿用原Conflux eSpace公共测试网合约；本次无链上写入、部署或权限授予。

## 发布过程

1. 对主机 `data/app.sqlite` 创建SQLite一致性备份，检查完整性为 `ok`。原4条profiles数据与升级前备份逐条一致。
2. 启动v1.4.0主机服务及既有固定隧道，自动增加名册表。SQLite留在管理员主机，没有上传数据库。
3. CLI部署预演通过。现有OAuth权限不足以维护完整VPC绑定，使用用户重新登录后的Cloudflare Quick Edit更新已测试Worker代码。编辑器全选复制结果与本地源码逐字一致。保留现有单一 `HOST_API` VPC服务绑定，没有新增授权或网络范围。
4. 浏览器扩展文件直传因本地文件权限不可用，系统文件选择器自动控制又因无法可靠确认浏览器URL而被工具停止。用户手动选择已检查的v1.4.0 ZIP。
5. 确认Production已选中，8/8文件上传完成后执行Save and deploy，Cloudflare显示Success。刷新项目后生产部署指向本次ID。

## 核验结果

| 检查 | 结果 |
|---|---|
| 正式站8个公开文件 | HTTP200，SHA256全部与本地dist一致 |
| 公共合约编译产物 | SHA256仍为 `992182c05a5e51d511417fd5299c337637eb70a9c942571634522203bf100732` |
| 浏览器正式首页 | 显示v1.4.0、合约已连接，读取原有3场活动和3张选票 |
| 浏览器资料服务 | 显示已连接，可签名登录；原管理账户保持锁定 |
| 固定API健康 | HTTP200，SQLite，dataScope=host |
| 未登录名册和资料 | HTTP401，不返回人员数据 |
| 名册CRUD预检 | HTTP204，GET/POST、PUT/DELETE按路径正确允许 |
| 公网钱包签名会话 | 专用临时无资金账户登录200、绑定本人资料200 |
| 普通账户读取管理名册 | HTTP403 |
| 重放签名挑战 | HTTP401 |
| 非允许来源 | HTTP403 |
| 退出并使用旧会话 | 退出200，旧会话读取401 |
| 数据库文件访问 | HTTP404 |
| 浏览器error日志 | 检查时无记录 |

公开签名测试只生成临时会话，没有创建用户资料，没有使用真实管理钱包，没有发起链上交易。此次没有执行真实组织方的公网名册增删；该流程的隔离环境浏览器和合约集成验证见[本地完整验收](roster-20261110/ACCEPTANCE.md)。

证据在 [public-release-1.4.0](public-release-1.4.0/)：逐文件核验、会话鉴权结果、Worker路由检查及数据库升级摘要。原始截图和主机状态保存在本机 `test-results/public-release-1.4.0/`，不提交钱包、凭证或本机控制令牌。

## 发布包

`releases/chainvote-pages-v1.4.0.zip`，184185字节，只包含8个公开网页文件。

SHA256：`311e08850419696847a87ff90c12af56832b5d245ffd87c0c4a1f7e12207c09d`。

## 使用与运行

解锁管理员或组织方账户后，侧栏显示“人员名册”。首次需添加核实的姓名、地址及可选分组；现有自行填写的资料昵称不会自动转换为核实姓名。创建投票草稿后可从名册勾选人员，确认资格交易，再发布活动。

主机后端保持运行；启动 `npm run fixed:start`，状态 `npm run fixed:status`，停止 `npm run fixed:stop`。当前未配置开机启动。电脑关机、休眠、断网或停止服务后，名册和资料服务不可用，Pages静态网页及公共链读取不依赖主机数据库。

测试客户端和浏览器运行在管理员电脑，经Cloudflare公网路径验证；不作为第二台实体设备或不同网络的独立验收。本系统仍用于公共测试网与课程实践。
