# `Apple Silicon` 本地项目看板试用版

挂载安装镜像，将 `GoldMine.app` 拖到“应用程序”，再启动应用。原生窗口左侧列出本地项目、关联报告、内置示例和本次打开的报告，右侧显示八个阶段卡片、候选问题表、报告正文或报告数据。候选问题表可按关键字和严重度筛选，当前展示随应用附带的示例数据。通过“文件 → 打开本地报告”或 `⌘O` 选择本机 UTF-8 文本、Markdown 或 JSON 文件。报告以可选择和复制的文本展示，单个文件最多读取 5 MiB。

应用使用 macOS 原生视图。安装包只带应用执行文件和固定演示数据，运行时不启动浏览器或本机接口服务，也不需要 Node.js、Python 或模型凭据。直接打开的报告仅在当前会话可见。

点击“添加本地项目”选择目录。应用只统计普通文件名称，忽略隐藏条目和符号链接。最多检查一万个条目，保留前一千个文件名称用于浏览，达到上限时显示限制。项目页可重新清点、写备注并关联本地报告。项目路径、清单、备注和报告路径保存在用户应用支持目录，退出重开仍可读取。源码和报告不会被修改。

窗口左下角的“设置”或快捷键 `⌘,` 可切换外观、选择启动页和查看项目数据位置。外观和启动页保存到当前用户的应用偏好。

## 查看提交或版本变更

添加 Git 仓库的顶层目录，在项目页点击“查看代码变更”。选择“单个提交”，从当前分支最近 40 个本地提交选一个，也可以填写本地提交编号、分支或标签。应用将比较该提交与第一父提交。首次提交与空版本比较。选择“比较两个版本”，点选或填写起始和目标版本，应用直接比较两个版本的文件内容。点击表中的文件，可查看对应的文本差异。表格显示变更类型和增删行数，二进制文件用短横线表示无法统计行数。重命名显示为删除和新增。

应用通过 macOS 系统 Git 读取本地对象，不切换分支、不修改索引或工作目录，也不下载缺少的提交对象。单次输出超过 4 MiB 或读取超时会报错。此窗口提供确定性差异审阅，没有连接模型或启动审计。

## 使用依赖

| 操作 | 需要的工具 |
|---|---|
| 打开应用、查看报告、项目管理和文件清点 | 系统自带的 macOS 框架 |
| 查看提交或版本差异 | 苹果命令行工具提供的 Git |
| 构建安装镜像和运行打包测试 | 苹果命令行工具和指定版本的 `Node.js` |

设置页显示系统版本工具是否可用。缺少 Git 时，应用提示如何准备依赖，报告和文件清点仍可使用。需要时可按 [Apple 命令行工具安装说明](https://developer.apple.com/documentation/xcode/installing-the-command-line-tools) 手动安装。Mac 版这些功能均不调用 `Claude Code`，无需在使用者电脑配置模型凭据。

## 构建与验证

在 `Apple Silicon` Mac 上安装 Xcode 命令行工具和 Node.js 24.14.0。Node.js 只用于构建和测试。

```bash
npm ci --prefix ui
CHROME_BIN='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' npm --prefix ui run test:system
node ui/macos/package.mjs "$HOME/Downloads/GoldMine-ReadOnly-arm64.dmg"
node ui/macos/smoke.mjs "$HOME/Downloads/GoldMine-ReadOnly-arm64.dmg"
```

`GitHub Actions` 在相关拉取请求、手动执行或推送 `macos-preview-*` 标签时构建镜像。任务先复用固定数据浏览器测试，再挂载镜像检查应用启动、原生窗口、内置报告预览、本地报告、目录清点、报告关联、备注持久化和退出。安装包也会检查是否误带网页运行时。测试通过后上传镜像和 SHA-256 摘要作为工作流产物。第一版只构建 `Apple Silicon`，原生试用版已在 macOS 15.6 上验证。

## 正式分发所需配置

试用镜像使用临时签名。从网上下载的副本可能被 macOS 拦截。正式分发还需要 `Apple Developer Program` 团队、`Developer ID Application` 证书及对应私钥、团队编号和公证凭据。公证凭据可使用受授权的 `App Store Connect` 密钥或对应的苹果账号专用密码。将凭据存入受保护的发布环境，由发布任务导入临时钥匙串，按顺序签应用内的执行文件、应用和镜像，提交公证，附上公证票据并验证后再发布。当前打包流程未接入正式签名、公证或公开发布。参见 [Apple 的公证说明](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)。
