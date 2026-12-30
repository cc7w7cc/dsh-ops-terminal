/**
 * dsh-ops-terminal — host half.
 *
 * Two jobs:
 *
 *   1. serve the WebUSB/ADB bundle (the "wired" transport: the phone's bytes
 *      never leave the browser);
 *   2. own `/ops-terminal/net`, a WebSocket relay for the transports a browser cannot
 *      open by itself — plain TCP (nc / telnet) and ssh. The browser speaks the
 *      protocol; this process only pumps bytes.
 *
 * The relay never interprets what it forwards, and it only connects where the
 * page asks it to, on behalf of the authenticated peer that owns the socket.
 */
import { readFile, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { connect as tcpConnect } from 'node:net'
import { Client } from 'ssh2'
import { spawn } from 'node:child_process'

export const name = 'ops-terminal'
export const inject = ['webServer']

const LOG = '[ops-terminal]'
const BUNDLE = join(dirname(fileURLToPath(import.meta.url)), '..', 'client', 'vendor', 'webadb.js')
const NET_PATH = '/ops-terminal/net'
const HOST_LOG_LIMIT = 200

/**
 * Host-side log ring. The panel's 诊断 drawer reads it, so a relay failure can be
 * diagnosed without ssh-ing into the DSH process's stdout.
 */
const hostLog = []
let hostLogSeq = 0
function pushHostLog(line) {
  hostLogSeq += 1
  hostLog.push({ seq: hostLogSeq, line })
  if (hostLog.length > HOST_LOG_LIMIT) hostLog.shift()
}
function log(...parts) {
  pushHostLog(`${new Date().toISOString().slice(11, 23)} ${parts.map((part) => (typeof part === 'string' ? part : String(part))).join(' ')}`)
  console.log(LOG, ...parts)
}
function logError(...parts) {
  pushHostLog(`${new Date().toISOString().slice(11, 23)} ERROR ${parts.map((part) => (typeof part === 'string' ? part : String(part))).join(' ')}`)
  console.error(LOG, ...parts)
}

/**
 * Log lines newer than `since`, plus the newest sequence. A reader that asked once
 * gets only what happened after it — re-sending the whole ring every poll filled
 * the drawer with copies of the same lines.
 */
function hostLogs(since = 0, limit = HOST_LOG_LIMIT) {
  const from = Number(since)
  const fresh = Number.isFinite(from) && from > 0 ? hostLog.filter((item) => item.seq > from) : hostLog.slice()
  const tail = fresh.slice(-limit)
  return { lines: tail.map((item) => item.line), seq: hostLogSeq, dropped: Math.max(0, fresh.length - tail.length) }
}

/**
 * `ws` is declared in this plugin's own dependencies, so it resolves from the
 * plugin's node_modules wherever the bundle is installed. The DSH install is only
 * a fallback for a link-installed copy whose dependencies were pruned.
 */
async function loadWebSocketServer() {
  try {
    const module = await import('ws')
    return module.WebSocketServer ?? module.Server ?? module.default?.WebSocketServer
  } catch (error) {
    // fall through to the DSH install
  }
  const anchors = [
    process.env.DSH_INSTALL_DIR === undefined ? undefined : join(process.env.DSH_INSTALL_DIR, 'package.json'),
    join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'package.json'),
  ].filter((value) => value !== undefined)
  for (const anchor of anchors) {
    try {
      const require = createRequire(anchor)
      const module = require('ws')
      return module.WebSocketServer ?? module.Server
    } catch (error) {
      // try the next anchor
    }
  }
  logError('ws is unavailable: add "ws" to the plugin dependencies')
  return undefined
}

function requestRejection(ctx, req) {
  const connection = ctx.get('connection')
  if (connection !== undefined && typeof connection.requestRejection === 'function') {
    const rejection = connection.requestRejection(req)
    if (rejection !== undefined) return rejection
  }
  const origin = req.headers.origin
  if (typeof origin !== 'string' || origin.length === 0) return undefined
  if (origin === 'null') return 403
  try {
    return new URL(origin).host === req.headers.host ? undefined : 403
  } catch {
    return 403
  }
}

/**
 * Open the transport the page asked for.
 * @returns {{ send: (chunk: Buffer) => void, close: () => void }}
 */
function openTransport(target, onData, onClose, onFail = () => {}) {
  const host = String(target.host ?? '').trim()
  const port = Number(target.port ?? 0)
  if (host.length === 0) throw new Error('missing host')
  if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error('missing port')

  if (target.kind === 'ssh') {
    // OpenSSH reads passwords from /dev/tty, so a piped stdin can never prompt —
    // that is why the CLI route ended in "Permission denied" with no prompt.
    // `ssh2` takes the password as an argument, so the page can ask for it.
    const client = new Client()
    let stream
    let finished = false
    const done = () => { if (!finished) { finished = true; onClose() } }
    const write = (bytes) => { if (stream !== undefined) { try { stream.write(bytes) } catch (error) { /* closed */ } } }

    client.on('ready', () => {
      log(`ssh authenticated ${target.user ?? ''}@${host}:${port}`)
      const cols = Number(target.cols) > 0 ? Number(target.cols) : 100
      const rows = Number(target.rows) > 0 ? Number(target.rows) : 30
      client.shell({ term: 'xterm-256color', cols, rows }, (error, channel) => {
        if (error !== undefined) {
          onData(Buffer.from(`\r\nssh: ${error.message}\r\n`))
          onFail(`ssh: ${error.message}`)
          done()
          return
        }
        stream = channel
        channel.on('data', (chunk) => onData(chunk))
        channel.on('close', () => { try { client.end() } catch (error) { /* gone */ } done() })
        // Anything the page typed before the shell existed is not replayed.
      })
    })
    client.on('error', (error) => {
      const supplied = target.password === undefined || target.password === '' ? 'no-password' : `password(${String(target.password).length} chars)`
      logError(`ssh ${target.user ?? ''}@${host}:${port} failed: ${error.message} [${supplied}]`)
      onData(Buffer.from(`\r\nssh: ${error.message}\r\n`))
      // Tell the panel this is a failure, not output.
      onFail(`ssh: ${error.message}`)
      done()
    })
    // Servers that only offer keyboard-interactive (very common: PAM) still need
    // the password, and ssh2 only supplies it through this event.
    client.on('keyboard-interactive', (_name, _instructions, _lang, prompts, finish) => {
      finish(prompts.map(() => String(target.password ?? '')))
    })
    client.on('close', done)
    client.connect({
      host,
      port,
      username: String(target.user ?? '').trim() || 'root',
      password: target.password === undefined || target.password === '' ? undefined : String(target.password),
      tryKeyboard: true,
      readyTimeout: 12_000,
    })
    return {
      send: write,
      // Tell the remote pty its new size: ssh's window-change request. Without
      // this the far end keeps wrapping at the old width — narrow the panel and
      // lines wrap, widen it and there are gaps.
      resize: (cols, rows) => {
        try { stream?.setWindow?.(rows, cols, 0, 0) } catch (error) { /* gone */ }
      },
      close: () => { try { client.end() } catch (error) { /* gone */ } },
    }
  }

  if (target.kind === 'adbtcp') {
    // `adb connect host:5555` first: without it the server has no transport for
    // that serial and `adb -s host:port shell` fails with "device not found".
    // After that, `shell -tt` gives the shell a real PTY.
    const serial = `${host}:${port}`
    const shell = (ctx) => {
      const child = spawn('adb', ['-s', serial, 'shell', '-tt'], { stdio: ['pipe', 'pipe', 'pipe'] })
      child.stdout.on('data', (chunk) => onData(chunk))
      child.stderr.on('data', (chunk) => onData(chunk))
      child.on('close', () => onClose())
      child.on('error', (error) => { onData(Buffer.from(`\r\n${adbHint(error)}\r\n`)); onClose() })
      ctx.child = child
    }

    const state = { child: undefined, closed: false }
    const connect = spawn('adb', ['connect', serial], { stdio: ['ignore', 'pipe', 'pipe'] })
    let connectOut = ''
    connect.stdout.on('data', (chunk) => { connectOut += chunk.toString() })
    connect.stderr.on('data', (chunk) => { connectOut += chunk.toString() })
    connect.on('close', () => {
      if (state.closed) return
      log(`adb connect ${serial}: ${connectOut.trim() || 'no output'}`)
      shell(state)
    })
    connect.on('error', (error) => {
      const hint = adbHint(error)
      logError(`adb connect failed: ${error.message}`)
      onData(Buffer.from(`\r\n${hint}\r\n`))
      onFail(hint)
      onClose()
    })

    return {
      send: (chunk) => { try { state.child?.stdin?.write(chunk) } catch (error) { /* closed */ } },
      // adb's `shell -tt` has no window-change channel from outside; the interactive
      // shell keeps the spawn size. Returning something lets the panel know we
      // accepted the signal (no bytes are injected into the prompt).
      resize: () => {},
      close: () => {
        state.closed = true
        try { connect.kill() } catch (error) { /* gone */ }
        try { state.child?.kill() } catch (error) { /* gone */ }
      },
    }
  }

  // nc 是裸字节管道；telnet 是"协商壳 + 裸管道"。telnetd 连上瞬间会发：
  //   IAC WILL ECHO / IAC WILL SGA / IAC DO NAWS
  // 这些 0xFF 序列若原样喂给 xterm，会打断 clear/top 的 ESC 转义序列，表现为
  // "clear 不清屏、top 一行行往下滚"。所以 telnet 必须剥掉 IAC、按策略应答，
  // 纯数据才转发给面板。
  const socket = tcpConnect({ host, port })
  const socketWrite = (buf) => { try { socket.write(buf) } catch (error) { /* closed */ } }

  let telnet = null
  if (target.kind === 'telnet') {
    const IAC = 255, SB = 250, SE = 240, WILL = 251, WONT = 252, DO = 253, DONT = 254
    const ECHO = 1, SGA = 3, NAWS = 31, TTYPE = 24
    let subneg = null
    const reply = (cmd, opt) => socketWrite(Buffer.from([IAC, cmd, opt]))
    const feed = (input) => {
      const out = []
      const bytes = Buffer.isBuffer(input) ? input : Buffer.from(input)
      let i = 0
      const emit = (b) => out.push(b)
      while (i < bytes.length) {
        const b = bytes[i++]
        if (subneg !== null) {
          if (b === IAC) {
            const n = bytes[i]
            if (n === SE) {
              // 子协商结束：服务器请求 TTYPE 时回 xterm-256color，
              // 这样 telnetd 才给 bash 设 TERM=xterm-256color，clear/top 才正常。
              if (subneg.opt === TTYPE) {
                const term = 'xterm-256color'
                const payload = Buffer.concat([Buffer.from([IAC, SB, TTYPE, 0]), Buffer.from(term), Buffer.from([IAC, SE])])
                socketWrite(payload)
              }
              subneg = null
              i++
            } else if (n === IAC) { subneg.data.push(IAC); i++ }
          } else {
            subneg.data.push(b)
          }
          continue
        }
        if (b !== IAC) { emit(b); continue }
        const cmd = bytes[i++]
        if (cmd === IAC) { emit(IAC); continue }          // 字面 0xFF
        if (cmd === SB) { const opt = bytes[i++]; subneg = { opt, data: [] }; continue }
        if (cmd === SE) { subneg = null; continue }
        if (cmd === WILL || cmd === WONT || cmd === DO || cmd === DONT) {
          const opt = bytes[i++]
          // 回显交给远端 bash（DONT ECHO）；SGA 接受（字符模式）；
          // NAWS / TTYPE 接受（DO NAWS → WILL NAWS，DO TTYPE → WILL TTYPE）。
          if (cmd === DO) {
            reply(opt === ECHO ? WONT : WILL, opt)
          } else if (cmd === DONT) {
            reply(WONT, opt)
          } else if (cmd === WILL) {
            reply(opt === ECHO ? DONT : DO, opt)
          } else if (cmd === WONT) {
            reply(DONT, opt)
          }
          continue
        }
        // 其它命令按 RFC 当 NOP，直接跳过
      }
      return Buffer.from(out)
    }
    const naws = (cols, rows) => {
      const w = Math.max(1, Math.min(65535, Math.round(cols)))
      const h = Math.max(1, Math.min(65535, Math.round(rows)))
      socketWrite(Buffer.from([IAC, SB, NAWS, (w >> 8) & 0xff, w & 0xff, (h >> 8) & 0xff, h & 0xff, IAC, SE]))
    }
    telnet = { feed, naws }
    // 标准 telnet 客户端会主动声明自己能发终端类型；系统 telnet 能正常
    // 用 id/exit，就是因为它在连上时主动发了 WILL TTYPE，而 telnetd 不会
    // 反过来先问。这里照做：主动 WILL TTYPE、WILL NAWS，并主动报一次窗口。
    reply(WILL, TTYPE)
    reply(WILL, NAWS)
    // 等 socket connect 后再发 NAWS 的尺寸（socket 是异步连接，这里先只声明）
  }

  socket.on('connect', () => {
    if (telnet !== null) {
      // 主动上报一次窗口尺寸：给 telnetd 一个初始 NAWS，bash 才知道换行宽度。
      const w = 80, h = 24
      socketWrite(Buffer.from([255, 250, 31, (w >> 8) & 0xff, w & 0xff, (h >> 8) & 0xff, h & 0xff, 255, 240]))
    }
  })
  socket.on('data', (chunk) => {
    const data = telnet === null ? chunk : telnet.feed(chunk)
    if (data.length > 0) onData(data)
  })
  socket.on('close', () => onClose())
  socket.on('error', (error) => {
    onData(Buffer.from(`\r\n${target.kind ?? 'tcp'}: ${error.message}\r\n`))
    onFail(`${target.kind ?? 'tcp'}: ${error.message}`)
    onClose()
  })
  return {
    send: (chunk) => { try { socket.write(chunk) } catch (error) { /* closed */ } },
    resize: target.kind === 'telnet'
      ? (cols, rows) => { try { telnet?.naws(cols, rows) } catch (error) { /* closed */ } }
      : undefined,
    close: () => { try { socket.destroy() } catch (error) { /* gone */ } },
  }

}


/** adb 没装时给出能照做的提示，而不是一行 ENOENT。 */
function adbHint(error) {
  if (error?.code === 'ENOENT') {
    return '找不到 adb 命令：这种连接方式需要本机装 Android Platform Tools（'
      + 'Linux: apt install android-tools-adb / macOS: brew install android-platform-tools'
      + ' / Windows: 下载 platform-tools 并加进 PATH）。'
      + '只用 USB 直连（WebUSB）的话不需要 adb。'
  }
  return `adb: ${error?.message ?? error}`
}

/**
 * Run one adb command against a tcpip serial and return its raw output.
 * Used by the legacy /dsh-ops-terminal/shot and /dsh-ops-terminal/tap routes, which reach a
 * device over the network rather than through WebUSB.
 */
function runAdb(serial, args, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const child = spawn('adb', ['-s', serial, ...args], { stdio: ['ignore', 'pipe', 'pipe'] })
    const chunks = []
    let err = ''
    const timer = setTimeout(() => { try { child.kill() } catch (error) { /* gone */ } reject(new Error('adb timeout')) }, timeoutMs)
    child.stdout.on('data', (chunk) => chunks.push(chunk))
    child.stderr.on('data', (chunk) => { err += chunk.toString() })
    child.on('error', (error) => { clearTimeout(timer); reject(new Error(adbHint(error))) })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) resolve(Buffer.concat(chunks))
      else reject(new Error(err.trim() || `adb exited with ${code}`))
    })
  })
}

export function apply(ctx) {
  ctx.inject(['webServer'], (host) => {
    host.effect(() => host.webServer.register({
      kind: 'exact',
      path: '/dsh-ops-terminal/webadb.js',
      handler: async (req, res) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.writeHead(405, { allow: 'GET, HEAD' })
          res.end()
          return
        }
        try {
          const body = await readFile(BUNDLE)
          res.writeHead(200, {
            'content-type': 'text/javascript; charset=utf-8',
            // Rebuilt whenever the plugin changes; a stale copy breaks the page
            // with confusing "x is not a function" errors, so never cache it.
            'cache-control': 'no-store',
            'content-length': String(body.byteLength),
          })
          res.end(req.method === 'HEAD' ? undefined : body)
        } catch (error) {
          logError('bundle missing:', error?.message ?? error)
          res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
          res.end('webadb.js is missing: run `node tools/build.mjs` in the plugin directory')
        }
      },
    }), 'ops-terminal: webadb bundle')

    host.effect(() => host.webServer.register({
      kind: 'exact',
      path: '/dsh-ops-terminal/probe',
      handler: async (req, res) => {
        const size = await stat(BUNDLE).then((info) => info.size).catch(() => 0)
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
        res.end(JSON.stringify({ ok: true, bundleBytes: size }))
      },
    }), 'ops-terminal: probe')

    host.effect(() => host.webServer.register({
      kind: 'exact',
      path: '/dsh-ops-terminal/shot',
      auth: 'required',
      handler: async (req, res) => {
        const url = new URL(req.url ?? '/', 'http://x')
        const serial = `${url.searchParams.get('host') ?? ''}:${url.searchParams.get('port') ?? '5555'}`
        if (serial.startsWith(':')) { res.writeHead(400); res.end(); return }
        try {
          const png = await runAdb(serial, ['exec-out', 'screencap', '-p'], 12_000)
          res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' })
          res.end(png)
        } catch (error) {
          logError(`shot ${serial} failed: ${error.message}`)
          res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify({ ok: false, error: error.message }))
        }
      },
    }), 'ops-terminal: network frame')

    host.effect(() => host.webServer.register({
      kind: 'exact',
      path: '/dsh-ops-terminal/tap',
      auth: 'required',
      handler: async (req, res) => {
        const url = new URL(req.url ?? '/', 'http://x')
        const serial = `${url.searchParams.get('host') ?? ''}:${url.searchParams.get('port') ?? '5555'}`
        const x = Number(url.searchParams.get('x'))
        const y = Number(url.searchParams.get('y'))
        if (!Number.isFinite(x) || !Number.isFinite(y)) { res.writeHead(400); res.end(); return }
        try {
          await runAdb(serial, ['shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y))])
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify({ ok: true }))
        } catch (error) {
          res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify({ ok: false, error: error.message }))
        }
      },
    }), 'ops-terminal: network tap')

    host.effect(() => host.webServer.register({
      kind: 'exact',
      path: '/dsh-ops-terminal/logs',
      auth: 'required',
      handler: (req, res) => {
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
        const url = new URL(req.url ?? '/', 'http://host')
        const since = Number(url.searchParams.get('since') ?? '0')
        const page = hostLogs(Number.isFinite(since) ? since : 0)
        res.end(JSON.stringify({ ok: true, lines: page.lines, seq: page.seq, dropped: page.dropped }))
      },
    }), 'ops-terminal: host logs')

    host.effect(() => host.webServer.registerUpgrade({
      path: NET_PATH,
      auth: 'required',
      handler: async (req, socket, head) => {
        const rejection = requestRejection(ctx, req)
        if (rejection !== undefined) {
          logError(`upgrade rejected: ${rejection}`)
          socket.destroy()
          return
        }
        const WebSocketServer = await loadWebSocketServer()
        if (WebSocketServer === undefined) {
          logError('upgrade failed: ws module missing')
          socket.destroy()
          return
        }

        const wss = new WebSocketServer({ noServer: true })
        wss.handleUpgrade(req, socket, head, (ws) => {
          let transport
          let closed = false
          const finish = () => {
            if (closed) return
            closed = true
            try { transport?.close() } catch (error) { /* gone */ }
            try { ws.close() } catch (error) { /* gone */ }
          }
          ws.on('message', (data, isBinary) => {
            if (!isBinary) {
              // Control frames: the first names the transport to open, later ones are
              // terminal signals (resize) forwarded to the far end.
              if (transport !== undefined) {
                try {
                  const message = JSON.parse(String(data))
                  if (message?.resize !== undefined) {
                    const cols = Number(message.resize.cols)
                    const rows = Number(message.resize.rows)
                    if (Number.isFinite(cols) && Number.isFinite(rows)) {
                      transport.resize?.(Math.round(cols), Math.round(rows))
                      if (transport.resize !== undefined) log(`resize ${Math.round(cols)}x${Math.round(rows)}`)
                    }
                  }
                } catch (error) { /* ignore malformed control frames */ }
                return
              }
              let target
              try { target = JSON.parse(String(data)) } catch (error) { finish(); return }
              try {
                transport = openTransport(
                  target,
                  (chunk) => { if (ws.readyState === ws.OPEN) ws.send(chunk, { binary: true }) },
                  () => finish(),
                  (message) => {
                    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ ok: false, error: message }), { binary: false })
                  },
                )
                ws.send(JSON.stringify({ ok: true }), { binary: false })
                log(`relay open ${target.kind ?? 'tcp'} ${target.host}:${target.port}`)
              } catch (error) {
                ws.send(JSON.stringify({ ok: false, error: error?.message ?? String(error) }), { binary: false })
                finish()
              }
              return
            }
            try { transport?.send(Buffer.from(data)) } catch (error) { /* closed */ }
          })
          ws.on('close', finish)
          ws.on('error', finish)
        })
      },
    }), 'ops-terminal: network relay')
  })

  log('ready')
}
