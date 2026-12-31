# 开发说明

## 结构

```
lib/index.js          Host 半体：路由、日志环、WS 字节转发、SSH/ADB 子进程
client/client.js      Client 半体：React 面板、xterm 终端、WebUSB/Web Serial
tools/entry.js        浏览器端打包入口（ADB + xterm 逻辑）
tools/build.mjs       esbuild 打包脚本
client/vendor/webadb.js  打包产物（约 404 KB）
```

## Host 路由

| 路由 | 方法 | 鉴权 | 说明 |
|---|---|---|---|
| `/dsh-ops-terminal/webadb.js` | GET/HEAD | required | 打包好的 WebUSB + ADB + xterm 栈，`cache-control: no-store` |
| `/dsh-ops-terminal/probe` | GET | required | `{ ok, bundleBytes }` |
| `/dsh-ops-terminal/logs` | GET | required | Host 日志环（最多 200 行），支持 `?since=` 增量 |
| `/ops-terminal/net` | WebSocket | required | 字节转发；首帧 JSON 控制帧 `{ kind, host, port, user, password, cols, rows }`，之后二进制；后续控制帧 `{ resize: { cols, rows } }` |
| `/dsh-ops-terminal/shot` | GET | required | 网络模式截图（界面已不用） |
| `/dsh-ops-terminal/tap` | GET | required | 网络模式点击（界面已不用） |

## 依赖

Host 侧（`dependencies`）：

| 包 | 用途 |
|---|---|
| `ws` | `/ops-terminal/net` WebSocket 服务端 |
| `ssh2` | SSH（密码 + keyboard-interactive） |

打包用（`devDependencies`，运行时不需要）：

| 包 | 用途 |
|---|---|
| `@yume-chan/adb`、`@yume-chan/adb-daemon-webusb`、`@yume-chan/adb-credential-web` | 浏览器内 ADB + WebUSB |
| `@xterm/xterm`、`@xterm/addon-fit` | 终端渲染 |
| `esbuild` | 打包 `tools/entry.js` |

## 打包

```sh
npm install
node tools/build.mjs      # → client/vendor/webadb.js + tools/generated-xterm-css.js
```

页面按 `BUNDLE_VERSION` 给脚本 URL 加查询串，配合 `no-store` 避免旧包。

## 浏览器端导出

`window.__DSH_WEBADB` 只保留：`support`、`logs`、`note`、`startTerminal`、`Terminal`、
`FitAddon`、`xtermCss`、`pickUsbDevice`、`attach`、`close`。

## 终端尺寸同步

- SSH：`ssh2` 的 `setWindow(rows, cols)` → `window-change`
- Telnet：NAWS（`IAC SB 31 cols_hi cols_lo rows_hi rows_lo IAC SE`）
- USB：`shell_v2` 的 `WindowSizeChange`（`adb.subprocess.shellProtocol.pty`），老设备回退 `noneProtocol`
- nc / ADB tcpip：无标准通道，只能重连

## 表单持久化

按方式存 `localStorage` 的 `dsh-ops-terminal:form:<kind>`，只存 host / port / user，密码不落盘。
