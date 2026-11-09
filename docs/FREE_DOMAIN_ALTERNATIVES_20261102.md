# 免费域名替代服务实查

日期：2026-11-02（Asia/Seoul）。目标为减少联系人资料要求，并寻找可用于管理员主机后端的稳定免费入口。

## dynv6

- 用户已自行注册账户。实际注册页只显示邮箱、密码和确认密码，无姓名、住址字段。
- 已在账户内创建 `chainvote2026.dynv6.net`；未填写或发布主机IPv4/IPv6地址。
- 管理页仍提示邮箱未确认，域名尚未激活。
- Records页实际Add Record菜单只有A、AAAA、CAA、CNAME、MX、SPF、SRV、TXT，没有NS。
- 官方REST文档也未列出NS。没有验证能把此名称的DNS委派到Cloudflare，不能声称已经接入固定Tunnel。
- 域名创建成功不等于网页或数据库已经可以通过该地址访问。当前没有为它配置访问项目的DNS记录。
- dynv6条款禁止临时邮箱，并说明不保证可用性、闲置账户可能被删除。必须使用本人可用邮箱，按其规则使用。

## DigitalPlat Domains

- 官方主页列出qzz.io、dpdns.org等免费名称，并明确支持外部NS。
- 公共后缀列表列有qzz.io和dpdns.org，为后续Cloudflare接入提供结构条件；并不等于已经取得域名或保证激活。
- 注册入口 `https://dash.domain.digitalplat.org/auth/register` 在本轮停留Cloudflare安全验证页，未绕过验证。
- 实际注册表单、免费名额和可能的后续资料要求尚未查看。隐私声明列有姓名、邮箱和账户/注册资料，不能宣称完全匿名或一定不要求地址。
- 已请求用户自行处理安全验证后再检查表单。本轮未代用户注册或提交个人资料。

## FreeDNS / afraid.org

- 官方提供免费共享子域名及NS记录类型。
- 实际公开注册表单要求First Name、Last Name、UserID、密码、邮箱、验证码和服务声明，未见住址字段。
- 常见共享父域如mooo.com、us.to、uk.to未出现在本轮公共后缀列表精确匹配中，尚未验证可作为Cloudflare Free完整区域接管。不把“支持NS”直接等同于可用固定Tunnel。
- 共享域名生命周期还受其域名所有者影响。

## is-a.dev

- 面向个人网站或非商业软件项目，通过GitHub PR申请；域名申请文件的owner只要求GitHub用户名。
- 官方FAQ说明NS需个案批准，拥有is-a.dev域名不足30天的新用户会被拒绝，自托管也有限制。因此不作为立即完成本机后端固定Tunnel的首选。

## 现有状态

EU.org候选区域仍待验证，未提交EU.org域名申请；原正式站、主机数据库及其接口配置没有因这轮比较而更换。新建dynv6名称未配置IP、未改变原有隧道。

## 主要来源

- [dynv6首页](https://dynv6.com/)、[API](https://dynv6.github.io/api-spec/)、[条款](https://dynv6.com/terms)
- [DigitalPlat](https://domain.digitalplat.org/)、[隐私声明](https://domain.digitalplat.org/privacy-policy/)
- [FreeDNS注册](https://freedns.afraid.org/signup/)、[记录类型](https://freedns.afraid.org/faq/type.php)
- [is-a.dev申请](https://docs.is-a.dev/quickstart/)、[NS限制](https://docs.is-a.dev/faq/)
