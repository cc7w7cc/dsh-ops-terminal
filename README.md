# dsh-ops-terminal

在 DeepSeek Harness 右侧栏开一个**终端**标签页：连手机、连服务器、连串口，一个面板里全搞定。

## 能干什么

- **USB 直连安卓**：浏览器内 WebUSB + ADB，不经服务器，插线就能进 `sh`
- **SSH**：主机 + 用户名 + 密码，直接进 `bash`
- **ADB (tcpip)**：`adb connect 主机:5555` 后进 shell
- **Telnet / nc**：裸 TCP，任意端口
- **串口**：Web Serial 直连 USB 串口（交换机 console、开发板、UEFI）
- 左侧设备列表：点一下切换会话，同一目标可开多个（`· 2`、`· 3`），双击重连，✕ 断开
- 终端尺寸跟着面板走：拉宽拉窄，远端自动重新排版（SSH window-change / Telnet NAWS / adb shell_v2）
- 鼠标选中即复制
- 底部诊断日志：Host 和浏览器两侧的实时输出

## 安装

DSH 自带插件市场里搜 **dsh-ops-terminal**，或命令行：

```sh
dsh plugin --profile web add github:cc7w7cc/dsh-ops-terminal
```

装完刷新页面，右侧栏 `＋` 里会出现 **终端**（或「手机终端」）卡片。

## 用法

1. 点右侧栏 `＋` → 选「终端」
2. 左栏是连接方式卡片，点开一种，填参数，点「连接」
3. 连上后中间的终端就能直接用；左侧设备列表会多一行，点它切换会话

各方式的表单会记住（主机 / 端口 / 用户名，**密码不保存**），下次打开直接填密码就行。

## 前置条件

- **Chrome / Edge**（WebUSB 和 Web Serial 只有它们有）
- 用 `http://` 内网地址打开 DSH 时，需要在 `chrome://flags/#unsafely-treat-insecure-origin-as-secure` 里把该地址加进白名单并重启浏览器，否则 USB 和串口按钮会提示不可用
- USB 直连要求手机插在**运行浏览器的这台电脑**上，并且手机开了「USB 调试」；首次连接在手机上点「允许」
- SSH 只支持密码登录（不支持密钥）

## 常见问题

**连不上手机 / USB 报错占用**：本机别的程序占了 ADB 接口（`adb` 服务、Android Studio、scrcpy、手机助手）。先 `adb kill-server`，拔插数据线再试。

**串口打不开**：端口被串口助手 / PuTTY / Arduino IDE 占了；Linux 上还有 `brltty` 或 `ModemManager` 会抢 CH340 / PL2303 —— `sudo systemctl stop brltty-udev`。查占用：`lsof /dev/ttyUSB0`。

**点连接后没反应**：把底部抽屉拉开看日志，Host 那边的报错都在里面。

## 限制

- 一次只能连一台 USB 手机
- 密码不落盘，每次要重输
- 串口和 USB 依赖浏览器授权，刷新或重新打开后要重新选设备
- ADB (tcpip) 需要运行 DSH 的主机装了 `adb` 命令

### 需要装什么（按连接方式）

| 连接方式 | 依赖 | 没装会怎样 |
|---|---|---|
| USB 直连（WebUSB） | **什么都不用装**，走浏览器 API | — |
| ADB (tcpip) | 主机要有 `adb`（Android Platform Tools） | 会提示装 platform-tools，其他方式不受影响 |
| SSH | 无（用内置 ssh2） | — |
| Telnet / nc | 无（用 Node 自带网络） | — |
| 串口 | 无（走浏览器 Web Serial） | — |

装 adb：Linux `apt install android-tools-adb`，macOS `brew install android-platform-tools`，Windows 下载 platform-tools 加进 PATH。
- nc 和 ADB tcpip 没有 resize 通道，只能重连后应用新尺寸

## 开发

```sh
npm install
node tools/build.mjs   # 重新打包浏览器端（client/vendor/webadb.js）
```

改了 `client/client.js` 要改 `BUNDLE_VERSION`，免得浏览器用旧缓存。

技术细节（Host 路由、依赖、打包）放在 [DEVELOPMENT.md](./DEVELOPMENT.md)。
