# ChainVote 2.0.0 · Flutter

当前发布工程位于 flutter/，与原网页共享 D1 和 Conflux 测试网。android/ 与 windows/ 下的旧版 WebView 工程只用于历史版本维护，2.0 不依赖它们。上线前请保留 1.0 的本机加密钱包备份，升级不会自动读取浏览器存储。新客户端使用系统身份验证锁定当前会话，提醒仅在应用运行时触发。私钥和密码不写入普通偏好存储，创建和导入的本机钱包以加密 JSON 保存。

## 构建

使用 Windows 上的 Flutter 3.47.2、Dart 3.13.2、VS 2026 C++ 工具和 Android SDK 36、NDK 28.2、CMake 3.22.1、JBR。在 ASCII 路径构建，flutter pub get 后检查本地插件链接。assets 下的合约 JSON 必须与仓库 public/ 中的正式部署一致。

- Windows 执行 flutter build windows --release，设置 CV_CRT 为 Visual Studio 的 x64 CRT 重分发目录。用 NSIS 3.11 的 makensis /INPUTCHARSET UTF8 portable.nsi 生成免安装 EXE。
- Android 执行 flutter build apk --release 生成通用包。用上级目录的 sign-flutter.ps1 -UnsignedApk 指向未签名 APK。仅使用原 Windows 用户和原签名密钥。签名证书 SHA-256 为 97edf159b5e4f23dcfdc9269ba7c417d4fd210ed94d1f8606824d169098b0e43。
- 在 Flutter 工程执行 flutter test test/live_test.dart 只读验证固定合约。node test/run-evm.cjs 后面传仓库绝对路径，可针对隔离链测试签名、资格、发布、投票、重复投票和核验。
- 两个成品放入仓库 releases/clients。仓库根目录执行 npm run build 和 node clients/package-pages.mjs。该脚本同时生成 clients/apk-manifest.json 和新发布目录。functions/download/[file].js 用同一清单按序流式传输签名后的原 APK，支持续传。务必用同一批资源和函数一起发布。按 docs/CLOUD_D1.md 发布并下载复核文件摘要。

## 1.0 历史维护说明

# ChainVote 客户端构建与发布

客户端 v1.0.0 固定连接 https://chainvote-campus-2026.pages.dev/ 。登录、报名和投票使用公网版，首次启动和后续使用都需要网络。浏览器、Android WebView 与 Windows WebView2 使用不同的本地存储。客户端没有 MetaMask 扩展。请在更换设备或清理应用数据前下载并验证钱包备份。

## Windows 构建机

在项目根目录使用 PowerShell 7。先安装 Node.js 24 和项目依赖。构建文件位于 `releases/clients`，只发布 APK 和 EXE。

- Android 使用 Android Studio JBR、Android SDK 36、Build Tools 36.0.0。设置 ANDROID_HOME，运行 `./clients/build-android.ps1`。初次构建会生成签名材料，之后必须沿用同一签名才能覆盖安装。发布前核对 apksigner 输出，v1.0.0 证书的 SHA-256 为 `97edf159b5e4f23dcfdc9269ba7c417d4fd210ed94d1f8606824d169098b0e43`。
- 请妥善保管 `data/android-release` 中的密钥。当前密码由 Windows DPAPI 保护，绑定当前用户环境。更换电脑或重装前需要另外安排安全、可恢复的离线备份。不要上传签名材料到 Git、Pages 或共享下载目录。
- Windows 使用 .NET Framework 编译器、微软 WebView2 SDK 和 NSIS。运行 `./clients/build-windows.ps1`。脚本按固定哈希校验构建依赖。成品按普通用户权限运行，运行时释放依赖到临时目录，WebView 数据保留在用户本地应用数据目录。当前未配置 Windows 代码签名证书。

## 发布

只更新网页时复用已有发布文件。更新原生功能时增加 Android versionCode 和版本号，同步更新两个构建脚本、Windows 版本资源、下载页和打包脚本中的文件名。不要用不同签名的文件覆盖同名 APK。

运行 `npm run build` 和 `node clients/package-pages.mjs`，用输出的新目录按[云端部署步骤](../docs/CLOUD_D1.md)发布。上线后从下载页分别下载两份文件并核对 SHA-256。测试时不要提供真实钱包私钥。
