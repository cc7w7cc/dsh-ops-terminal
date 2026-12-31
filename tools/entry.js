// Bridge entry, bundled by tools/build.mjs into client/vendor/webadb.js.
//
// Runs the ADB protocol inside the browser over WebUSB: nothing here talks to
// the DSH Host, the phone's bytes never leave the page. The bundle exposes one
// object, `window.__DSH_WEBADB`, that the sidebar tab drives.
import { Adb, AdbDaemonTransport } from '@yume-chan/adb'
import { AdbDaemonWebUsbDeviceManager } from '@yume-chan/adb-daemon-webusb'
import AdbWebCredentialStore from '@yume-chan/adb-credential-web'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import xtermCss from './generated-xterm-css.js'

const credentialStore = new AdbWebCredentialStore('dsh-ops-terminal')

// A tiny log ring: the tab shows these lines, so a failure on someone else's
// machine can be read without opening devtools.
const logs = []
function log(text) {
  const stamp = new Date().toISOString().slice(11, 19)
  logs.push(`${stamp} ${text}`)
  if (logs.length > 120) logs.shift()
}

/** WebUSB needs a secure context; say so instead of failing silently. */
function usbSupport() {
  if (typeof navigator === 'undefined' || navigator.usb === undefined) {
    return {
      ok: false,
      reason: window.isSecureContext === false
        ? 'insecure-context'
        : 'no-webusb',
    }
  }
  if (AdbDaemonWebUsbDeviceManager.BROWSER === undefined) {
    return { ok: false, reason: 'no-webusb' }
  }
  return { ok: true, reason: '' }
}

/** Read a whole ADB subprocess output into one buffer. */
async function runText(adb, command) {
  const text = await adb.subprocess.noneProtocol.spawnWaitText(command)
  return text.trim()
}

/**
 * Open the browser's USB chooser once. Returns a token that can be handed back to
 * attach() for retries, so a cancelled transfer never re-opens the picker.
 */
async function pickUsbDevice() {
  const support = usbSupport()
  if (!support.ok) throw new Error(support.reason)
  const manager = AdbDaemonWebUsbDeviceManager.BROWSER
  log('requesting device')
  const device = await manager.requestDevice()
  if (device === undefined) { log('user cancelled the chooser'); throw new Error('cancelled') }
  log(`device: ${device.name ?? device.serial}`)
  picked = device
  return { serial: device.serial, name: device.name ?? device.serial }
}

let picked

/**
 * Attach to the chosen device: claim -> authenticate -> read props. Retryable:
 * a cancelled USB transfer fails here, not in the picker, and the next attempt
 * reuses the same device instead of showing the chooser again.
 */
async function attach() {
  const device = picked
  if (device === undefined) throw new Error('no device selected')

  // A previous attempt may have left the interface claimed: release it first.
  try {
    if (device.raw.opened && device.raw.configuration !== null) {
      const iface = device.raw.configuration.interfaces.find((item) => item.claimed)
      if (iface !== undefined) await device.raw.releaseInterface(iface.interfaceNumber)
    }
  } catch (error) { /* best effort */ }

  const connection = await device.connect()
  log('usb interface claimed')
  const transport = await AdbDaemonTransport.authenticate({
    serial: device.serial,
    connection,
    credentialStore,
    // Android 14 introduced delayed acks. Some USB stacks answer the first
    // delayed packet with a transfer error (`transferIn: A transfer error has
    // occurred`), so ask for the plain, ack-every-packet handshake instead.
    initialDelayedAckBytes: 0,
  })
  log('adb authenticated')
  const adb = new Adb(transport)

  const model = await runText(adb, ['getprop', 'ro.product.model']).catch(() => '')
  const size = await runText(adb, ['wm', 'size']).catch(() => '')
  log(`getprop ok: ${model || '(empty)'} / ${size || '(empty)'}`)
  const match = /(\d+)x(\d+)/.exec(size)
  return {
    serial: adb.serial,
    model: model || adb.serial,
    width: match === null ? 0 : Number(match[1]),
    height: match === null ? 0 : Number(match[2]),
    adb,
  }
}

/**
 * A real terminal: the ADB `shell:` service allocates a PTY on the device, so the
 * shell prints its own prompt, echoes input, does line editing and colour, and
 * TTY-only programs behave. xterm.js renders and owns the keyboard.
 *
 * The PTY size is fixed when the shell starts (`stty` before `exec sh`) and never
 * touched again: injecting a resize command into a live prompt used to land in the
 * middle of whatever was being typed and press Enter for it.
 */
async function startTerminal(adb, element, options = {}) {
  const terminal = new Terminal({
    // The device's PTY sends bare LF in a few paths (busybox `ls` piped through
    // the shell), which without this walks diagonally across the screen.
    convertEol: true,
    cursorBlink: true,
    fontSize: options.fontSize ?? 12,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    scrollback: 5000,
    theme: { background: '#0b0b0c', foreground: '#d8dadf', cursor: '#d8dadf' },
  })
  const fit = new FitAddon()
  terminal.loadAddon(fit)
  terminal.open(element)
  try { fit.fit() } catch (error) { /* the element may still be hidden */ }
  const cols = Math.max(terminal.cols, 20)
  const rows = Math.max(terminal.rows, 6)

  // The connect target decides what the PTY runs. Network sessions (ssh, nc,
  // telnet) go out through the PHONE's network, so nothing is proxied here.
  const target = options.target ?? { kind: 'adb' }
  const command = (() => {
    const prefix = `stty rows ${rows} cols ${cols} 2>/dev/null; `
    if (target.kind === 'ssh') {
      const port = target.port === undefined || target.port === '' ? '' : `-p ${target.port}`
      const user = target.user === undefined || target.user === '' ? '' : `${target.user}@`
      return `${prefix}ssh -tt ${port} -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile=/dev/null ${user}${target.host}`
    }
    if (target.kind === 'telnet') return `${prefix}telnet ${target.host}${target.port === undefined || target.port === '' ? '' : ` ${target.port}`}`
    if (target.kind === 'nc') return `${prefix}nc ${target.host} ${target.port === undefined || target.port === '' ? '23' : target.port}`
    return `${prefix}exec sh`
  })()
  log(`terminal: ${target.kind} → ${command}`)
  // shell_v2 can tell the device's pty its size later (WindowSizeChange); the
  // none-protocol pty is fixed at spawn, which is why a resized panel used to
  // leave SSH/telnet wrapping at the old width.
  const shellProtocol = adb.subprocess.shellProtocol
  const process = shellProtocol !== undefined && shellProtocol.isSupported === true
    ? await shellProtocol.pty({ command, terminalType: 'xterm-256color' })
    : await adb.subprocess.noneProtocol.pty(command)
  log(`terminal: pty ${cols}x${rows}${shellProtocol?.isSupported === true ? ' (shell_v2)' : ''}`)

  const encoder = new TextEncoder()
  const writer = process.input.getWriter()

  // `closed` flips when the shell exits (Ctrl-D, `exit`, socket drop). After that
  // the terminal is dead: writing to it must stop, and the panel has to hear about
  // it once instead of logging a failure per keystroke.
  let closed = false
  const markClosed = (reason) => {
    if (closed) return
    closed = true
    log(`terminal closed: ${reason}`)
    try { terminal.write('\r\n[会话已结束]\r\n') } catch (error) { /* gone */ }
    try { options.onExit?.() } catch (error) { /* gone */ }
  }

  const reader = process.output.getReader()
  ;(async () => {
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (value !== undefined && value.length > 0) terminal.write(value)
      }
      markClosed('shell exited')
    } catch (error) {
      if (!closed) log(`terminal read failed: ${error?.message ?? error}`)
      markClosed('stream error')
    }
  })()

  const disposable = terminal.onData((data) => {
    if (closed) return
    writer.write(encoder.encode(data)).catch((error) => {
      markClosed(error?.message ?? String(error))
    })
  })

  // Local reflow only. The device side keeps the connect-time size, so reconnecting
  // after a resize is what applies a new one — no bytes ever enter the prompt.
  //
  // Fitting on every ResizeObserver tick re-laid out the whole terminal while the
  // user was dragging the panel, which read as the view being squashed. Reflow is
  // settled once the drag stops.
  let fitTimer
  const onResize = () => {
    clearTimeout(fitTimer)
    fitTimer = setTimeout(() => {
      try { fit.fit() } catch (error) { /* hidden */ }
      // Tell the device's pty too: it otherwise wraps at the size it started with.
      try { process.resize?.(terminal.rows, terminal.cols) } catch (error) { /* gone */ }
    }, 160)
  }
  const observer = typeof ResizeObserver === "function" ? new ResizeObserver(onResize) : null
  observer?.observe(element)

  return {
    terminal,
    stop: async () => {
      try { clearTimeout(fitTimer) } catch (error) { /* gone */ }
      try { observer?.disconnect() } catch (error) { /* gone */ }
      try { disposable.dispose() } catch (error) { /* gone */ }
      try { await writer.close() } catch (error) { /* gone */ }
      try { process.kill() } catch (error) { /* gone */ }
      try { terminal.dispose() } catch (error) { /* gone */ }
      log('terminal: closed')
    },
  }
}



async function close(adb) {
  log('closed')
  try { await adb.close() } catch (error) { /* already gone */ }
}

window.__DSH_WEBADB = {
  support: usbSupport,
  logs: () => logs.slice(),
  note: (text) => log(String(text)),
  startTerminal,
  Terminal,
  FitAddon,
  xtermCss,
  pickUsbDevice,
  attach,
  close,
}

// Tell the tab that the bundle finished loading, whoever is listening.
window.dispatchEvent(new CustomEvent('dsh-webadb-ready'))
