# dsh-phone-tab

给 DeepSeek Harness 的**右侧栏**加一个「手机」标签页，定位是**运维终端**工具：
在面板里连一台安卓机或一台服务器，开一个 xterm 终端；**USB 直连**走浏览器内的
WebUSB + ADB（不经服务器），网络模式由 Host 侧转发字节。

## 界面

| 区域 | 说明 |
|---|---|
| 设备栏（左） | 可拖动调宽（拖到最左会收起），宽度记在 `localStorage`。上半是已连接设备列表（点击切换终端，`✕` 断开），下半是**手风琴卡片**：五种连接方式各一张卡，默认全部收起只显示「箭头 + 名称 + 说明」，点开才展开该方式自己的表单与「连接」按钮，同时只展开一张 |
| 终端（中） | xterm.js；USB 用 ADB `shell:` PTY，网络模式走 `/phone-tab/net` 的 WebSocket 转发 |
| 诊断抽屉（底） | 没有按钮：拖动终端与抽屉之间的横条打开/收起，高度记在 `localStorage`；显示 bundle 日志、Host 日志环（`/dsh-phone/logs`）与错误信息 |

## 五种连接方式

| 方式 | 页面标识 `kind` | 链路 | 说明 |
|---|---|---|---|
| USB 直连 | `adb` | 浏览器内 WebUSB + ADB | 不经过服务器，需要 Chrome/Edge 与安全上下文 |
| ADB (tcpip) | `adbtcp` | Host 侧 `adb connect host:5555` 后 `adb -s serial shell -tt` | 需要跑 DSH 的主机装有 `adb` |
| SSH | `ssh` | Host 侧 `ssh2`，密码认证（表单填用户名/密码） | 只支持密码，不支持私钥；默认用户 `root`，端口 22 |
| Telnet | `telnet` | Host 侧裸 TCP 转发，页面里跑终端 | 不解释协议字节 |
| nc | `nc` | Host 侧裸 TCP 转发 | 任意端口 |

文本类会话（ssh/telnet/nc）在页面里用 `xterm` 渲染，页面输协议，Host 只搬字节。

每张卡片的表单数据各自独立，按方式存在 `localStorage` 的 `dsh-phone-tab:form:<kind>`
（只存 host/port/user，**密码不落盘**）：SSH 里填了主机和用户名，切到 Telnet 看到的是
Telnet 自己那组空字段，切回 SSH 数据还在。非 USB 方式的「主机」为空时「连接」按钮禁用
（悬停提示「先填写主机地址」）；「端口」留空时用该方式的默认端口（ssh 22、adbtcp 5555、
telnet/nc 23）。

## 路由（Host 侧）

| 路由 | 方法 | 鉴权 | 说明 |
|---|---|---|---|
| `/dsh-phone/webadb.js` | GET/HEAD | required | 打包好的 WebUSB + ADB + xterm 栈（约 404 KB），`cache-control: no-store`；文件缺失返回 500 |
| `/dsh-phone/probe` | GET | required | 返回 `{ ok, bundleBytes }`，检查打包文件是否存在 |
| `/dsh-phone/logs` | GET | required | Host 日志环形缓冲（最多 200 行） |
| `/phone-tab/net` | WebSocket | required | 字节转发，承载 ssh / adb tcpip / telnet / nc；首帧为 JSON 控制帧 `{ kind, host, port, user, password, cols, rows }`，之后是二进制字节；还校验 Origin 与 Host 同源 |
| `/dsh-phone/shot` | GET | required | 网络模式截图：`?host=&port=` → Host 侧执行 `adb -s host:port exec-out screencap -p` 返回 PNG（超时 12s，失败 502） |
| `/dsh-phone/tap` | GET | required | 网络模式点击：`?host=&port=&x=&y=` → `adb -s host:port shell input tap x y` |

## 前置条件

1. **Chrome / Edge**：Firefox、Safari 没有 WebUSB。
2. **WebUSB 需要安全上下文**：只有 `https://` 或 `http://localhost` 直接可用。
   用内网 `http://` 地址打开时，在 `chrome://flags/#unsafely-treat-insecure-origin-as-secure`
   里填入该地址并重启浏览器（等价于启动参数
   `--unsafely-treat-insecure-origin-as-secure=http://<host>:<port>`）。
3. **USB 直连要求手机插在运行浏览器的这台电脑上**，并在手机上打开
   「开发者选项 → USB 调试」；首次连接在手机上点「允许」。
4. **USB 接口被占用**时（本机 `adb` 服务、Android Studio、scrcpy 等）先执行
   `adb kill-server`，再拔插数据线重试。
5. 网络模式里 ADB (tcpip) 依赖 Host 上的 `adb` 命令（`lib/index.js` 里用 `spawn('adb', …)`）。

## 依赖

Host 侧（`dependencies`，别人 `dsh plugin add` 时会自动安装）：

| 包 | 用途 |
|---|---|
| `ws` | `/phone-tab/net` 的 WebSocket 服务端 |
| `ssh2` | SSH 连接（密码 + keyboard-interactive） |

打包用（`devDependencies`，浏览器端代码由 esbuild 打进 `client/vendor/webadb.js`，运行时不需要）：

| 包 | 用途 |
|---|---|
| `@yume-chan/adb`、`@yume-chan/adb-daemon-webusb`、`@yume-chan/adb-credential-web` | 浏览器内 ADB + WebUSB |
| `@xterm/xterm`、`@xterm/addon-fit` | 终端渲染 |
| `esbuild` | 打包 `tools/entry.js` |

## 安装与重新打包

```sh
dsh plugin --profile web add /path/to/dsh-phone-tab
```

修改 `tools/entry.js` 或升级 `devDependencies` 后重新打包：

```sh
npm install
node tools/build.mjs      # → client/vendor/webadb.js（同时生成 tools/generated-xterm-css.js）
```

页面按 `BUNDLE_VERSION` 给脚本 URL 加查询串，并配合 `no-store`，避免用到旧包。

## 已知限制

- **投屏（屏幕画面）已删除**：原来的截图轮询与 H.264 流在这类 ROM 上太慢 / 不可用，
  面板只保留终端与诊断日志，bundle 也不再导出 `frame` / `startVideo` / `screenshot` 等
  投屏时代的接口（只留 `support`、`logs`、`note`、`startTerminal`、`Terminal`、`FitAddon`、
  `xtermCss`、`pickUsbDevice`、`attach`、`close`）。Host 侧仍登记 `/dsh-phone/shot`、
  `/dsh-phone/tap`，但界面不再调用。
- 卡片的表单持久化只在 `localStorage` 里保存 host / port / user：密码每次都要重新输入。
- **WebUSB 只能连插在本机的手机**；远程设备请用网络模式（ADB tcpip / SSH / Telnet / nc）。
- 一次只连一台 USB 手机（单个 ADB handle）。
- USB 终端的 PTY 尺寸在启动时固定（`stty rows/cols`），之后不再向设备发 resize；
  网络模式在打开时发送一次 `cols`/`rows`。
- 网络模式下终端 `stop` 只关 WebSocket，Host 侧的 `ssh`/`adb` 子进程随连接关闭而结束。
- 依赖 Host 侧的可执行文件：`adb`（ADB tcpip / shot / tap）。
