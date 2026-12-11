# 💧 水滴伴 (WaterBuddy)

一个跨平台（**Windows / macOS / Ubuntu**）的轻量喝水提醒桌面软件：到规定时间自动在系统消息通知栏弹窗提醒，常驻系统托盘后台运行（**无需挂着命令行**），并内置 4 套可实时切换的透明桌面宠物。

---

## ✨ 功能特性

- **真正跨平台双击即用**：基于 Electron + `electron-builder`，支持打包产出：
  - **Windows**：NSIS 一键安装程序（`.exe`）与免安装绿色便携版（`portable.exe`）
  - **macOS**：Apple Silicon (`arm64`) 与 Intel (`x64`) 通用 `.dmg` 安装镜像
  - **Ubuntu / Linux**：`.deb` 安装包（双击软件中心安装，自动出现在应用菜单）与免安装 `.AppImage`
- **双模式定时提醒（可任选或同时开启）**
  - **按间隔提醒**：自由设置间隔分钟（支持 `20/30/45/60/90` 分钟快捷按钮）。
  - **固定时间点提醒**：按每日 `HH:MM` 准时提醒（如 `09:30, 11:00, 14:30, 16:30, 20:00`）。
- **免打扰时段 & 稍后提醒**：支持跨午夜免打扰（如 `22:30`–`08:30`），结束免打扰后平滑恢复计时。
- **原生系统通知栏 + 轻柔提示音**：接入各平台原生通知中心（Windows 操作中心、macOS 通知中心带交互按钮、Ubuntu GNOME 通知栏），并内置跨平台 WebAudio 轻柔水滴提示音。
- **四套可爱透明桌面宠物（实时切换）**
  - **💧 软萌水滴**：矢量绘制，会眨眼、呼吸和撒星光。
  - **🎀 可爱小雫**：冰蓝双马尾水系少女，5 套情绪立绘。
  - **🦋 清冷瑞秋**：淡冰蓝长直发清冷少女，5 套情绪立绘与专属清冷台词。
  - **💎 银发星姬**：银白长发绯红眼眸的未来风少女，5 套情绪立绘与专属元气台词。
  - 支持鼠标左键拖动（自动记忆位置）、双击直接记录一杯水、右键菜单随时切换形象。
- **系统托盘后台常驻 & 开机静默自启**：关闭主窗口后自动隐藏到系统托盘，零终端窗口挂起。

---

## 🚀 开发运行与本地打包

```bash
cd /home/ray/my_project/water-buddy

# 安装依赖（推荐 Node.js 20/22 LTS）
npm install

# 运行单元测试
npm test

# 开发启动
npm start
# 或直接带指定桌宠启动
./run.sh --pet --theme blue-rachel
```

### 打包安装包

```bash
# 在 Ubuntu / Linux 上打包 .deb 与 .AppImage（产物在 dist/ 目录）
npm run build:linux

# 在 Windows 上打包 .exe 安装包与便携版
npm run build:win

# 在 macOS 上打包 Apple Silicon & Intel .dmg
npm run build:mac
```

### ☁️ 一键自动产出 Windows / macOS / Ubuntu 三端安装包（GitHub Actions）

仓库已内置 [.github/workflows/release.yml](file:///home/ray/my_project/water-buddy/.github/workflows/release.yml)：
1. 将本仓库推送到 GitHub。
2. 推送版本标签（例如 `git tag v0.2.0 && git push origin v0.2.0`），或在 GitHub 网页 Actions 中手动点击 **Run workflow**。
3. GitHub Actions 会自动在 `ubuntu-latest`、`windows-latest`、`macos-latest` 三台云端构建机上并行跑通测试并生成三端安装包，推送标签时自动发布到 **GitHub Releases** 供任何人直接下载双击使用！

> **首次打开提示（未购买商业代码签名证书时）**：
> - **macOS**：首次打开如提示「无法验证开发者」或「已损坏」，在「应用程序」中右键点击 WaterBuddy 选择「打开」，或在终端运行一次 `xattr -cr /Applications/WaterBuddy.app` 即可。
> - **Windows**：如弹出 SmartScreen 蓝色提示，点击「更多信息」→「仍要运行」即可。

---

## 🏗️ 项目结构

```text
water-buddy/
├── package.json                       # Electron 与三端打包配置 (win/mac/linux)
├── .github/workflows/release.yml      # 三端自动构建与 Release 工作流
├── assets/
│   ├── icons/                         # PNG / ICO / SVG 应用图标与高亮托盘图标
│   └── pets/                          # 二次元美少女 5 情绪透明立绘资源
│       ├── anime-girl/                # 可爱小雫（idle/happy/reminding/thirsty/sleeping）
│       ├── blue-rachel/               # 清冷瑞秋（idle/happy/reminding/thirsty/sleeping）
│       └── silver-star/               # 银发星姬（idle/happy/reminding/thirsty/sleeping）
├── src/
│   ├── core/                          # 纯 JS 领域层（零 Electron 依赖，全单测覆盖）
│   │   ├── config.js                  # 配置读写、校验与持久化
│   │   ├── state.js                   # 每日饮水统计与宠物情绪状态机
│   │   ├── scheduler.js               # 定时调度引擎（间隔 / 固定时间 / 免打扰 / 稍后提醒）
│   │   └── themes.js                  # 桌宠主题元数据与专属人设台词
│   ├── main/                          # Electron 主进程（单实例、托盘、通知、自启、窗口管理）
│   ├── preload/                       # 安全 contextBridge 预加载桥接
│   └── renderer/
│       ├── dashboard/                 # 现代水滴风主仪表盘与形象卡片设置页
│       └── pet/                       # 透明无边框置顶桌宠舞台（60fps 动效 + 气泡）
└── tests/                             # Node 原生单元测试套件
```
