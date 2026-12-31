// dsh-ops-terminal client half — a right-sidebar operations terminal: connect to a
// phone or a host over USB (WebUSB), adb tcpip, SSH, Telnet or nc.
//
// USB traffic stays in this page: the bundle served at /dsh-ops-terminal/webadb.js
// speaks the ADB protocol over WebUSB, so the Host never sees the device.
// SSH / adb tcpip / Telnet / nc are relayed byte-for-byte by /ops-terminal/net.
//
// Layout: device rail (left) | xterm terminal (middle) | 诊断 drawer (bottom).
// No screen mirroring: the panel is a terminal, nothing else.
window.__ModuleLoader__.load({
	id: "dsh-ops-terminal",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		var react = require("react");
		var h = react.createElement;

		const name = "ops-terminal-client";
		const inject = ["slots", "sidebarRightTabs", "sidebarRight"];
		const KIND = "ops-terminal";
		const TAB_ID = "dsh-ops-terminal/terminal";
		// Bumped on every rebuild: the script URL must change so a cached copy from
		// before the rebuild can never be reused.
		const BUNDLE_VERSION = "20261231-62";

		// The plugin was renamed from dsh-phone-tab; carry the saved forms/devices over
		// once so nobody has to retype their hosts.
		(function migrateStorage() {
			try {
				const store = window.localStorage;
				if (store === undefined || store === null) return;
				const legacy = [];
				for (let i = 0; i < store.length; i++) {
					const key = store.key(i);
					if (typeof key === "string" && key.startsWith("dsh-phone-tab:")) legacy.push(key);
				}
				for (const key of legacy) {
					const next = key.replace("dsh-phone-tab:", "dsh-ops-terminal:");
					if (store.getItem(next) === null) store.setItem(next, store.getItem(key));
					store.removeItem(key);
				}
			} catch (e) { /* storage blocked */ }
		})();
		const BUNDLE_URL = "/dsh-ops-terminal/webadb.js?v=" + BUNDLE_VERSION;
		const CSS = `
/* Only the tokens the inspector lists exist (bg-layer-1/2, border-l1/l2,
   label-primary/secondary). A missing token makes the whole declaration invalid,
   which is why earlier versions fell back to un-styled browser chrome. */
.ph-root{position:absolute;inset:0;display:flex;flex-direction:column;min-height:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:12px}
.ph-body{flex:1;min-height:0;display:flex;overflow:hidden}
.ph-rail{flex:0 0 auto;flex-shrink:0;display:flex;flex-direction:column;gap:2px;padding:8px 6px;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;transition:width .14s ease}
.ph-rail::-webkit-scrollbar{width:6px}
.ph-rail::-webkit-scrollbar-thumb{background:var(--dsw-alias-border-l2);border-radius:3px}
.ph-rail.is-closed{width:0;padding:0;overflow:hidden}
.ph-rail.is-dragging{transition:none}
.ph-rail-title{font-size:10px;font-weight:600;letter-spacing:.4px;color:var(--dsw-alias-label-tertiary);margin:10px 0 2px}
.ph-rail-title:first-child{margin-top:0}
.ph-rail-empty{font-size:11px;color:var(--dsw-alias-label-tertiary);padding:4px 8px}
.ph-devices{display:flex;flex-direction:column;gap:2px}
.ph-device{display:flex;align-items:center;gap:4px;border-radius:6px;padding:1px 2px 1px 0}
.ph-dot{flex:0 0 auto;width:7px;height:7px;border-radius:50%;margin-left:6px;background:var(--dsw-alias-label-tertiary);box-shadow:0 0 0 2px color-mix(in srgb,currentColor 18%,transparent)}
.ph-dot.is-ok{background:#22c55e;color:#22c55e}
.ph-dot.is-warn{background:#f59e0b;color:#f59e0b}
.ph-dot.is-bad{background:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.ph-dot.is-idle{background:var(--dsw-alias-label-tertiary);color:var(--dsw-alias-label-tertiary)}
.ph-dot.is-ok{animation:ph-pulse 1.8s ease-in-out infinite}
@keyframes ph-pulse{0%,100%{opacity:1}50%{opacity:.45}}
.ph-device:hover{background:var(--dsw-alias-interactive-bg-hover)}
.ph-device.ph-on{background:var(--dsw-alias-interactive-bg-active)}
.ph-device-main{appearance:none;flex:1;min-width:0;display:flex;flex-direction:column;gap:0;text-align:left;cursor:pointer;font:inherit;border:none;background:transparent;padding:4px 6px;border-radius:6px}
.ph-device-kind{font-size:9px;font-weight:700;letter-spacing:.4px;color:var(--dsw-alias-label-tertiary)}
.ph-device-name{font-size:12px;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ph-device-detail{font-size:10px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ph-device-x{appearance:none;background:none;border:none;cursor:pointer;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:1;padding:4px;border-radius:4px;flex:0 0 auto}
.ph-device-x:hover{color:var(--dsw-alias-state-error-primary);background:var(--dsw-alias-interactive-bg-hover)}
.ph-methods{display:flex;flex-direction:column;gap:6px;margin-top:2px}
.ph-method-head{appearance:none;display:flex;align-items:center;gap:6px;width:100%;text-align:left;cursor:pointer;font:inherit;border:none;background:transparent;padding:2px 0;color:var(--dsw-alias-label-primary)}
.ph-method-arrow{flex:0 0 auto;width:10px;font-size:10px;color:var(--dsw-alias-label-tertiary)}
.ph-method-text{display:flex;flex-direction:column;min-width:0;gap:0}
.ph-method-name{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary);white-space:nowrap}
.ph-method-head:hover .ph-method-name{color:var(--dsw-alias-brand-primary)}
.ph-method-hint{font-size:10px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ph-card{display:flex;flex-direction:column;gap:6px;padding:6px 8px 8px;border:none;border-radius:10px;background:var(--dsw-alias-bg-layer-1);box-shadow:inset 2px 0 0 transparent;transition:background .14s ease,box-shadow .14s ease}
.ph-card.is-open{background:var(--dsw-alias-bg-layer-2);box-shadow:inset 2px 0 0 var(--dsw-alias-brand-primary)}
.ph-card-body{display:flex;flex-direction:column;gap:6px;padding-top:2px;animation:ph-unfold .16s ease}
@keyframes ph-unfold{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:none}}
.ph-card-hint{font-size:11px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.ph-field{display:flex;flex-direction:column;gap:3px}
.ph-field-label{font-size:10px;font-weight:600;letter-spacing:.3px;color:var(--dsw-alias-label-tertiary);text-transform:uppercase}
.ph-input{width:100%;box-sizing:border-box;height:30px;padding:0 10px;font:inherit;font-size:12px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);border:none;border-radius:8px;outline:none;box-shadow:inset 0 0 0 1px transparent;transition:box-shadow .12s ease,background .12s ease}
.ph-input::placeholder{color:var(--dsw-alias-label-secondary);opacity:.55}
select.ph-input{appearance:none;-webkit-appearance:none;cursor:pointer;padding-right:24px;background-image:linear-gradient(45deg,transparent 50%,var(--dsw-alias-label-tertiary) 50%),linear-gradient(135deg,var(--dsw-alias-label-tertiary) 50%,transparent 50%);background-position:calc(100% - 14px) 13px,calc(100% - 9px) 13px;background-size:5px 5px,5px 5px;background-repeat:no-repeat}
.ph-input:hover{background:var(--dsw-alias-interactive-bg-hover)}
.ph-input:focus{background:var(--dsw-alias-bg-base);box-shadow:inset 0 0 0 1px var(--dsw-alias-brand-primary),0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 20%,transparent)}
.ph-copied{position:absolute;top:8px;right:10px;z-index:5;padding:3px 9px;border-radius:999px;font-size:10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l2);pointer-events:none;animation:ph-copied-in .14s ease}
@keyframes ph-copied-in{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:none}}
.ph-shell{position:relative}
.ph-vsplit{flex:0 0 10px;flex-shrink:0;cursor:col-resize;position:relative;background:transparent;touch-action:none}
.ph-vsplit::after{content:"";position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:3px;height:32px;border-radius:2px;background:var(--dsw-alias-border-l2);opacity:.5;transition:opacity .12s ease,height .12s ease,background .12s ease}
.ph-vsplit:hover::after{background:var(--dsw-alias-brand-primary);opacity:1;height:52px}
.ph-main{flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;overflow:hidden}
.ph-btn{appearance:none;font:inherit;cursor:pointer;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:9px;padding:6px 12px;font-size:12px;line-height:1.5;transition:background .12s ease,border-color .12s ease}
.ph-btn:hover{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.ph-btn:disabled{opacity:.45;cursor:default}
.ph-btn-main{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);border-color:transparent;font-weight:600}
.ph-btn-main:hover{background:var(--dsw-alias-label-primary);opacity:.88}
.ph-drawer{flex:0 0 auto;display:flex;flex-direction:column;overflow:hidden;background:var(--dsw-alias-bg-base);transition:height .14s ease}
.ph-split{flex:0 0 10px;flex-shrink:0;cursor:row-resize;background:transparent;position:relative;touch-action:none}
.ph-split::after{content:"";position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:32px;height:3px;border-radius:2px;background:var(--dsw-alias-border-l2);opacity:.5;transition:opacity .12s ease,width .12s ease,background .12s ease}
.ph-split:hover::after{background:var(--dsw-alias-brand-primary);opacity:1;width:52px}
.ph-logs{flex:1;min-height:0;padding:6px 10px 8px;border-top:1px solid var(--dsw-alias-border-l1);font-size:10px;line-height:1.65;color:var(--dsw-alias-label-secondary);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;overflow:auto}
.ph-shell{flex:1;min-height:0;display:flex;flex-direction:column}
.ph-term{flex:1;min-height:0;padding:6px 8px;background:#0b0b0c;overflow:hidden}
.ph-term .xterm{height:100%}
.ph-err{padding:8px 10px;font-size:12px;color:var(--dsw-alias-state-error-primary);border-top:1px solid var(--dsw-alias-border-l1);word-break:break-word;white-space:pre-line;line-height:1.7}
.ph-on{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary)}
`;


		/**
		 * A terminal over the host's WebSocket relay: the page speaks the protocol,
		 * the relay only pumps bytes to `ssh`/`nc`/`telnet` targets.
		 */
		/**
		 * Serial console over the Web Serial API: the adapter is opened by the browser
		 * itself, so no host driver is involved and the data never leaves the page.
		 * Same secure-context requirement as WebUSB.
		 */
		async function startSerialTerminal(element, target, onState) {
			const api = await loadBundle();
			const Terminal = api.Terminal;
			const FitAddon = api.FitAddon;
			if (document.getElementById("dsh-xterm-css") === null && api.xtermCss !== undefined) {
				const style = document.createElement("style");
				style.id = "dsh-xterm-css";
				style.textContent = api.xtermCss;
				document.head.appendChild(style);
			}
			const terminal = new Terminal({
				convertEol: true,
				cursorBlink: true,
				fontSize: 12,
				fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
				scrollback: 5000,
				theme: { background: "#0b0b0c", foreground: "#d8dadf", cursor: "#d8dadf" },
			});
			if (api.FitAddon !== undefined) {
				const fitAddon = new api.FitAddon();
				terminal.loadAddon(fitAddon);
				terminal.open(element);
				try { fitAddon.fit(); } catch (e) {}
				let fitTimer = null;
				const observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => {
					if (fitTimer !== null) clearTimeout(fitTimer);
					fitTimer = setTimeout(() => { try { fitAddon.fit(); } catch (e) {} }, 160);
				}) : null;
				observer?.observe(element);
			} else {
				terminal.open(element);
			}

			const report = (state) => { if (typeof onState === "function") onState(state); };
			if (navigator.serial === undefined) {
				terminal.write("\r\n这个浏览器没有 Web Serial。请用 Chrome/Edge，并把当前地址加进\r\n"
					+ "chrome://flags/#unsafely-treat-insecure-origin-as-secure（否则非 https 页面拿不到串口）。\r\n");
				report("bad");
				return { terminal, stop: async () => { try { terminal.dispose() } catch (e) {} } };
			}

			const baudRate = Number(target.baud) > 0 ? Number(target.baud) : 115200;
			terminal.write(`选择串口设备（${baudRate} 8N1）…\r\n`);
			let port;
			try {
				port = await navigator.serial.requestPort();
			} catch (error) {
				terminal.write(`\r\n已取消选择串口\r\n`);
				report("bad");
				return { terminal, stop: async () => { try { terminal.dispose() } catch (e) {} } };
			}
			// A port left open by an earlier attempt (or by another program) answers the
			// generic "Failed to open serial port". Release it and try once more before
			// telling the user what to check.
			const openOnce = () => port.open({ baudRate, dataBits: 8, stopBits: 1, parity: "none", flowControl: "none" });
			let opened = false;
			try {
				await openOnce();
				opened = true;
			} catch (error) {
				try { await port.close(); } catch (e) { /* was not open */ }
				try {
					await openOnce();
					opened = true;
				} catch (retryError) {
					const detail = retryError?.message ?? String(retryError);
					terminal.write(`\r\n打开串口失败：${detail}\r\n\r\n`
						+ "常见原因（不是浏览器的问题）：\r\n"
						+ "  1. 串口被别的程序占用：串口助手 / Arduino IDE / PuTTY / screen / minicom\r\n"
						+ "  2. Linux 上 brltty 会抢占 CH340/CP210x：sudo systemctl stop brltty-udev\r\n"
						+ "     ModemManager 会抢占 PL2303：sudo systemctl stop ModemManager\r\n"
						+ "  3. 波特率与设备不符（试 9600 / 115200）\r\n"
						+ "  4. 换一个 USB 口，或拔插一次适配器\r\n\r\n"
						+ "查占用：lsof /dev/ttyUSB0   或   fuser -v /dev/ttyUSB0\r\n");
					report("bad");
					try { await port.close(); } catch (e) { /* nothing to release */ }
					return { terminal, stop: async () => { try { terminal.dispose() } catch (e) {} } };
				}
			}
			if (!opened) {
				report("bad");
				return { terminal, stop: async () => { try { terminal.dispose() } catch (e) {} } };
			}
			report("ok");
			const info = port.getInfo?.() ?? {};
			terminal.write(`串口已打开 ${baudRate} 8N1`
				+ (info.usbVendorId !== undefined ? `（VID ${info.usbVendorId.toString(16)} PID ${info.usbProductId?.toString(16)}）` : "")
				+ "\r\n\r\n");

			const encoder = new TextEncoder();
			const writer = port.writable.getWriter();
			const disposable = terminal.onData((data) => {
				writer.write(encoder.encode(data)).catch((error) => {
					terminal.write(`\r\n串口写入失败：${error?.message ?? error}\r\n`);
					report("bad");
					// Release the port so the next attempt is not blocked by this one.
					try { port.close(); } catch (e) { /* already gone */ }
				});
			});
			let closed = false;
			(async () => {
				try {
					while (!closed && port.readable !== null) {
						const reader = port.readable.getReader();
						try {
							for (;;) {
								const { value, done } = await reader.read();
								if (done) break;
								if (value !== undefined && value.length > 0) terminal.write(value);
							}
						} finally { try { reader.releaseLock() } catch (e) {} }
					}
				} catch (error) {
					if (!closed) {
						terminal.write(`\r\n串口读取中断：${error?.message ?? error}\r\n`);
						report("bad");
					}
				}
			})();

			return {
				terminal,
				stop: async () => {
					closed = true;
					report("closed");
					try { disposable.dispose() } catch (e) {}
					try { await writer.close() } catch (e) {}
					try { await port.close() } catch (e) {}
					try { terminal.dispose() } catch (e) {}
				},
			};
		}

		async function startNetworkTerminal(element, target, onState) {
			// The bundle carries xterm as well as the WebUSB stack, so network mode
			// must load it too — otherwise this function had no Terminal at all.
			const api = await loadBundle();
			const Terminal = api.Terminal;
			const FitAddon = api.FitAddon;
			if (document.getElementById("dsh-xterm-css") === null && api.xtermCss !== undefined) {
				const style = document.createElement("style");
				style.id = "dsh-xterm-css";
				style.textContent = api.xtermCss;
				document.head.appendChild(style);
			}
			const terminal = new Terminal({
				convertEol: true,
				cursorBlink: true,
				fontSize: 12,
				fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
				scrollback: 5000,
				theme: { background: "#0b0b0c", foreground: "#d8dadf", cursor: "#d8dadf" },
			});
			let fitAddon = null;
			if (FitAddon !== undefined) {
				fitAddon = new FitAddon();
				terminal.loadAddon(fitAddon);
				terminal.open(element);
				try { fitAddon.fit(); } catch (e) {}
			} else {
				terminal.open(element);
			}
			// Reflow only after the drag settles: fitting every frame squashed the view.
			let fitTimer = null;
			let socket = null;
			const onResize = () => {
				if (fitAddon === null) return;
				if (fitTimer !== null) clearTimeout(fitTimer);
				fitTimer = setTimeout(() => {
					try { fitAddon.fit(); } catch (e) {}
					// Reflow is only half of it: the remote pty must learn the new size or
					// it keeps wrapping at the width it started with.
					if (socket !== null && socket.readyState === WebSocket.OPEN) {
						socket.send(JSON.stringify({ resize: { cols: terminal.cols, rows: terminal.rows } }));
					}
				}, 160);
			};
			const observer = typeof ResizeObserver === "function" ? new ResizeObserver(onResize) : null;
			observer?.observe(element);
			const where = target.kind === "ssh" && target.user !== ""
				? `${target.user}@${target.host}:${target.port}`
				: `${target.host}:${target.port}`;
			terminal.write(`正在通过 Host 转发连接 ${target.kind} ${where} …\r\n`);
			if (target.kind === "ssh") terminal.write("如需密码，会在此处提示输入。\r\n\r\n");
			// nc 只是一根字节管道：对端不回显、也不会自己吐内容，先说清楚，
			// 否则空屏幕会被当成"连接失败"。
			if (target.kind === "nc") terminal.write("nc 是裸字节管道：输入直接发给对端；对端不回显时这里会本地回显，对端回显时自动关闭回显避免重复。\r\n\r\n");

			const scheme = window.location.protocol === "https:" ? "wss:" : "ws:";
			socket = new WebSocket(`${scheme}//${window.location.host}/ops-terminal/net`);
			socket.binaryType = "arraybuffer";
			const encoder = new TextEncoder();
			// `nc` speaks raw bytes with no echo of its own, but the peer may echo (a real
			// service, or an ssh session reached through nc). Start with local echo on and
			// switch it off the moment the peer proves it echoes back — otherwise every
			// character shows up twice.
			let localEcho = target.kind === "nc";
			let peerEchoes = false;
			let lastSendAt = 0;
			const echoLocal = (data) => {
				if (data === "\r") { terminal.write("\r\n"); return; }
				if (data === "\u007f" || data === "\b") { terminal.write("\b \b"); return; }
				if (data === "\u0003") { terminal.write("^C\r\n"); return; }
				// Printable input only: control sequences would corrupt the screen.
				if (!/^[\u0020-\u007e]+$/.test(data)) return;
				terminal.write(data);
			};
			const disposable = terminal.onData((data) => {
				// Mirror what is typed only while the peer stays silent.
				if (localEcho && !peerEchoes) echoLocal(data);
				if (socket.readyState === WebSocket.OPEN) {
					lastSendAt = Date.now();
					socket.send(encoder.encode(data));
				}
			});
			socket.onopen = () => socket.send(JSON.stringify({
				...target,
				cols: terminal.cols,
				rows: terminal.rows,
			}));
			// `sawBytes` separates "the far end answered" from "it never did": a failed
			// ssh auth sends text and then closes, which must not read as connected.
			let sawBytes = false;
			let failed = false;
			const report = (state) => { if (typeof onState === "function") onState(state); };
			socket.onmessage = (event) => {
				if (typeof event.data === "string") {
					try {
						const message = JSON.parse(event.data);
						if (message.ok === false) {
							failed = true;
							sawBytes = true;   // 不能再被"收到输出"覆盖成在线
							report("bad");
							terminal.write(`\r\n失败：${message.error}\r\n`);
						}
					} catch (e) { terminal.write(event.data); }
					return;
				}
				if (!sawBytes) { sawBytes = true; report("ok"); }
				// An answer arriving right after a keystroke means the far end echoes:
				// stop mirroring locally so characters are not doubled.
				if (localEcho && !peerEchoes && lastSendAt !== 0 && Date.now() - lastSendAt < 400) peerEchoes = true;
				terminal.write(new Uint8Array(event.data));
			};
			socket.onclose = () => {
				terminal.write("\r\n[连接已关闭]\r\n");
				report(failed || !sawBytes ? "bad" : "closed");
			};
			socket.onerror = () => {
				terminal.write("\r\n[WebSocket 出错]\r\n");
				report("bad");
			};

			return {
				terminal,
				stop: async () => {
					if (fitTimer !== null) clearTimeout(fitTimer);
					try { observer?.disconnect(); } catch (e) {}
					try { disposable.dispose(); } catch (e) {}
					try { socket.close(); } catch (e) {}
					try { terminal.dispose(); } catch (e) {}
				},
			};
		}

		/** Stable identity of one connection, used to key its terminal. */
		function sessionKey(session) {
			if (session.transport === "wired") return `usb:${session.serial ?? ""}`;
			if (session.transport === "serial") {
				const base = `serial:${session.baud ?? ""}`;
				return session.id === undefined ? base : `${base}#${session.id}`;
			}
			// `id` keeps two sessions to the same host distinct (one tunnel each);
			// older entries without an id fall back to the address.
			const base = `${session.kind}://${session.user ?? ""}@${session.host}:${session.port}`;
			return session.id === undefined ? base : `${base}#${session.id}`;
		}

		function adbHandle(handles, session) {
			if (session.transport !== "wired") return null;
			const key = sessionKey(session);
			const byKey = handles.get(key);
			if (byKey !== undefined) return byKey;
			// Legacy sessions carry no serial: fall back to the single live handle.
			return handles.get("usb:") ?? null;
		}

		// One card per way in. Each one owns its own form, so switching SSH -> Telnet
		// shows telnet's fields instead of ssh's (and back).
		const METHODS = [
			{ id: "usb", transport: "wired", kind: "adb", label: "USB 直连", hint: "插线到本机，WebUSB 直连" },
			{ id: "adbtcp", transport: "net", kind: "adbtcp", label: "ADB (tcpip)", hint: "adb connect 主机:5555" },
			{ id: "ssh", transport: "net", kind: "ssh", label: "SSH", hint: "主机:22，用户名+密码" },
			{ id: "telnet", transport: "net", kind: "telnet", label: "Telnet", hint: "主机:23" },
			{ id: "nc", transport: "net", kind: "nc", label: "nc", hint: "裸 TCP，任意端口" },
			{ id: "serial", transport: "serial", kind: "serial", label: "串口", hint: "Web Serial 直连 USB 串口（交换机/开发板）" },
		];
		const BAUD_RATES = [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600];
		const DEFAULT_PORTS = { adbtcp: "5555", ssh: "22", telnet: "23", nc: "23" };

		function emptyForm() {
			return { host: "", port: "", user: "", password: "", baud: "115200" };
		}

		function formStorageKey(kind) {
			return `dsh-ops-terminal:form:${kind}`;
		}

		/** Load every method's own form. Passwords are never written to storage. */
		function loadForms() {
			const out = {};
			for (const method of METHODS) {
				if (method.transport !== "net") continue;
				const form = emptyForm();
				try {
					const saved = JSON.parse(window.localStorage.getItem(formStorageKey(method.kind)) ?? "null");
					if (saved !== null && typeof saved === "object") {
						form.host = String(saved.host ?? "");
						form.port = String(saved.port ?? "");
						form.user = String(saved.user ?? "");
					}
				} catch (e) { /* ignore a corrupt entry */ }
				out[method.id] = form;
			}
			// Carry the pre-accordion "last-form" over once, so an existing user does not
			// have to retype the host they just connected with.
			try {
				const legacy = JSON.parse(window.localStorage.getItem("dsh-ops-terminal:last-form") ?? "null");
				if (legacy !== null && typeof legacy === "object") {
					const kind = legacy.kind === "adb" ? "ssh" : legacy.kind;
					const method = METHODS.find((item) => item.kind === kind);
					if (method !== undefined && out[method.id] !== undefined && out[method.id].host === "") {
						out[method.id].host = String(legacy.host ?? "");
						out[method.id].port = String(legacy.port ?? "");
						out[method.id].user = String(legacy.user ?? "");
					}
				}
			} catch (e) { /* ignore a corrupt entry */ }
			return out;
		}

		/**
		 * Put a selection on the clipboard. `navigator.clipboard` needs a secure
		 * context, so fall back to the old textarea trick for plain http pages.
		 */
		function copyText(text) {
			if (typeof text !== "string" || text === "") return Promise.resolve(false);
			if (navigator.clipboard !== undefined && typeof navigator.clipboard.writeText === "function") {
				return navigator.clipboard.writeText(text).then(() => true).catch(() => copyTextFallback(text));
			}
			return Promise.resolve(copyTextFallback(text));
		}

		function copyTextFallback(text) {
			try {
				const area = document.createElement("textarea");
				area.value = text;
				area.setAttribute("readonly", "");
				area.style.position = "fixed";
				area.style.opacity = "0";
				area.style.left = "-9999px";
				document.body.appendChild(area);
				area.select();
				const ok = document.execCommand("copy");
				area.remove();
				return ok;
			} catch (e) { return false; }
		}

		function styleOnce() {
			if (document.getElementById("dsh-ops-terminal-style") !== null) return;
			const el = document.createElement("style");
			el.id = "dsh-ops-terminal-style";
			el.textContent = CSS;
			document.head.appendChild(el);
		}

		function phoneDefinition() {
			return {
				id: TAB_ID,
				kind: KIND,
				keepMounted: true,
				priority: "extension",
				title: () => "终端管理器",
				guide: [{
					id: "phone-terminal",
					order: 210,
					title: () => "终端管理器",
					description: () => "USB 直连 / ADB tcpip / SSH / Telnet / nc / 串口",
				}],
			};
		}

		function loadBundle() {
			if (window.__DSH_WEBADB !== undefined) return Promise.resolve(window.__DSH_WEBADB);
			if (loadBundle.pending !== undefined) return loadBundle.pending;
			loadBundle.pending = new Promise((resolve, reject) => {
				const script = document.createElement("script");
				script.src = BUNDLE_URL;
				script.async = true;
				script.onload = () => {
					if (window.__DSH_WEBADB !== undefined) resolve(window.__DSH_WEBADB);
					else reject(new Error("bundle 加载了但没有导出 __DSH_WEBADB"));
				};
				script.onerror = () => reject(new Error("无法加载 /dsh-ops-terminal/webadb.js"));
				document.head.appendChild(script);
			});
			return loadBundle.pending;
		}

		function MirrorTab(props) {
			const [status, setStatus] = react.useState("idle");   // idle | connecting | connected | failed
			const [device, setDevice] = react.useState(null);
			const termHostRef = react.useRef(null);
			// session key -> { holder, term }; kept for the life of the tab.
			const termPool = react.useRef(new Map());
			const activeKey = react.useRef(null);
			const [logs, setLogs] = react.useState([]);
			// The 诊断 drawer starts collapsed: no button, drag the edge to open it.
			const [logOpen, setLogOpen] = react.useState(false);
			// Height of the log pane in px, dragged by the splitter; kept in
			// localStorage so the layout survives a reload.
			const [logHeight, setLogHeight] = react.useState(() => {
				try {
					const saved = Number(window.localStorage.getItem("dsh-ops-terminal:log-height"));
					return Number.isFinite(saved) && saved >= 24 ? saved : 140;
				} catch (e) { return 140; }
			});
			// Width of the device rail, dragged by the vertical splitter.
			const [railOpen, setRailOpen] = react.useState(true);
			// A live drag disables the width/height transition: with it on, every
			// pointermove animated toward the target and the handle felt like it was
			// floating behind the cursor.
			const [dragging, setDragging] = react.useState(null);
			const railOpenRef = react.useRef(true);
			const [railWidth, setRailWidth] = react.useState(() => {
				try {
					const saved = Number(window.localStorage.getItem("dsh-ops-terminal:rail-width"));
					return Number.isFinite(saved) && saved >= 48 ? saved : 150;
				} catch (e) { return 150; }
			});

			// Snap stops the rail lands on when released, so dragging feels intentional
			// instead of leaving the panel at an odd width.
			const RAIL_SNAPS = [96, 120, 150, 200, 260, 320];
			const LOG_SNAPS = [60, 100, 140, 200, 280, 360];

			const snap = (value, stops, fallback) => {
				if (stops.length === 0) return fallback;
				let best = stops[0];
				let bestDistance = Math.abs(value - best);
				for (const stop of stops) {
					const distance = Math.abs(value - stop);
					if (distance < bestDistance) { best = stop; bestDistance = distance; }
				}
				return best;
			};

			const onRailDown = (ev) => {
				ev.preventDefault();
				// Capture keeps the drag alive when the pointer leaves the handle or the
				// window; without it the drag ended abruptly at the handle's edge.
				try { ev.currentTarget.setPointerCapture(ev.pointerId); } catch (e) {}
				const handle = ev.currentTarget;
				const startX = ev.clientX;
				const startWidth = railOpen ? railWidth : 0;
				const body = handle.closest?.(".ph-body");
				const ceiling = body === null || body === undefined ? window.innerWidth : Math.max(body.clientWidth - 120, 96);
				let latest = startWidth;
				let frame = null;
				setDragging("rail");

				const paint = () => {
					frame = null;
					setRailWidth(latest);
				};
				const move = (moveEv) => {
					latest = Math.min(Math.max(startWidth + (moveEv.clientX - startX), 0), ceiling);
					// Same rule as the bottom drawer: past the edge it snaps shut.
					if (latest <= 40) {
						if (railOpenRef.current) { railOpenRef.current = false; setRailOpen(false); setRailWidth(150); }
						return;
					}
					if (!railOpenRef.current) railOpenRef.current = true;
					if (!railOpen) setRailOpen(true);
					// One state update per animation frame: pointermove fires far faster than
					// the screen refreshes and that is what made the drag stutter.
					if (frame === null) frame = requestAnimationFrame(paint);
				};
				const up = () => {
					if (frame !== null) { cancelAnimationFrame(frame); frame = null; }
					window.removeEventListener("pointermove", move);
					window.removeEventListener("pointerup", up);
					try { handle.releasePointerCapture(ev.pointerId); } catch (e) {}
					setDragging(null);
					if (latest <= 40) { setRailOpen(false); railOpenRef.current = false; return; }
					setRailOpen(true);
					setRailWidth((value) => {
						const snapped = snap(value, RAIL_SNAPS, value);
						try { window.localStorage.setItem("dsh-ops-terminal:rail-width", String(snapped)); } catch (e) {}
						return snapped;
					});
				};
				window.addEventListener("pointermove", move);
				window.addEventListener("pointerup", up);
			};

			// Accordion: only one card is open at a time; clicking it again folds it.
			const toggleMethod = (method) => {
				setOpenMethod((current) => (current === method.id ? null : method.id));
			};

			// Every method edits its own fields and stores them under its own key, so
			// switching SSH -> Telnet neither clears nor reuses the other one's host.
			// Passwords stay in memory only.
			const updateForm = (method, patch) => {
				setForms((all) => {
					const next = { ...all, [method.id]: { ...(all[method.id] ?? emptyForm()), ...patch } };
					const persisted = { ...next[method.id] };
					delete persisted.password;
					try {
						window.localStorage.setItem(formStorageKey(method.kind), JSON.stringify(persisted));
					} catch (e) { /* storage full or blocked */ }
					return next;
				});
			};

			// The rail's 连接 button: commit the form as a session.
			const markFailed = (id, failed) => {
				if (id === "") return;
				setFailedIds((list) => {
					const has = list.includes(id);
					if (failed === has) return list;
					return failed ? list.concat(id) : list.filter((item) => item !== id);
				});
			};

			const rememberDevice = (entry) => {
				setDevices((list) => {
					const index = list.findIndex((item) => item.id === entry.id);
					if (index >= 0) {
						const next = list.slice();
						next[index] = { ...entry, connectedAt: Date.now() };
						return next;
					}
					return [{ ...entry, connectedAt: Date.now() }, ...list].slice(0, 12);
				});
			};

			const forgetDevice = (id) => {
				setDevices((list) => list.filter((item) => item.id !== id));
			};

			// The 连接 button of one card: commit that card's own form as a session.
			const commit = async (method, form) => {
				if (busyConnect) return;
				setBusyConnect(true);
				setError("");
				try {
					if (method.transport === "serial") {
						const baud = String(Number(form.baud) > 0 ? Number(form.baud) : 115200);
						const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
						const entry = { transport: "serial", kind: "serial", host: "", port: "", user: "", baud, id };
						setSession(entry);
						rememberDevice({
							id: `serial:${baud}#${id}`,
							kind: "串口",
							label: `串口 ${baud}`,
							detail: "Web Serial",
							session: entry,
						});
						return;
					}
					if (method.transport === "net") {
						const host = form.host.trim();
						if (host === "") {
							setError("请填写主机地址");
							return;
						}
						setError("");
						const kind = method.kind;
						const port = String(form.port.trim() || DEFAULT_PORTS[kind] || "23");
						// A fresh id per connect: two SSH sessions to the same host stay two
						// separate tunnels with separate terminals, instead of collapsing into
						// the first one.
						const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
						const entry = { transport: "net", kind, host, port, user: form.user.trim(), password: form.password, id };
						setSession(entry);
						rememberDevice({
							// One row per connection: connecting to the same host twice must give
							// two rows (two tunnels), not one row that keeps replacing its session.
							id: `${kind}:${form.user.trim()}@${host}:${port}#${id}`,
							kind: kind === "ssh" ? "SSH" : kind === "adbtcp" ? "ADB" : kind.toUpperCase(),
							label: (() => {
								const base = `${form.user.trim() ? form.user.trim() + "@" : ""}${host}:${port}`;
								const sameTarget = devices.filter((item) => String(item.id).startsWith(`${kind}:${form.user.trim()}@${host}:${port}#`)).length;
								// Second and later sessions to the same target are numbered.
								return sameTarget === 0 ? base : `${base} · ${sameTarget + 1}`;
							})(),
							detail: "服务器转发",
							session: entry,
						});
					} else {
						const entry = { transport: "wired", kind: "adb", host: "", port: "", user: "", serial: device === null ? "" : device.serial };
						if (handleRef.current !== null && entry.serial !== "") usbHandles.current.set(sessionKey(entry), handleRef.current);
						setSession(entry);
						if (device !== null) {
							rememberDevice({
								id: `usb:${device.serial}`,
								kind: "USB",
								label: device.model,
								detail: `${device.width}×${device.height}`,
								session: entry,
							});
						}
					}
				} finally {
					setBusyConnect(false);
				}
			};

			// 诊断: pull the host log ring. (The old screenrecord/h264 probe belonged
			// to the deleted mirror feature and is gone.)

			const logOpenRef = react.useRef(false);

			const onSplitterDown = (ev) => {
				ev.preventDefault();
				try { ev.currentTarget.setPointerCapture(ev.pointerId); } catch (e) {}
				const handle = ev.currentTarget;
				const startY = ev.clientY;
				const startHeight = logOpen ? logHeight : 0;
				const main = handle.parentElement;
				const ceiling = main === null || main === undefined ? 600 : Math.max(main.clientHeight - 60, 40);
				let latest = startHeight;
				let frame = null;
				setDragging("log");
				const paint = () => {
					frame = null;
					setLogHeight(latest);
				};
				const move = (moveEv) => {
					latest = Math.min(Math.max(startHeight + (startY - moveEv.clientY), 0), ceiling);
					if (latest <= 16) {
						if (logOpenRef.current) { logOpenRef.current = false; setLogOpen(false); setLogHeight(140); }
						return;
					}
					if (!logOpenRef.current) { logOpenRef.current = true; void runDiagnose(); }
					if (!logOpen) setLogOpen(true);
					if (frame === null) frame = requestAnimationFrame(paint);
				};
				const up = () => {
					if (frame !== null) { cancelAnimationFrame(frame); frame = null; }
					window.removeEventListener("pointermove", move);
					window.removeEventListener("pointerup", up);
					try { handle.releasePointerCapture(ev.pointerId); } catch (e) {}
					setDragging(null);
					if (latest <= 16) { setLogOpen(false); logOpenRef.current = false; return; }
					setLogOpen(true);
					setLogHeight((value) => {
						const snapped = snap(value, LOG_SNAPS, value);
						try { window.localStorage.setItem("dsh-ops-terminal:log-height", String(snapped)); } catch (e) {}
						return snapped;
					});
				};
				window.addEventListener("pointermove", move);
				window.addEventListener("pointerup", up);
			};
			const [session, setSession] = react.useState(null);
			// Connected devices, newest first. Clicking a row re-attaches the terminal
			// to that device; the 断开 button on the row closes it.
			const [devices, setDevices] = react.useState(() => {
				// The rail should survive a reload: a device you connected once is still
				// listed (with its last known state) instead of the rail going empty.
				try {
					const raw = window.localStorage.getItem("dsh-ops-terminal:devices");
					const list = raw === null ? [] : JSON.parse(raw);
					return Array.isArray(list) ? list.filter((item) => item !== null && typeof item === "object" && item.session !== undefined) : [];
				} catch (e) { return []; }
			});
			// Devices whose last attempt failed: they keep a red dot until they work.
			const [failedIds, setFailedIds] = react.useState([]);
			const [copied, setCopied] = react.useState(false);
			const copiedTimer = react.useRef(null);
			const flashCopied = () => {
				setCopied(true);
				if (copiedTimer.current !== null) clearTimeout(copiedTimer.current);
				copiedTimer.current = setTimeout(() => setCopied(false), 900);
			};
			// Per-session connection state, so a failed ssh/or the shell exiting is
			// visible in the rail instead of hiding inside the terminal text.
			// The sidebar's own tab reader: `tab.signal` aborts the moment the tab is
			// closed, which is the only authoritative "closed" event. DOM guessing is
			// kept as a fallback for compositions that do not provide this hook.
			const tabInfoHook = props !== undefined && props !== null && typeof props.useTabInfo === "function"
				? props.useTabInfo
				: null;
			let tabSignal = null;
			if (tabInfoHook !== null) {
				try { tabSignal = tabInfoHook().tab.signal } catch (e) { tabSignal = null; }
			}
			const rootRef = react.useRef(null);
			const logBoxRef = react.useRef(null);
			const connRef = react.useRef(new Map());
			const pendingTerminals = react.useRef(new Set());
			const [connTick, setConnTick] = react.useState(0);
			const resetConn = (target) => {
				const key = target === null ? "" : sessionKey(target);
				if (key === "") return;
				connRef.current.delete(key);
				setConnTick((tick) => tick + 1);
			};

			const setConn = (key, state) => {
				if (key === undefined || key === "") return;
				if (connRef.current.get(key) === state) return;
				connRef.current.set(key, state);
				setConnTick((tick) => tick + 1);
			};

			react.useEffect(() => {
				try { window.localStorage.setItem("dsh-ops-terminal:devices", JSON.stringify(devices.slice(0, 12))); } catch (e) {}
			}, [devices]);

			// Ending the panel ends its sessions: closing the tab must behave like closing
			// a terminal window, with no background leftovers.
			react.useEffect(() => {
				const teardown = () => {
					for (const entry of termPool.current.values()) {
						try { void entry.term.stop(); } catch (e) {}
						try { entry.holder.remove(); } catch (e) {}
					}
					termPool.current.clear();
					activeKey.current = null;
					const handle = handleRef.current;
					handleRef.current = null;
					if (handle !== null && window.__DSH_WEBADB !== undefined) {
						void window.__DSH_WEBADB.close(handle.adb).catch(() => {});
					}
					setSession(null);
				};

				// Authoritative path: the tab's own abort signal.
				let releaseSignal = null;
				if (tabSignal !== null) {
					if (tabSignal.aborted) { teardown(); return undefined; }
					const onAbort = () => teardown();
					tabSignal.addEventListener("abort", onAbort);
					// The DOM watch below stays as a second opinion; both call the same teardown.
					releaseSignal = () => tabSignal.removeEventListener("abort", onAbort);
				}

				const owner = rootRef.current === null ? null : rootRef.current.closest("[data-sidebar-right-tab]");
				const tabId = owner === null ? null : owner.getAttribute("data-sidebar-right-tab");
				const gone = () => {
					// No attribute anywhere: the panel was closed (or the strip re-rendered).
					if (tabId === null) return rootRef.current !== null && rootRef.current.offsetParent === null;
					return document.querySelectorAll(`[data-sidebar-right-tab="${tabId}"]`).length < 2;
				};
				const check = () => { if (gone()) { observer.disconnect(); clearInterval(timer); teardown(); } };
				const observer = new MutationObserver(check);
				observer.observe(document.body, { childList: true, subtree: true });
				// A cheap backstop in case the close did not touch the observed subtree.
				const timer = setInterval(check, 1000);
				return () => {
					observer.disconnect();
					clearInterval(timer);
					if (releaseSignal !== null) releaseSignal();
				};
			}, [tabSignal]);

			// Closing the panel must end its work: without this the pooled xterm
			// instances and their WebSockets stayed alive in the background forever.
			react.useEffect(() => () => {
				for (const entry of termPool.current.values()) {
					try { void entry.term.stop(); } catch (e) {}
					try { entry.holder.remove(); } catch (e) {}
				}
				termPool.current.clear();
				activeKey.current = null;
				const handle = handleRef.current;
				handleRef.current = null;
				if (handle !== null && window.__DSH_WEBADB !== undefined) {
					void window.__DSH_WEBADB.close(handle.adb).catch(() => {});
				}
			}, []);

			// Resolve a session back to the device row it came from (needs `devices` above).
			const deviceIdOf = (target) => {
				if (target === null || target === undefined) return "";
				const key = sessionKey(target);
				const found = devices.find((item) => sessionKey(item.session) === key);
				return found === undefined ? "" : found.id;
			};
			const [busyConnect, setBusyConnect] = react.useState(false);
			// Accordion: which card is expanded (null = all folded).
			const [openMethod, setOpenMethod] = react.useState(null);
			// Per-method form data, keyed by method id, loaded from localStorage.
			const [forms, setForms] = react.useState(loadForms);
			const [error, setError] = react.useState("");
			const handleRef = react.useRef(null);
			// sessionKey -> WebUSB adb handle, so a wired session remembers which
			// device it belongs to even after another one was connected.
			const usbHandles = react.useRef(new Map());

			// Errors still surface: the drawer pops open on a failure instead of
			// hiding it behind a collapsed edge.
			react.useEffect(() => {
				if (error !== "") setLogOpen(true);
			}, [error]);

			const note = (text) => {
				const api = window.__DSH_WEBADB;
				if (api !== undefined && typeof api.note === "function") api.note(`[ui] ${text}`);
			};

			// Host lines, appended incrementally as they appear.
			const [extraLogs, setExtraLogs] = react.useState([]);

			const lastClientLog = react.useRef("");
			const pullLogs = react.useCallback(() => {
				const api = window.__DSH_WEBADB;
				if (api === undefined || typeof api.logs !== "function") return;
				const next = api.logs().slice(-200);
				// Identical text means no re-render: this used to replace the array twice
				// a second, and with six sessions that re-render was the lag you felt.
				const joined = next.join("\n");
				if (joined === lastClientLog.current) return;
				lastClientLog.current = joined;
				setLogs(next);
			}, []);

			// The host keeps its own ring (relay open / ssh auth / errors). It used to be
			// fetched only by the one-shot 诊断 action, so live host lines never reached
			// the drawer — including the reason a connection failed.
			const hostSeqRef = react.useRef(0);
			const pullHostLogs = react.useCallback(() => {
				// Ask only for lines newer than the last one seen. Re-fetching the whole
				// ring every poll is what duplicated the log over and over.
				fetch(`/dsh-ops-terminal/logs?since=${hostSeqRef.current}`, { credentials: "same-origin" })
					.then((res) => res.json())
					.then((data) => {
						if (data.ok !== true || !Array.isArray(data.lines)) return;
						if (typeof data.seq === "number") hostSeqRef.current = data.seq;
						if (data.lines.length === 0) return;
						setExtraLogs((old) => {
							const next = old.concat(data.lines.map((line) => `[host] ${line}`));
							return next.length > 400 ? next.slice(-400) : next;
						});
					})
					.catch(() => {});
			}, []);

			// The drawer now streams host logs itself; this stays as the on-demand refresh
			// (opening the drawer), without copying lines into the bundle's own buffer —
			// that duplication showed every host line twice.
			const runDiagnose = async () => {
				pullHostLogs();
				pullLogs();
			};

			/** Reconnect with the same parameters the row was created with. */
			const reconnect = async (target) => {
				if (target === null || target === undefined) return;
				if (target.transport === "wired") { void connect(); return; }
				if (target.transport === "serial") {
					await commit({ transport: "serial", kind: "serial" },
						{ host: "", port: "", user: "", password: "", baud: String(target.baud ?? "115200") });
					return;
				}
				await commit({ transport: "net", kind: target.kind },
					{ host: target.host, port: target.port, user: target.user ?? "", password: target.password ?? "" });
			};

			const closeSessionTerminal = (key) => {
				setConn(key, "closed");
				const entry = termPool.current.get(key);
				if (entry === undefined) return;
				termPool.current.delete(key);
				try { void entry.term.stop(); } catch (e) {}
				try { entry.holder.remove(); } catch (e) {}
			};

			const disconnect = react.useCallback(async () => {
				const key = activeKey.current;
				if (key !== null) closeSessionTerminal(key);
				setSession(null);
				for (const entry of termPool.current.values()) {
					try { void entry.term.stop(); } catch (e) {}
					try { entry.holder.remove(); } catch (e) {}
				}
				termPool.current.clear();
				activeKey.current = null;
				const handle = handleRef.current;
				handleRef.current = null;
				setDevice(null);
				setStatus("idle");
				if (handle !== null && window.__DSH_WEBADB !== undefined) {
					await window.__DSH_WEBADB.close(handle.adb).catch(() => {});
				}
			}, []);

			const connect = async () => {
				setError("");
				setStatus("connecting");
				if (session !== null) resetConn(session);
				try {
					const api = await loadBundle();
					const support = api.support();
					if (!support.ok) {
						setStatus("failed");
						setError(support.reason === "insecure-context"
							? "当前页面不是安全上下文（WebUSB 只在 https 或 localhost 下可用）。用 Chrome 启动参数把这个地址加进白名单后重启浏览器。"
							: "这个浏览器没有 WebUSB，请用 Chrome 或 Edge。");
						return;
					}

					// The chooser opens ONCE. Retries reuse the chosen device: showing the
					// picker again on every retry was both confusing and a fresh source of
					// cancelled transfers.
					const picked = await api.pickUsbDevice();

					// WebUSB transfers get cancelled for real reasons: another program
					// claimed the interface, the cable wiggled, or the browser timed out.
					let handle;
					let lastError;
					for (let attempt = 1; attempt <= 3; attempt++) {
						try {
							handle = await api.attach();
							lastError = null;
							break;
						} catch (error) {
							const msg = error && error.message ? error.message : String(error);
							lastError = error;
							if (msg === "cancelled") break;
							if (attempt === 3) break;
							note(`USB 连接失败（第 ${attempt} 次）：${msg}，正在重试…`);
							setError(`连接失败：${msg}（第 ${attempt} 次，正在重试…）`);
							pullLogs();
							// give the USB stack a moment to settle before re-claiming
							await new Promise((resolve) => setTimeout(resolve, 900 * attempt));
						}
					}
					if (lastError !== null) throw lastError;

					handleRef.current = handle;
					setDevice({ serial: handle.serial, model: handle.model, width: handle.width, height: handle.height });
					setStatus("connected");
					const session = { transport: "wired", kind: "adb", host: "", port: "", user: "", serial: handle.serial };
					usbHandles.current.set(sessionKey(session), handle);
					usbHandles.current.set("usb:", handle);
					setSession(session);
					rememberDevice({
						id: `usb:${handle.serial}`,
						kind: "USB",
						label: handle.model,
						detail: `${handle.width}×${handle.height}`,
						session,
					});
					pullLogs();
				} catch (e) {
					const message = e && e.message ? e.message : String(e);
					setStatus("failed");
					if (message === "cancelled") {
						setError("已取消选择设备");
						return;
					}
					// A device's ADB interface can only be claimed by one program, and a
					// running `adb` server usually wins. Say how to free it.
					if (/in use|busy|claim|Access denied|Unable to claim|transfer was cancelled|cancelled/i.test(message)) {
						setError("连接失败：手机的 USB 接口被占用了。\n"
							+ "在插手机那台电脑上执行 `adb kill-server`（并关掉 Android Studio / scrcpy / 手机助手），"
							+ "然后拔插一次数据线，再点「连接手机」。");
						return;
					}
					setError(`连接失败：${message}`);
				}
			};

			react.useEffect(() => { styleOnce(); }, []);

			// One terminal PER SESSION, kept alive in a pool. Switching the device list
			// used to stop the old terminal and create a fresh one — the screen cleared
			// and the scrollback was gone, which read as "the page refreshed itself".
			// Now each session keeps its own xterm instance and its own container; only
			// the container for the active session is visible.
			react.useEffect(() => {
				if (session === null) {
					// hide whatever is on screen but keep the instances for later
					for (const entry of termPool.current.values()) entry.holder.style.display = "none";
					activeKey.current = null;
					return undefined;
				}
				const host = termHostRef.current;
				if (host === null) return undefined;

				const key = sessionKey(session);
				activeKey.current = key;
				let cancelled = false;

				const show = (entry) => {
					for (const other of termPool.current.values()) {
						if (other === entry) continue;
						other.holder.style.display = "none";
						// A hidden terminal has no business blinking a cursor.
						try { other.term.terminal.options.cursorBlink = false } catch (e) {}
					}
					entry.holder.style.display = "block";
					try { entry.term.terminal.options.cursorBlink = true } catch (e) {}
					try { entry.term.terminal.refresh?.(0, entry.term.terminal.rows - 1); } catch (e) {}
					try { entry.term.terminal.focus?.(); } catch (e) {}
				};

				const existing = termPool.current.get(key);
				if (existing !== undefined) {
					show(existing);
					return undefined;
				}

				// A second run for the same session (React replay, fast switching) used to
				// build a second terminal whose onData also echoed — every nc character
				// showed up twice. One in-flight creation per key.
				const pending = pendingTerminals.current;
				if (pending.has(key)) return undefined;
				pending.add(key);
				// Not visited yet: give this session its own container and terminal.
				const holder = document.createElement("div");
				holder.className = "ph-term-holder";
				holder.style.height = "100%";
				host.appendChild(holder);
				(async () => {
					try {
						let term;
						if (session.transport === "net") {
							term = await startNetworkTerminal(holder, session, (state) => { setConn(key, state); });
						} else if (session.transport === "serial") {
							term = await startSerialTerminal(holder, session, (state) => { setConn(key, state); });
						} else {
							// A USB session belongs to the device it was opened against.
							const handle = adbHandle(usbHandles.current, session);
							if (handle === null) {
								note("有线模式需要先连接手机");
								pullLogs();
								holder.remove();
								return;
							}
							term = await window.__DSH_WEBADB.startTerminal(handle.adb, holder, {
								fontSize: 12,
								target: { kind: "adb" },
								// The shell exited (Ctrl-D / `exit`): forget this terminal so
								// re-picking the device opens a fresh one.
								onExit: () => {
									setConn(key, "closed");
									note("会话已结束，重新连接设备即可继续");
									pullLogs();
								},
							});
						}
						if (cancelled) {
							await term.stop();
							holder.remove();
							return;
						}
						// Someone else won the race: drop this duplicate instead of leaving
						// a second terminal writing into the same place.
						if (termPool.current.has(key)) {
							await term.stop();
							holder.remove();
							return;
						}
						termPool.current.set(key, { holder, term });
						// Selecting with the mouse copies at once: Ctrl+C in a terminal sends
						// SIGINT, and Ctrl+Shift+C opens devtools — neither is a copy.
						const inner = term.terminal;
						if (inner !== undefined && typeof inner.onSelectionChange === "function") {
							inner.onSelectionChange(() => {
								const text = typeof inner.getSelection === "function" ? inner.getSelection() : "";
								if (text === "") return;
								void copyText(text).then((ok) => { if (ok) flashCopied(); });
							});
						}
						// A live terminal is a live connection: without this a session that
						// ended once (Ctrl-D) kept its amber dot after reconnecting.
						setConn(key, "ok");
						markFailed(deviceIdOf(session), false);
						show({ holder, term });
						pullLogs();
					} catch (e) {
						const message = e && e.message ? e.message : String(e);
						note(`terminal failed: ${message}`);
						markFailed(deviceIdOf(session), true);
						setError(`终端启动失败：${message}`);
						holder.remove();
						pullLogs();
					}
				})().finally(() => { pending.delete(key); });
				return () => { cancelled = true; };
			}, [session]);

			// Keep the log strip live: without this it showed the lines captured at
			// connect time and hid everything the stream path logged afterwards.
			react.useEffect(() => {
				// Only while the drawer is open: polling a hidden panel woke the whole
				// component tree every half second, which is what made many sessions feel
				// heavy. Opening it refreshes once immediately.
				if (!logOpen) return undefined;
				pullLogs();
				pullHostLogs();
				const client = setInterval(pullLogs, 800);
				const host = setInterval(pullHostLogs, 2000);
				return () => { clearInterval(client); clearInterval(host); };
			}, [logOpen, session, status, pullLogs, pullHostLogs]);

			react.useEffect(() => {
				const box = logBoxRef.current;
				if (box === null) return;
				const gap = box.scrollHeight - box.scrollTop - box.clientHeight;
				// Follow the tail unless the reader scrolled up to inspect something.
				if (gap < 40) box.scrollTop = box.scrollHeight;
			}, [logs, extraLogs, error, logOpen]);

			// Layout: a device rail on the left, the terminal in the middle and the
			// diagnostics pane at the bottom. Every boundary is draggable.
			return h("div", { ref: rootRef, className: "ph-root" },
				h("div", { className: "ph-body" },
					h("div", {
						className: "ph-rail" + (railOpen ? "" : " is-closed") + (dragging === "rail" ? " is-dragging" : ""),
						style: { width: railOpen ? `${railWidth}px` : "0px" },
					},
						h("div", { className: "ph-rail-title" }, "已连接"),
						devices.length === 0
							? h("div", { className: "ph-rail-empty" }, "还没有连接的设备")
							: h("div", { className: "ph-devices" },
								devices.map((entry) => {
									const isActive = session !== null && sessionKey(entry.session) === sessionKey(session);
									// One glance per device: green talks, amber means "look here", red means it is down.
									const poolKey = entry.session === null ? "" : sessionKey(entry.session);
									const failedBefore = failedIds.includes(entry.id);
									// The live connection state wins: a terminal object can exist while
									// its ssh auth failed, which used to leave the dot green.
									const conn = connRef.current.get(poolKey) ?? "";
									const dot = failedBefore || conn === "bad"
										? "is-bad"
										: conn === "closed"
											? "is-idle"
											: conn === "ok"
												? "is-ok"
												: !isActive
													? (termPool.current.has(poolKey) ? "is-ok" : "is-idle")
													: status === "connecting"
														? "is-warn"
														: (error !== "" || status === "failed")
															? "is-bad"
															: termPool.current.has(poolKey) ? "is-ok" : "is-warn";
									const dotTitle = dot === "is-ok" ? "已连接，可操作"
										: dot === "is-bad" ? "连不上（查看底部诊断）"
										: dot === "is-warn" ? "连接中 / 终端未就绪"
										: conn === "closed" ? "会话已结束（重新连接即可）"
										: "空闲（点一下切换）";
									return h("div", {
									key: entry.id,
									className: "ph-device" + (isActive ? " ph-on" : ""),
								},
									h("span", { className: "ph-dot " + dot, title: dotTitle, "aria-label": dotTitle }),
									h("button", {
										className: "ph-device-main",
										type: "button",
										title: `${entry.label}\n单击：切到这条会话　双击：重新连接`,
										onClick: () => {
											// Re-attach the terminal to this device.
											setSession(entry.session);
										},
										onDoubleClick: () => { void reconnect(entry.session); },
									},
										h("span", { className: "ph-device-kind" }, entry.kind),
										h("span", { className: "ph-device-name" }, entry.label),
										entry.detail !== "" ? h("span", { className: "ph-device-detail" }, entry.detail) : null),
									h("button", {
										className: "ph-device-x",
										type: "button",
										title: "断开并移除",
										onClick: () => {
											// 这个 ✕ 必须真的结束那一条连接：只删行的话，池里的
											// xterm 和它的 WebSocket 会一直留着，对端会话永远不断。
											const key = sessionKey(entry.session);
											closeSessionTerminal(key);
											termPool.current.delete(key);
											setSession((current) => (current === entry.session ? null : current));
											setConn(key, "closed");
											forgetDevice(entry.id);
											if (entry.session.transport === "wired") void disconnect();
										},
									}, "✕"));
								})),
						h("div", { className: "ph-rail-title" }, "连接方式"),
						// Accordion: one card per way in, folded to a single row. Click the
						// row to expand its own form; only one card is open at a time.
						h("div", { className: "ph-methods" },
							METHODS.map((method) => {
								const open = openMethod === method.id;
								const form = forms[method.id] ?? emptyForm();
								const isUsb = method.transport === "wired";
								const isSerial = method.transport === "serial";
								const needsHost = !isUsb && !isSerial;
								const connectDisabled = busyConnect || (needsHost && form.host.trim() === "");
								const field = (label, inputProps) => h("label", { className: "ph-field" },
									h("span", { className: "ph-field-label" }, label),
									h("input", {
										className: "ph-input",
										spellCheck: false,
										autoComplete: "off",
										...inputProps,
									}));
								return h("div", { key: method.id, className: "ph-card" + (open ? " is-open" : "") },
									h("button", {
										className: "ph-method-head",
										type: "button",
										title: method.hint,
										"aria-expanded": open,
										onClick: () => toggleMethod(method),
									},
										h("span", { className: "ph-method-arrow" }, open ? "▾" : "▸"),
										h("span", { className: "ph-method-text" },
											h("span", { className: "ph-method-name" }, method.label),
											h("span", { className: "ph-method-hint" }, method.hint))),
									open ? h("div", { className: "ph-card-body" },
										isUsb
											? h("div", { className: "ph-card-hint" }, "插好 USB 线并打开 USB 调试，然后连接。")
											: null,
										isSerial ? h("div", { className: "ph-card-hint" }, "浏览器直接打开串口（需要 Chrome/Edge，非 https 页面要先在 chrome://flags 里放行该地址）。") : null,
										isSerial ? h("div", { className: "ph-field" },
											h("span", { className: "ph-field-label" }, "波特率"),
											h("select", {
												className: "ph-input",
												value: form.baud,
												onChange: (ev) => updateForm(method, { baud: ev.target.value }),
											}, BAUD_RATES.map((rate) => h("option", { key: rate, value: String(rate) }, `${rate} 8N1`)))) : null,
										method.kind === "ssh" ? field("用户", {
											value: form.user, placeholder: "root",
											onChange: (ev) => updateForm(method, { user: ev.target.value }),
										}) : null,
										method.kind === "ssh" ? field("密码", {
											value: form.password, placeholder: "••••••",
											type: "password",
											onChange: (ev) => updateForm(method, { password: ev.target.value }),
										}) : null,
										needsHost ? field("主机", {
											value: form.host, placeholder: "192.168.1.10",
											onChange: (ev) => updateForm(method, { host: ev.target.value }),
										}) : null,
										needsHost ? field("端口", {
											value: form.port, placeholder: DEFAULT_PORTS[method.kind] ?? "23",
											onChange: (ev) => updateForm(method, { port: ev.target.value }),
										}) : null,
										h("button", {
											className: "ph-btn ph-btn-main",
											type: "button",
											disabled: connectDisabled,
											title: needsHost && form.host.trim() === "" ? "先填写主机地址" : isSerial ? "选择串口设备" : "",
											onClick: () => {
												if (isUsb) { void connect(); return; }
												void commit(method, form);
											},
										}, busyConnect ? "连接中…" : isUsb ? "连接手机" : isSerial ? "连接串口" : "连接")) : null);
							}))),
					h("div", { className: "ph-vsplit", onPointerDown: onRailDown, title: "拖动调整设备栏宽度" }),
					h("div", { className: "ph-main" },
						h("div", { className: "ph-shell" },
								h("div", { ref: termHostRef, className: "ph-term" }),
								copied ? h("div", { className: "ph-copied" }, "已复制") : null,
								// The 诊断 drawer: no toggle button. Its top edge is the splitter —
								// drag it up to open, drag it back down to the edge and it snaps shut.
								h("div", {
									className: "ph-split",
									onPointerDown: onSplitterDown,
									title: "拖动打开/收起诊断",
								}),
								h("div", {
									className: "ph-drawer" + (logOpen ? " is-open" : "") + (dragging === "log" ? " is-dragging" : ""),

									style: { height: logOpen ? `${logHeight}px` : "0px" },
								},
									logOpen ? h("div", { ref: logBoxRef, className: "ph-logs" },
										error !== "" ? h("div", { className: "ph-err" }, error) : null,
										[...extraLogs, ...logs].slice(-300).map((line, index) => h("div", { key: index }, line))) : null)))));
		}

		function apply(ctx) {
			ctx.effect(() => {
				const tabs = ctx.sidebarRightTabs;
				if (tabs === undefined || typeof tabs.register !== "function") {
					console.error("[ops-terminal] sidebarRightTabs is unavailable");
					return () => {};
				}
				return tabs.register(phoneDefinition());
			}, "ops-terminal: page type");

			ctx.inject(["slots"], (scope) => {
				if (!scope || !scope.slots || typeof scope.slots.register !== "function") return;
				scope.slots.inject("sidebar.right.pane.tab", () => scope.slots.register(
					{ name: "sidebar.right.pane.tab", key: TAB_ID },
					(props) => h(MirrorTab, props)));
			});
		}

		exports.name = name;
		exports.inject = inject;
		exports.apply = apply;
		exports.__test = { MirrorTab };
		return module.exports;
	}
});
