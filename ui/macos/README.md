# `Apple Silicon` 只读看板试用版

挂载安装镜像，将 `GoldMine.app` 拖到“应用程序”，再启动应用。原生窗口左侧列出内置示例和本次打开的报告，右侧显示阶段概览、报告正文或报告数据。通过“文件 → 打开本地报告”或 `⌘O` 选择本机 UTF-8 文本、Markdown 或 JSON 文件。报告以可选择和复制的文本展示，单个文件最多读取 5 MiB。

应用使用 macOS 原生视图。安装包只带应用执行文件和固定演示数据，运行时不启动浏览器或本机接口服务，也不需要 Node.js、Python 或模型凭据。打开报告只读取你选择的本地文件，重开应用后需重新选择。

## 构建与验证

在 `Apple Silicon` Mac 上安装 Xcode 命令行工具和 Node.js 24.14.0。Node.js 只用于构建和测试。

```bash
npm ci --prefix ui
CHROME_BIN='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' npm --prefix ui run test:system
node ui/macos/package.mjs "$HOME/Downloads/GoldMine-ReadOnly-arm64.dmg"
node ui/macos/smoke.mjs "$HOME/Downloads/GoldMine-ReadOnly-arm64.dmg"
```

`GitHub Actions` 在相关拉取请求、手动执行或推送 `macos-preview-*` 标签时构建镜像。任务先复用固定数据浏览器测试，再挂载镜像检查应用启动、原生窗口、内置报告预览、读取本地报告和退出。安装包也会检查是否误带网页运行时。测试通过后上传镜像和 SHA-256 摘要作为工作流产物。第一版只构建 `Apple Silicon`，原生试用版已在 macOS 15.6 上验证。

## 正式分发所需配置

试用镜像使用临时签名。从网上下载的副本可能被 macOS 拦截。正式分发还需要 `Apple Developer Program` 团队、`Developer ID Application` 证书及对应私钥、团队编号和公证凭据。公证凭据可使用受授权的 `App Store Connect` 密钥或对应的苹果账号专用密码。将凭据存入受保护的发布环境，由发布任务导入临时钥匙串，按顺序签应用内的执行文件、应用和镜像，提交公证，附上公证票据并验证后再发布。当前打包流程未接入正式签名、公证或公开发布。参见 [Apple 的公证说明](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)。
