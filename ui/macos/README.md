# `Apple Silicon` 只读看板试用版

挂载安装镜像，将 `GoldMine.app` 拖到“应用程序”，再启动应用。主窗口展示随包附带的固定演示数据。通过“文件 → 打开报告”选择本机 UTF-8 文本、Markdown 或 JSON 文件，应用会在独立窗口以文本方式展示，单个文件最多读取 5 MiB。退出应用会关闭本机只读服务。

应用附带界面静态资源、固定接口快照和运行时。它只监听本机回环地址，不带审计或模型执行入口。打开本地报告不会写入看板、上传文件或加载报告中的网络资源。浏览器演示和本地文本查看不需要安装 Python 或 Node.js。

## 构建与验证

在 `Apple Silicon` Mac 上安装 Xcode 命令行工具和 Node.js 24.14.0。打包默认从 `Node.js` 发行目录读取许可证。若安装路径不同，可用 `NODE_DISTRIBUTION_LICENSE` 指定与所用发行版本对应的文件。

```bash
npm ci --prefix ui
CHROME_BIN='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' npm --prefix ui run test:system
node ui/macos/package.mjs "$HOME/Downloads/GoldMine-ReadOnly-arm64.dmg"
node ui/macos/smoke.mjs "$HOME/Downloads/GoldMine-ReadOnly-arm64.dmg"
```

`GitHub Actions` 在相关拉取请求、手动执行或推送 `macos-preview-*` 标签时构建镜像。任务先复用固定数据浏览器测试，再挂载镜像检查应用启动、内置报告预览、读取本地报告和退出后端口关闭。测试通过后上传镜像和 SHA-256 摘要作为工作流产物。第一版只构建 `Apple Silicon`，已验证的版本见交付记录。

## 正式分发所需配置

试用镜像使用临时签名。从网上下载的副本可能被 macOS 拦截。正式分发还需要 `Apple Developer Program` 团队、`Developer ID Application` 证书及对应私钥、团队编号和公证凭据。公证凭据可使用受授权的 `App Store Connect` 密钥或对应的苹果账号专用密码。将凭据存入受保护的发布环境，由发布任务导入临时钥匙串，按顺序签应用内的执行文件、应用和镜像，提交公证，附上公证票据并验证后再发布。当前打包流程未接入正式签名、公证或公开发布。参见 [Apple 的公证说明](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)。
