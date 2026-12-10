namespace Meowv.Api.Host.System.Setup;

internal static class AuthSetupPage
{
    internal const string Html = """
                                 <!doctype html>
                                 <html lang="zh-CN">
                                   <head>
                                     <meta charset="utf-8" />
                                     <meta name="viewport" content="width=device-width,initial-scale=1" />
                                     <meta name="referrer" content="no-referrer" />
                                     <meta name="color-scheme" content="light" />
                                     <title>服务初始化 · Meowv API</title>
                                     <style>

                                       :root {
                                         color-scheme: light;
                                         font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
                                         --bg: #f8fafc;
                                         --surface: #ffffff;
                                         --surface-soft: #f1f5f9;
                                         --text: #0f172a;
                                         --muted: #475569;
                                         --faint: #94a3b8;
                                         --line: #e2e8f0;
                                         --accent: #2563eb;
                                         --accent-dark: #1d4ed8;
                                         --accent-soft: #eff6ff;
                                         --ok: #047857;
                                         --ok-soft: #ecfdf5;
                                         --warn: #b45309;
                                         --warn-soft: #fff7ed;
                                         --danger: #b91c1c;
                                         --danger-soft: #fef2f2;
                                         --radius: 8px;
                                         --topbar: 56px;
                                       }
                                       * { box-sizing: border-box; }
                                       [hidden] { display: none !important; }
                                       body { margin: 0; min-height: 100svh; background: var(--bg); color: var(--text); font-size: 14px; line-height: 1.5; }
                                       h1, h2, h3, p, ol { margin: 0; }
                                       svg { display: block; flex-shrink: 0; }
                                       a { color: inherit; text-decoration: none; }
                                       button, input, select { font: inherit; }
                                       button { cursor: pointer; border: 0; }
                                       button:disabled { cursor: not-allowed; opacity: .55; }
                                       button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible {
                                         outline: 2px solid var(--accent); outline-offset: 2px;
                                       }
                                       input:not([type="checkbox"]), select {
                                         width: 100%; min-width: 0; height: 40px;
                                         border: 1px solid var(--line); border-radius: var(--radius);
                                         padding: 0 11px; background: var(--surface); color: var(--text); font-size: 13px;
                                       }
                                       input::placeholder { color: var(--faint); }
                                       input:focus, select:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 3px #2563eb1a; }
                                       input[readonly] { background: var(--surface-soft); color: var(--muted); }
                                       label { display: block; font-size: 12px; font-weight: 500; color: var(--muted); }
                                       label > input, label > select { margin-top: 6px; font-weight: 400; }
                                       .check-line { display: flex; align-items: center; gap: 8px; font-weight: 500; line-height: 1.5; }
                                       #qq-qr { max-width: 100%; height: auto; }
                                       .sr-only {
                                         position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
                                         overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;
                                       }

                                       /* 顶栏 */
                                       .topbar {
                                         position: sticky; top: 0; z-index: 20;
                                         display: flex; align-items: center; justify-content: space-between; gap: 16px;
                                         height: var(--topbar); padding: 0 24px;
                                         background: var(--surface); border-bottom: 1px solid var(--line);
                                       }
                                       .brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
                                       .brand-mark {
                                         width: 28px; height: 28px; border-radius: 7px; flex-shrink: 0;
                                         display: grid; place-items: center; color: #fff; background: var(--accent);
                                       }
                                       .brand-name { font-size: 14px; font-weight: 600; white-space: nowrap; }
                                       .brand-sep { color: var(--faint); }
                                       .brand-crumb { font-size: 13px; color: var(--muted); white-space: nowrap; }
                                       .topbar-meta { display: flex; align-items: center; gap: 6px; }
                                       .topbar-link {
                                         display: inline-flex; align-items: center; height: 36px; padding: 0 9px;
                                         border-radius: 7px; color: var(--muted); font-size: 12px; font-weight: 500;
                                         transition: background .15s, color .15s;
                                       }
                                       .topbar-link:hover { background: var(--surface-soft); color: var(--text); }
                                       .global-status {
                                         display: inline-flex; align-items: center; gap: 7px;
                                         padding: 5px 9px; border: 1px solid var(--line); border-radius: 999px;
                                         background: var(--surface-soft); color: var(--muted);
                                         font-size: 11px; font-weight: 500; white-space: nowrap;
                                       }
                                       .global-status:before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: var(--faint); }
                                       .global-status[data-state="done"] { background: var(--ok-soft); border-color: #d1fae5; color: var(--ok); }
                                       .global-status[data-state="done"]:before { background: var(--ok); }
                                       .global-status[data-state="warning"] { background: var(--warn-soft); border-color: #fed7aa; color: var(--warn); }
                                       .global-status[data-state="warning"]:before { background: var(--warn); }

                                       /* 侧边栏 */
                                       .app-body { display: grid; grid-template-columns: 232px minmax(0, 1fr); }
                                       .sidebar {
                                         position: sticky; top: var(--topbar); height: calc(100svh - var(--topbar));
                                         display: flex; flex-direction: column; gap: 24px;
                                         padding: 20px 12px; overflow-y: auto;
                                         background: var(--surface); border-right: 1px solid var(--line);
                                       }
                                       .side-heading { padding: 0 10px 8px; font-size: 11px; font-weight: 600; color: var(--faint); }
                                       .steps { list-style: none; padding: 0; display: grid; gap: 2px; }
                                       .step { display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: 6px; }
                                       .step-number {
                                         width: 22px; height: 22px; display: grid; place-items: center; flex-shrink: 0;
                                         border: 1px solid var(--line); border-radius: 50%;
                                         background: var(--surface-soft); color: var(--faint);
                                         font-size: 10px; font-weight: 600;
                                       }
                                       .step strong { display: block; font-size: 13px; font-weight: 500; color: var(--muted); }
                                       .step[data-state="current"] { background: var(--accent-soft); }
                                       .step[data-state="current"] .step-number { background: var(--accent); border-color: var(--accent); color: #fff; }
                                       .step[data-state="current"] strong { color: var(--accent); font-weight: 600; }
                                       .step[data-state="done"] .step-number { background: var(--ok-soft); border-color: #d1fae5; color: var(--ok); }
                                       .step[data-state="done"] strong { color: var(--muted); }
                                       .step[data-state="warning"] .step-number { background: var(--warn-soft); border-color: #fed7aa; color: var(--warn); }
                                       .side-nav { display: grid; gap: 2px; padding-top: 12px; border-top: 1px solid var(--line); }
                                       .nav-item {
                                         display: flex; align-items: center; padding: 7px 10px; border-radius: 6px;
                                         color: var(--muted); font-size: 13px; transition: background .15s, color .15s;
                                       }
                                       .nav-item:hover { background: var(--surface-soft); color: var(--text); }
                                       #meowv-os-stats {
                                         display: grid; grid-template-columns: minmax(0, 1fr) auto;
                                         gap: 8px 24px; max-width: 560px; margin: 16px 0;
                                       }
                                       #meowv-os-stats dt { font-size: 13px; color: var(--muted); }
                                       #meowv-os-stats dd { margin: 0; font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; }

                                       /* 主内容 */
                                       .app-body > * { min-width: 0; }
                                       .main { width: 100%; max-width: 1120px; margin: 0 auto; padding: 28px 32px 64px; }
                                       .page-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
                                       .page-title { font-size: 24px; font-weight: 600; letter-spacing: -.4px; }
                                       .workspace-toolbar { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
                                       .quick-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; margin-bottom: 20px; }
                                       .quick-card {
                                         display: flex; align-items: center; gap: 10px; min-width: 0;
                                         padding: 12px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface);
                                         transition: border-color .15s, background .15s;
                                       }
                                       .quick-card:hover { border-color: #bfdbfe; background: var(--accent-soft); }
                                       .quick-icon {
                                         width: 32px; height: 32px; flex-shrink: 0; border-radius: 7px;
                                         display: grid; place-items: center; background: var(--accent-soft); color: var(--accent);
                                       }
                                       .quick-card strong { display: block; font-size: 13px; font-weight: 500; white-space: nowrap; }

                                       .panel {
                                         background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius);
                                         padding: 20px 22px; margin-bottom: 16px; scroll-margin-top: 72px;
                                       }
                                       .panel:target { border-color: #bfdbfe; }
                                       .panel-head {
                                         display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;
                                         padding-bottom: 14px; margin-bottom: 16px; border-bottom: 1px solid var(--line);
                                       }
                                       .card-title { display: flex; align-items: center; gap: 10px; min-width: 0; }
                                       .icon {
                                         width: 34px; height: 34px; flex-shrink: 0; border-radius: 8px;
                                         display: grid; place-items: center; background: var(--accent-soft); color: var(--accent);
                                       }
                                       .panel h2 { font-size: 16px; font-weight: 600; letter-spacing: -.2px; }
                                       .panel > .description, .panel > .status-note, .panel > .form-stack, .panel > .actions { max-width: 760px; }
                                       .pill {
                                         display: inline-flex; align-items: center; flex-shrink: 0;
                                         padding: 3px 8px; border: 1px solid transparent; border-radius: 5px;
                                         background: var(--surface-soft); color: var(--muted);
                                         font-size: 11px; white-space: nowrap;
                                       }
                                       .pill[data-state="done"] { background: var(--ok-soft); color: var(--ok); }
                                       .pill[data-state="warning"] { background: var(--warn-soft); color: var(--warn); }

                                       .form-stack { display: grid; gap: 14px; }
                                       .form-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
                                       .actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
                                       .actions.tight { margin-top: 12px; }
                                       #qq-qr-box, #qq-users { margin-top: 12px; }
                                       .hint { font-size: 11px; color: var(--faint); line-height: 1.7; }
                                       .description { font-size: 13px; color: var(--muted); margin-bottom: 14px; line-height: 1.7; }
                                       .status-note { font-size: 12px; color: var(--muted); line-height: 1.75; }
                                       .verification-hint { font-size: 12px; color: var(--muted); line-height: 1.8; margin-bottom: 12px; }
                                       .notice {
                                         padding: 10px 12px; margin-bottom: 16px; border: 1px solid #bfdbfe; border-radius: var(--radius);
                                         background: var(--accent-soft); color: var(--accent); font-size: 12px; line-height: 1.7; overflow-wrap: anywhere;
                                       }
                                       .notice[data-kind="error"] { background: var(--danger-soft); border-color: #fecaca; color: var(--danger); }
                                       .notice[data-kind="success"] { background: var(--ok-soft); border-color: #d1fae5; color: var(--ok); }
                                       .code-box { padding: 14px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface-soft); }
                                       .code-box label { font-size: 11px; color: var(--muted); }
                                       .code-row { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
                                       .code-row input { font: 12px ui-monospace, SFMono-Regular, Consolas, monospace; letter-spacing: .1px; margin: 0; }
                                       .code-row button { flex-shrink: 0; }
                                       .code-box .hint { margin-top: 8px; }
                                       .divider { height: 1px; margin: 16px 0 12px; background: var(--line); }
                                       .card-bottom { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
                                       .saved-state {
                                         display: flex; align-items: center; gap: 10px; padding: 12px;
                                         border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface-soft);
                                       }
                                       .saved-state > span {
                                         width: 24px; height: 24px; flex-shrink: 0; border-radius: 50%;
                                         display: grid; place-items: center; background: var(--ok-soft); color: var(--ok); font-weight: 600;
                                       }
                                       .saved-state strong { display: block; font-size: 12.5px; color: var(--ok); }
                                       .list-head {
                                         display: flex; align-items: center; justify-content: space-between;
                                         padding: 0 2px 6px; color: var(--faint); font-size: 11px;
                                       }
                                       .list-head strong { color: var(--muted); font-size: 12px; font-weight: 500; }
                                       .device-list { display: grid; gap: 6px; }
                                       .device-row {
                                         display: flex; align-items: center; gap: 10px;
                                         padding: 10px 12px; border: 1px solid var(--line); border-radius: 7px;
                                         background: var(--surface); cursor: pointer; transition: border-color .15s, background .15s;
                                       }
                                       .device-row:hover { border-color: #bfdbfe; background: var(--accent-soft); }
                                       .device-row:has(input:checked) { border-color: var(--accent); background: var(--accent-soft); }
                                       .device-row input { width: 15px; height: 15px; margin: 0; flex-shrink: 0; accent-color: var(--accent); }
                                       .device-name {
                                         flex: 1; min-width: 0; font-size: 12.5px; font-weight: 500; color: var(--text);
                                         overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
                                       }
                                       .device-state { padding: 2px 7px; border-radius: 5px; white-space: nowrap; background: var(--surface-soft); color: var(--muted); font-size: 11px; }
                                       .device-state.on { background: var(--ok-soft); color: var(--ok); }
                                       .device-state.off { background: var(--warn-soft); color: var(--warn); }
                                       .gate-panel { max-width: 440px; margin: 64px auto; padding: 28px; }
                                       .gate-panel .panel-head { border: 0; padding-bottom: 0; margin-bottom: 16px; }
                                       .gate-panel .form-stack { gap: 18px; }
                                       .gate-panel .description { margin-bottom: 18px; }

                                       /* 按钮 */
                                       .primary, .secondary, .text-button {
                                         display: inline-flex; align-items: center; justify-content: center; gap: 8px;
                                         padding: 8px 14px; border-radius: var(--radius);
                                         font-size: 12px; font-weight: 500; line-height: 1.5; white-space: nowrap;
                                         transition: background .15s, color .15s, border-color .15s;
                                       }
                                       .primary { color: #fff; background: var(--accent); }
                                       .primary:hover { background: var(--accent-dark); }
                                       .secondary { color: var(--text); background: var(--surface); border: 1px solid var(--line); }
                                       .secondary:hover { background: var(--surface-soft); border-color: #cbd5e1; }
                                       .text-button { padding: 6px 4px; color: var(--muted); background: transparent; }
                                       .text-button:hover { color: var(--accent); }
                                       .text-button.danger { color: var(--danger); }
                                       .text-button.danger:hover { color: #991b1b; }
                                       .busy-icon {
                                         width: 13px; height: 13px; border: 2px solid currentColor;
                                         border-right-color: transparent; border-radius: 50%; animation: spin .7s linear infinite;
                                       }
                                       @keyframes spin { to { transform: rotate(360deg); } }
                                       @media (prefers-reduced-motion: reduce) {
                                         *, *:before, *:after { animation: none !important; transition: none !important; }
                                       }

                                       @media (max-width: 1180px) {
                                         .quick-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
                                       }
                                       @media (max-width: 1080px) {
                                         .main { padding: 24px 22px 56px; }
                                         .app-body { grid-template-columns: 208px minmax(0, 1fr); }
                                       }
                                       @media (max-width: 900px) {
                                         .app-body { display: block; }
                                         .sidebar {
                                           position: static; height: auto; overflow: visible; gap: 12px;
                                           padding: 12px 16px; border-right: 0; border-bottom: 1px solid var(--line);
                                         }
                                         .side-heading { display: none; }
                                         .steps { display: flex; gap: 6px; }
                                         .step { flex: 1; padding: 6px 8px; }
                                         .step-number { width: 20px; height: 20px; }
                                         .step strong { font-size: 11px; }
                                         .side-nav { display: flex; gap: 4px; padding-top: 10px; overflow-x: auto; }
                                         .nav-item { flex: 1 0 auto; justify-content: center; white-space: nowrap; }
                                         .main { padding: 20px 16px 48px; }
                                       }
                                       @media (max-width: 640px) {
                                         .topbar { padding: 0 16px; gap: 8px; }
                                         .brand-crumb, .brand-sep { display: none; }
                                         .topbar-meta { gap: 4px; }
                                         .topbar-link, .global-status { padding: 4px 7px; font-size: 11px; }
                                         .page-head { align-items: flex-start; flex-direction: column; gap: 10px; }
                                         .page-title { font-size: 22px; }
                                         .quick-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
                                         .quick-card { padding: 10px; }
                                         .quick-card strong { white-space: normal; }
                                         .panel { padding: 18px; }
                                         .gate-panel { margin: 24px auto; padding: 22px 18px; }
                                         .form-row { grid-template-columns: 1fr; }
                                         .panel-head { flex-wrap: wrap; }
                                         .card-bottom { align-items: flex-start; flex-direction: column; }
                                         .code-row { flex-wrap: wrap; }
                                         .code-row input { flex-basis: 100%; }
                                         .code-row button { width: 100%; }
                                       }
                                       @media (max-width: 420px) {
                                         .sidebar { padding: 10px 12px; }
                                         .steps { gap: 4px; }
                                         .step { padding: 5px 6px; }
                                         .step strong { font-size: 10px; }
                                         .quick-grid { grid-template-columns: 1fr; }
                                       }
                                     </style>
                                   </head>
                                   <body>
                                     <div class="app">
                                       <header class="topbar">
                                         <div class="brand">
                                           <span class="brand-mark" aria-hidden="true"
                                             ><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                                               <path d="M4 7h6l2 3h8v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
                                               <path d="M8 7 9 4h6l1 3" /></svg
                                           ></span>
                                           <span class="brand-name">Meowv API</span>
                                           <span class="brand-sep" aria-hidden="true">/</span>
                                           <span class="brand-crumb">服务初始化</span>
                                         </div>
                                         <div class="topbar-meta">
                                           <a id="docs-link" class="topbar-link" href="/docs">接口目录</a>
                                           <span id="overall-status" class="global-status" role="status">等待初始化</span>
                                         </div>
                                       </header>
                                       <div class="app-body">
                                         <aside class="sidebar">
                                          <div class="side-heading">初始化</div>
                                          <ol class="steps" aria-label="初始化进度">
                                            <li id="step-auth" class="step" data-state="current">
                                              <span class="step-number">1</span>
                                              <div><strong>验证权限</strong></div>
                                            </li>
                                            <li id="step-code" class="step">
                                              <span class="step-number">2</span>
                                              <div><strong>系统授权</strong></div>
                                            </li>
                                            <li id="step-camera" class="step">
                                              <span class="step-number">3</span>
                                              <div><strong>摄像头</strong></div>
                                            </li>
                                          </ol>
                                          <nav class="side-nav" aria-label="配置分区">
                                            <a class="nav-item" href="#panel-code">系统授权</a>
                                            <a class="nav-item" href="#panel-users">用户账户</a>
                                            <a class="nav-item" href="#panel-camera">摄像头</a>
                                            <a class="nav-item" href="#panel-music">音乐</a>
                                            <a class="nav-item" href="#panel-qq">QQ 会员</a>
                                            <a class="nav-item" href="#panel-meowv-os">MeowvOS</a>
                                          </nav>
                                         </aside>
                                         <main class="main">
                                           <h1 class="sr-only">服务初始化</h1>
                                           <div id="message" class="notice" role="status" aria-live="polite" hidden></div>
                                           <section id="gate" class="panel gate-panel" aria-labelledby="gate-title">
                                             <div class="panel-head">
                                               <div class="card-title">
                                                 <span class="icon" aria-hidden="true"
                                                   ><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
                                                     <rect x="5" y="10" width="14" height="11" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></svg
                                                 ></span>
                                                <div><h2 id="gate-title">验证管理权限</h2></div>
                                              </div>
                                            </div>
                                            <p class="description">输入管理密钥继续，已有配置会保留。</p>
                                            <form id="auth-form" class="form-stack">
                                              <label for="token">管理密钥<input id="token" type="password" autocomplete="off" placeholder="管理密钥" required /></label>
                                              <div><button id="continue" class="primary" type="submit">验证并继续 <span aria-hidden="true">→</span></button></div>
                                            </form>
                                           </section>
                                           <div id="workspace" hidden>
                                            <div class="page-head">
                                              <h2 class="page-title">服务初始化</h2>
                                              <div class="workspace-toolbar">
                                                <button id="exit" class="secondary" data-private type="button">退出管理</button>
                                              </div>
                                            </div>
                                            <div class="quick-grid" aria-label="配置分区快捷入口">
                                               <a class="quick-card" href="#panel-code">
                                                 <span class="quick-icon" aria-hidden="true"
                                                   ><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
                                                     <circle cx="8" cy="15" r="4" /><path d="m11 12 9-9M16 6l3 3M14 8l3 3" /></svg
                                                 ></span>
                                                 <span><strong>系统授权码</strong></span>
                                               </a>
                                               <a class="quick-card" href="#panel-users">
                                                 <span class="quick-icon" aria-hidden="true"
                                                   ><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
                                                     <path d="M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9.5" cy="7" r="4" /><path d="M19 8v6M22 11h-6" /></svg
                                                 ></span>
                                                 <span><strong>用户账户</strong></span>
                                               </a>
                                               <a class="quick-card" href="#panel-camera">
                                                 <span class="quick-icon" aria-hidden="true"
                                                   ><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
                                                     <path d="M6 7h12l2 12H4L6 7ZM9 7V4h6v3" /><circle cx="12" cy="13" r="3" /></svg
                                                 ></span>
                                                 <span><strong>小米摄像头</strong></span>
                                               </a>
                                               <a class="quick-card" href="#panel-music">
                                                 <span class="quick-icon" aria-hidden="true"
                                                   ><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
                                                     <path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></svg
                                                 ></span>
                                                 <span><strong>音乐</strong></span>
                                               </a>
                                               <a class="quick-card" href="#panel-qq">
                                                 <span class="quick-icon" aria-hidden="true"
                                                   ><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
                                                     <path d="M12 3c-3.5 0-6 2.8-6 6.5 0 2.4-1 3.5-1 5 0 1 .8 1.7 1.8 1.7.5 2.3 2.4 3.8 5.2 3.8s4.7-1.5 5.2-3.8c1 0 1.8-.7 1.8-1.7 0-1.5-1-2.6-1-5C18 5.8 15.5 3 12 3Z" /></svg
                                                 ></span>
                                                 <span><strong>QQ 会员</strong></span>
                                               </a>
                                               <a class="quick-card" href="#panel-meowv-os">
                                                 <span class="quick-icon" aria-hidden="true"
                                                   ><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
                                                     <path d="M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9.5" cy="7" r="4" /><path d="M19 8v6M22 11h-6" /></svg
                                                 ></span>
                                                 <span><strong>MeowvOS</strong></span>
                                               </a>
                                             </div>
                                             <section id="panel-code" class="panel" aria-labelledby="code-title">
                                               <div class="panel-head">
                                                 <div class="card-title">
                                                   <span class="icon" aria-hidden="true"
                                                     ><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
                                                       <circle cx="8" cy="15" r="4" /><path d="m11 12 9-9M16 6l3 3M14 8l3 3" /></svg
                                                   ></span>
                                                   <div><h2 id="code-title">系统授权码</h2></div>
                                                 </div>
                                                 <span id="code-status" class="pill" data-state="done">已配置</span>
                                               </div>
                                               <p id="code-description" class="status-note"></p>
                                               <div id="code-result" class="code-box" hidden>
                                                 <label for="access-code">你的通用授权码</label>
                                                 <div class="code-row">
                                                   <input id="access-code" readonly autocomplete="off" spellcheck="false" />
                                                   <button id="copy-code" class="secondary" type="button">复制</button>
                                                 </div>
                                                <p class="hint">仅显示一次，请立即保存。</p>
                                              </div>
                                              <div class="card-bottom">
                                                <button id="rotate" class="text-button" data-private type="button" title="轮换后旧授权码和播放票据失效">生成授权码 ↗</button>
                                              </div>
                                             </section>
                                             <section id="panel-users" class="panel" aria-labelledby="users-title">
                                               <div class="panel-head">
                                                 <div class="card-title">
                                                   <span class="icon" aria-hidden="true"
                                                     ><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
                                                       <path d="M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9.5" cy="7" r="4" /><path d="M19 8v6M22 11h-6" /></svg
                                                   ></span>
                                                   <div><h2 id="users-title">用户账户</h2></div>
                                                 </div>
                                                 <span id="users-status" class="pill">待读取</span>
                                               </div>
                                               <p id="users-description" class="status-note">读取平台账户、会话与验证码统计。</p>
                                               <dl id="identity-stats" hidden></dl>
                                               <div class="divider"></div>
                                               <div class="form-row">
                                                 <label for="user-query">按邮箱或昵称搜索<input id="user-query" type="search" autocomplete="off" placeholder="留空显示全部" /></label>
                                               </div>
                                               <div class="actions tight">
                                                 <button id="users-refresh" class="secondary" data-private type="button">查询</button>
                                                 <button id="users-more" class="text-button" data-private type="button" hidden>加载更多</button>
                                               </div>
                                               <div class="list-head"><strong>账户列表</strong><span>音乐 VIP / 摄像头</span></div>
                                               <div id="user-list" class="device-list"></div>
                                             </section>
                                             <section id="panel-camera" class="panel" aria-labelledby="camera-title">
                                               <div class="panel-head">
                                                 <div class="card-title">
                                                   <span class="icon green" aria-hidden="true"
                                                     ><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
                                                       <path d="M6 7h12l2 12H4L6 7ZM9 7V4h6v3" /><circle cx="12" cy="13" r="3" /></svg
                                                   ></span>
                                                   <div><h2 id="camera-title">小米摄像头</h2></div>
                                                 </div>
                                                 <span id="camera-status" class="pill">待检查</span>
                                               </div>
                                                <p id="camera-description" class="status-note">检查中…</p>
                                                <div id="camera-saved" class="saved-state" hidden>
                                                  <span aria-hidden="true">✓</span>
                                                  <div><strong>已保存小米登录会话</strong></div>
                                                </div>
                                               <form id="login-form" class="form-stack" hidden>
                                                 <div class="form-row">
                                                   <label for="username">小米账号<input id="username" name="username" autocomplete="username" placeholder="手机号 / 邮箱 / 小米 ID" required /></label>
                                                   <label for="password">账号密码<input id="password" name="password" type="password" autocomplete="current-password" placeholder="输入小米账号密码" required /></label>
                                                 </div>
                                                 <label for="region">设备所在区域<select id="region" name="region">
                                                   <option value="cn">中国大陆</option><option value="de">欧洲</option><option value="us">美国</option>
                                                   <option value="sg">新加坡</option><option value="ru">俄罗斯</option><option value="i2">印度</option>
                                                 </select></label>
                                                 <div><button class="primary" data-private type="submit">登录并保存会话 <span aria-hidden="true">→</span></button></div>
                                                 <p class="hint">仅保存云会话，不保存密码。</p>
                                               </form>
                                               <form id="verify-form" hidden>
                                                 <p id="verification-hint" class="verification-hint"></p>
                                                 <label for="verification-code">验证码<input id="verification-code" name="code" inputmode="numeric" autocomplete="one-time-code" placeholder="输入收到的验证码" required /></label>
                                                 <div class="actions tight">
                                                   <button class="primary" data-private type="submit">完成验证</button>
                                                   <button id="restart-login" class="text-button" data-private type="button">重新登录</button>
                                                 </div>
                                               </form>
                                               <div class="actions tight">
                                                 <button id="retry-camera" class="secondary" data-private type="button" hidden>重新检查</button>
                                                 <button id="reset-session" class="text-button danger" data-private type="button" hidden>切换账号 / 重新登录</button>
                                               </div>
                                             </section>
                                             <section id="panel-music" class="panel" aria-labelledby="music-title">
                                               <div class="panel-head">
                                                 <div class="card-title">
                                                   <span class="icon amber" aria-hidden="true"
                                                     ><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
                                                       <path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></svg
                                                   ></span>
                                                   <div><h2 id="music-title">音乐</h2></div>
                                                 </div>
                                               </div>
                                              <div class="form-stack">
                                                <p class="hint">曲目、歌词与榜单对所有访客开放；VIP 播放需登录并在下方授权。</p>
                                                <div class="divider"></div>
                                                <div class="list-head"><strong>每日榜单快照</strong></div>
                                                <p id="charts-status" class="hint">刷新后所有用户立即可用。</p>
                                                <div><button id="charts-refresh" class="secondary" data-private type="button">强制刷新榜单</button></div>
                                              </div>
                                             </section>
                                             <section id="panel-qq" class="panel" aria-labelledby="qq-title">
                                               <div class="panel-head">
                                                 <div class="card-title">
                                                   <span class="icon pink" aria-hidden="true"
                                                     ><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
                                                       <path d="M12 3c-3.5 0-6 2.8-6 6.5 0 2.4-1 3.5-1 5 0 1 .8 1.7 1.8 1.7.5 2.3 2.4 3.8 5.2 3.8s4.7-1.5 5.2-3.8c1 0 1.8-.7 1.8-1.7 0-1.5-1-2.6-1-5C18 5.8 15.5 3 12 3Z" /></svg
                                                   ></span>
                                                   <div><h2 id="qq-title">QQ 会员</h2></div>
                                                 </div>
                                               </div>
                                               <p id="qq-status" class="status-note" role="status">加载中…</p>
                                               <div class="actions tight">
                                                 <button id="qq-load" class="secondary" data-private type="button">刷新状态</button>
                                                 <button id="qq-login" class="primary" data-private type="button" hidden>扫码登录</button>
                                                 <button id="qq-cancel" class="text-button" data-private type="button" hidden>取消扫码</button>
                                                 <button id="qq-logout" class="text-button danger" data-private type="button" hidden>退出 QQ 音乐</button>
                                               </div>
                                               <div id="qq-qr-box" class="form-stack" hidden>
                                                 <p class="hint">用 QQ 音乐 App 扫码并确认。</p>
                                                 <img id="qq-qr" width="224" height="224" alt="QQ 音乐登录二维码" />
                                               </div>
                                               <div id="qq-users" class="form-stack" hidden>
                                                 <div class="list-head"><strong>VIP 授权用户</strong><span>状态</span></div>
                                                 <div id="qq-user-list" class="device-list"></div>
                                                 <p class="hint">VIP 授权在「用户账户」中按用户授予或撤销。</p>
                                               </div>
                                             </section>
                                             <section id="panel-meowv-os" class="panel" aria-labelledby="meowv-os-title">
                                               <div class="panel-head">
                                                 <div class="card-title">
                                                   <span class="icon" aria-hidden="true"
                                                     ><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
                                                       <path d="M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9.5" cy="7" r="4" /><path d="M19 8v6M22 11h-6" /></svg
                                                   ></span>
                                                   <div><h2 id="meowv-os-title">MeowvOS</h2></div>
                                                 </div>
                                                 <span id="meowv-os-status" class="pill">待检查</span>
                                               </div>
                                               <p id="meowv-os-description" class="status-note">检查中…</p>
                                               <dl id="meowv-os-stats" hidden></dl>
                                               <button id="meowv-os-refresh" class="secondary" type="button" data-private hidden>刷新统计</button>
                                             </section>
                                           </div>
                                         </main>
                                       </div>
                                     </div>
                                     <script>
                                       const $ = (id) => document.getElementById(id);
                                       const apiRoot = location.pathname.replace(/\/setup\/?$/, "");
                                       $("docs-link").href = apiRoot + "/docs";
                                        let managementEpoch = 0;
                                        let managementToken = "",
                                          authenticated = false,
                                          busy = false,
                                          cameraState = "pending",
                                          attemptId = "";
                                        const savedTokenKey = "meowv.setup.bootstrapToken";
                                        const readSavedToken = () => {
                                          try { return globalThis.localStorage?.getItem(savedTokenKey) || ""; }
                                          catch { return ""; }
                                        };
                                        const saveToken = (value) => {
                                          try { globalThis.localStorage?.setItem(savedTokenKey, value); }
                                          catch {}
                                        };
                                        const clearSavedToken = () => {
                                          try { globalThis.localStorage?.removeItem(savedTokenKey); }
                                          catch {}
                                        };
                                       const notify = (text, kind = "info") => {
                                         const node = $("message");
                                         node.textContent = text;
                                         node.dataset.kind = kind;
                                         node.hidden = !text;
                                       };
                                       const step = (id, state) => {
                                         const node = $(id);
                                         node.dataset.state = state;
                                         node.querySelector(".step-number").textContent =
                                           state === "done"
                                             ? "✓"
                                             : id === "step-auth"
                                               ? "1"
                                               : id === "step-code"
                                                 ? "2"
                                                 : "3";
                                       };
                                       const badge = (id, text, state = "") => {
                                         const node = $(id);
                                         node.textContent = text;
                                         node.dataset.state = state;
                                       };
                                       const updateOverall = () => {
                                         if (!authenticated) {
                                           badge("overall-status", "等待验证");
                                           return;
                                         }
                                         if (cameraState === "saved" || cameraState === "disabled") {
                                           badge(
                                             "overall-status",
                                             cameraState === "disabled" ? "系统已就绪" : "初始化完成",
                                             "done",
                                           );
                                         } else {
                                           badge(
                                             "overall-status",
                                             cameraState === "unavailable"
                                               ? "系统就绪 · 模块待修复"
                                               : "系统就绪 · 待接入摄像头",
                                             "warning",
                                           );
                                         }
                                       };
                                       const setBusy = (value) => {
                                         busy = value;
                                         $("continue").disabled = value;
                                         document
                                           .querySelectorAll("[data-private]")
                                           .forEach((node) => (node.disabled = value || !authenticated));
                                         $("continue").innerHTML = value
                                           ? '<span class="busy-icon" aria-hidden="true"></span> 正在处理…'
                                           : '验证并继续 <span aria-hidden="true">→</span>';
                                       };
                                       let qqTimer = 0, qqImage = "", qqImageFor = "", qqAttempt = "", qqUsers = new Set();
                                       const clearQQImage = () => {
                                         if (qqImage) {
                                           URL.revokeObjectURL(qqImage);
                                           $("qq-qr").removeAttribute("src");
                                         }
                                         qqImage = "";
                                         qqImageFor = "";
                                         $("qq-qr-box").hidden = true;
                                       };
                                       const resetUsers = () => {
                                         userCursor = "";
                                         musicVip = new Set();
                                         cameraGrants = new Set();
                                         $("identity-stats").replaceChildren();
                                         $("identity-stats").hidden = true;
                                         $("user-list").replaceChildren();
                                         $("users-more").hidden = true;
                                         $("users-description").textContent = "读取平台账户、会话与验证码统计。";
                                         badge("users-status", "待读取");
                                       };
                                       const resetQQ = () => {
                                         if (qqTimer) clearTimeout(qqTimer);
                                         qqTimer = 0;
                                         clearQQImage();
                                         qqAttempt = "";
                                         qqUsers.clear();
                                         $("qq-users").hidden = true;
                                         $("qq-user-list").replaceChildren();
                                         $("qq-login").hidden = true;
                                         $("qq-cancel").hidden = true;
                                         $("qq-logout").hidden = true;
                                         $("qq-status").textContent = "刷新状态后管理登录和 VIP 授权。";
                                       };
                                       const request = async (path, init = {}, image = false) => {
                                         const epoch = managementEpoch;
                                         if (!managementToken) throw new Error("管理会话已结束，请重新验证。");
                                         let response;
                                         try {
                                           response = await fetch(apiRoot + path, {
                                             ...init,
                                             cache: "no-store",
                                             headers: {
                                               "X-Api-Bootstrap-Token": managementToken,
                                               ...(init.headers || {}),
                                             },
                                           });
                                         } catch {
                                           throw new Error("无法连接服务，请检查网络后重试。");
                                         }
                                         if (epoch !== managementEpoch) throw new Error("管理会话已结束，请重新验证。");
                                         if (response.status === 204) return null;
                                         if (image && response.ok) {
                                           if (!response.headers.get("Content-Type")?.startsWith("image/png")) throw new Error("二维码格式无效。");
                                           const blob = await response.blob();
                                           if (epoch !== managementEpoch) throw new Error("管理会话已结束，请重新验证。");
                                           return blob;
                                         }
                                         const data = await response.json().catch(() => null);
                                         if (epoch !== managementEpoch) throw new Error("管理会话已结束，请重新验证。");
                                         if (!response.ok) {
                                            if (response.status === 401) {
                                              managementEpoch++;
                                              authenticated = false;
                                              managementToken = "";
                                              clearSavedToken();
                                              resetQQ();
                                              resetUsers();
                                              $("access-code").value = "";
                                              $("code-result").hidden = true;
                                              $("workspace").hidden = true;
                                              $("gate").hidden = false;
                                              step("step-auth", "current");
                                             updateOverall();
                                             setBusy(false);
                                             notify("管理密钥无效或已变更，请重新验证。", "error");
                                             throw new Error("管理密钥无效或已变更，请重新验证。");
                                           }
                                           if (response.status === 429)
                                             throw new Error("操作过于频繁，请稍后重试。");
                                           throw new Error(
                                             data?.title ||
                                               (path.startsWith("/api/v1/music/") ? "音乐凭据管理不可用，请检查模块配置。" : "") ||
                                               (response.status === 503
                                                 ? "摄像头模块尚未就绪，请检查服务配置与 FFmpeg 后重启服务。"
                                                 : "操作失败，请稍后重试。"),
                                           );
                                         }
                                         if (!data) throw new Error("服务返回了无法识别的响应，请稍后重试。");
                                         return data;
                                       };
                                       const run = async (action) => {
                                         if (busy) return;
                                         setBusy(true);
                                         notify("");
                                         let epoch = managementEpoch;
                                         try {
                                           const work = action();
                                           epoch = managementEpoch;
                                           await work;
                                         } catch (error) {
                                           if (epoch === managementEpoch) notify(error.message || "操作失败，请重试。", "error");
                                         } finally {
                                           if (epoch === managementEpoch) setBusy(false);
                                         }
                                       };
                                       const showCode = (value, rotated = false) => {
                                         if (value) {
                                           $("access-code").value = value;
                                           $("code-result").hidden = false;
                                          $("code-description").textContent = rotated
                                            ? "已轮换。请保存新授权码并更新客户端。"
                                            : "已生成。保存后即可连接各模块。";
                                        } else if (!$("access-code").value) {
                                          $("code-result").hidden = true;
                                          $("code-description").textContent =
                                            "已有授权码，无法再次显示。需要时请轮换。";
                                         }
                                         step("step-code", "done");
                                       };
                                       const showCamera = (state, text) => {
                                         cameraState = state;
                                         attemptId = "";
                                         $("verification-code").value = "";
                                         $("login-form").hidden = state !== "login";
                                         $("verify-form").hidden = true;
                                         $("camera-saved").hidden = state !== "saved";
                                         $("reset-session").hidden = state !== "saved";
                                         $("retry-camera").hidden =
                                           state !== "unavailable" && state !== "disabled";
                                         $("camera-description").textContent = text;
                                         $("camera-description").hidden = state === "saved";
                                         $("camera-description").style.marginBottom =
                                           state === "login" ? "20px" : "0";
                                         badge(
                                           "camera-status",
                                           {
                                             login: "待登录",
                                             saved: "已配置",
                                             disabled: "未启用",
                                             unavailable: "暂不可用",
                                             pending: "检查中",
                                           }[state],
                                           state === "saved" ? "done" : state === "unavailable" ? "warning" : "",
                                         );
                                         step(
                                           "step-camera",
                                           state === "saved" || state === "disabled"
                                             ? "done"
                                             : state === "unavailable"
                                               ? "warning"
                                               : "current",
                                         );
                                         updateOverall();
                                       };
                                       const loadCamera = async () => {
                                         showCamera("pending", "正在检查模块和登录状态…");
                                         try {
                                           const modules = await request("/api/v1/system/modules");
                                           if (!Array.isArray(modules))
                                             throw new Error("无法读取模块信息，请重试。");
                                           if (!modules.some((module) => module.name === "camera" && module.status !== "disabled")) {
                                             showCamera(
                                               "disabled",
                                               "摄像头模块未启用，系统授权已可使用。启用模块并重启服务后，可在这里继续配置。",
                                             );
                                             return;
                                           }
                                           const health = await request("/api/v1/camera/health");
                                           if (health.status !== "ready")
                                             throw new Error(
                                               "摄像头模块尚未就绪，请检查服务配置与 FFmpeg 后重启服务。",
                                             );
                                           const session = await request("/api/v1/camera/admin/session");
                                           if (session.status === "completed") showCamera("saved", "");
                                           else if (session.status === "login_required")
                                             showCamera("login", "登录小米账号后，服务会保存云会话供后续使用。");
                                           else throw new Error("无法识别摄像头登录状态，请重新检查。");
                                         } catch (error) {
                                           showCamera("unavailable", error.message);
                                           if (!authenticated) throw error;
                                         }
                                       };
                                       const completeLogin = (data) => {
                                         $("password").value = "";
                                         if (data.status === "verification_required" && data.attemptId) {
                                           attemptId = data.attemptId;
                                           cameraState = "verification";
                                           $("login-form").hidden = true;
                                           $("verify-form").hidden = false;
                                           $("camera-description").hidden = true;
                                           $("verification-hint").textContent =
                                             "请输入发送到 " +
                                             (data.verificationDestination || "已绑定账号") +
                                             " 的" +
                                             (data.verificationKind || "验证码") +
                                             "。";
                                           badge("camera-status", "待验证", "warning");
                                           $("verification-code").focus();
                                         } else if (data.status === "completed") {
                                           showCamera("saved", "");
                                           $("login-form").reset();
                                           notify("小米登录会话已保存，初始化完成。", "success");
                                         } else throw new Error("无法识别登录结果，请重新登录。");
                                       };
                                        const startSession = async (token) => {
                                          managementEpoch++;
                                          managementToken = token.trim();
                                          if (!managementToken) return;
                                          const data = await request("/api/v1/setup/access-code", {
                                            method: "POST",
                                          });
                                          authenticated = true;
                                          saveToken(managementToken);
                                          $("token").value = "";
                                          $("gate").hidden = true;
                                          $("workspace").hidden = false;
                                          step("step-auth", "done");
                                         showCode(data.accessCode);
                                         await loadCamera();
                                         resetUsers();
                                         loadUsers(true).catch((error) => {
                                           $("users-description").textContent = error.message;
                                           badge("users-status", "暂不可用", "warning");
                                         });
                                         loadQQ().catch((error) => { $("qq-status").textContent = error.message; });
                                         loadMeowvOS().catch((error) => {
                                           badge("meowv-os-status", "暂不可用", "warning");
                                           $("meowv-os-description").textContent = error.message;
                                         });
                                       };
                                        $("auth-form").onsubmit = (event) => {
                                          event.preventDefault();
                                          run(() => startSession($("token").value));
                                        };
                                       $("rotate").onclick = () => {
                                         if (!confirm("轮换将使所有模块的旧授权码和旧播放票据失效，确定继续？"))
                                           return;
                                         run(async () => {
                                           const data = await request("/api/v1/setup/access-code/rotate", {
                                             method: "POST",
                                           });
                                           if (!data.accessCode)
                                             throw new Error("没有收到新授权码，请检查服务状态。");
                                           showCode(data.accessCode, true);
                                           notify("授权码已轮换，请保存新授权码。", "success");
                                         });
                                       };
                                       $("copy-code").onclick = async () => {
                                         try {
                                           await navigator.clipboard.writeText($("access-code").value);
                                           notify("授权码已复制，请妥善保存。", "success");
                                         } catch {
                                           $("access-code").focus();
                                           $("access-code").select();
                                           notify("无法自动复制，已选中授权码，请手动复制。");
                                         }
                                       };
                                       $("retry-camera").onclick = () => run(loadCamera);
                                       $("login-form").onsubmit = (event) => {
                                         event.preventDefault();
                                         run(async () => {
                                           try {
                                             const input = {
                                               username: $("username").value.trim(),
                                               password: $("password").value,
                                               region: $("region").value,
                                             };
                                             if (!input.username || !input.password)
                                               throw new Error("请输入小米账号和密码。");
                                             const data = await request("/api/v1/camera/admin/session/login", {
                                               method: "POST",
                                               headers: { "Content-Type": "application/json" },
                                               body: JSON.stringify(input),
                                             });
                                             completeLogin(data);
                                           } finally {
                                             $("password").value = "";
                                           }
                                         });
                                       };
                                       $("verify-form").onsubmit = (event) => {
                                         event.preventDefault();
                                         run(async () => {
                                           if (!attemptId) {
                                             showCamera("login", "验证已失效，请重新登录。");
                                             return;
                                           }
                                           try {
                                             const data = await request(
                                               "/api/v1/camera/admin/session/" +
                                                 encodeURIComponent(attemptId) +
                                                 "/verify",
                                               {
                                                 method: "POST",
                                                 headers: { "Content-Type": "application/json" },
                                                 body: JSON.stringify({
                                                   code: $("verification-code").value.trim(),
                                                 }),
                                               },
                                             );
                                             completeLogin(data);
                                           } finally {
                                             $("verification-code").value = "";
                                           }
                                         });
                                       };
                                       $("restart-login").onclick = () => {
                                         showCamera("login", "请重新输入账号密码，开始新的登录验证。");
                                         notify("");
                                         $("username").focus();
                                       };
                                       $("reset-session").onclick = () => {
                                         if (!confirm("重新登录将清除当前小米云会话并停止现有播放，确定继续？"))
                                           return;
                                         run(async () => {
                                           await request("/api/v1/camera/admin/session", {
                                             method: "DELETE",
                                           });
                                           $("login-form").reset();
                                           showCamera("login", "已清除保存的会话，请使用要绑定的账号登录。");
                                           $("username").focus();
                                         });
                                       };
                                       const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
                                         "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
                                       })[char]);
                                       const qqRoot = "/api/v1/music/admin/qq";
                                       $("charts-refresh").onclick = () => run(async () => {
                                         const page = await request("/api/v1/music/admin/charts/refresh", { method: "POST" });
                                         const period = page?.period || "";
                                         const count = Array.isArray(page?.items) ? page.items.length : 0;
                                         const partial = page?.partial ? "（部分来源失败）" : "";
                                         $("charts-status").textContent = "已刷新" + (period ? " " + period : "") + " 的每日榜单" + (count ? "，共 " + count + " 首" : "") + partial + "。";
                                         notify("每日榜单快照已刷新。", "success");
                                       });

                                       const renderQQUsers = () => {
                                         $("qq-user-list").innerHTML = qqUsers.size
                                           ? [...qqUsers].map((id) => '<div class="device-row"><span class="device-name">' + escapeHtml(id) + '</span><span class="device-state on">已授权</span></div>').join("")
                                           : '<p class="hint">暂无 VIP 授权用户。</p>';
                                       };
                                       const loadQQ = async () => {
                                         if (qqTimer) clearTimeout(qqTimer);
                                         qqTimer = 0;
                                         const epoch = managementEpoch;
                                         const data = await request(qqRoot + "/session");
                                         if (epoch !== managementEpoch) return;
                                         if (!data || !Array.isArray(data.users)) throw new Error("QQ 音乐状态无效。");
                                         qqUsers = new Set(data.users);
                                         renderQQUsers();
                                         const active = ["starting", "pending", "scanned"].includes(data.attempt?.status);
                                         qqAttempt = active ? data.attempt.id : "";
                                         const ready = data.attempt?.qrReady && active;
                                         const usable = data.canLogin === true;
                                         const labels = { disabled: "会员播放未启用", unavailable: "会话不可用，请检查后端配置", signed_out: "未登录", connected: "已登录", expired: "会话已失效，请重新扫码" };
                                         const attempts = { starting: "正在生成二维码", pending: "等待扫码", scanned: "已扫码，请在手机上确认", succeeded: "扫码登录成功", expired: "二维码已过期", canceled: "扫码已取消", denied: "手机端取消了登录", failed: "扫码失败，请重试" };
                                         const configuration = {
                                           session_key_missing: "缺少 QQ 会话加密密钥（Modules:Music:Providers:QQMusicSessionKey）。配置后重启后端。",
                                           session_key_invalid: "QQ 会话加密密钥格式错误。请使用 32 字节随机值的 Base64 编码，配置后重启后端。",
                                         };
                                         $("qq-status").textContent = [configuration[data.configurationIssue] || labels[data.status], attempts[data.attempt?.status]].filter(Boolean).join(" · ");
                                         $("qq-login").hidden = !usable || active;
                                         $("qq-login").textContent = data.status === "connected" ? "重新绑定" : "扫码登录";
                                         $("qq-cancel").hidden = !active;
                                         $("qq-logout").hidden = !usable || !["connected", "expired", "unavailable"].includes(data.status);
                                         $("qq-users").hidden = !usable;
                                         if (!ready) clearQQImage();
                                         if (ready && qqImageFor !== qqAttempt) {
                                           const requested = qqAttempt;
                                           try {
                                             const blob = await request(qqRoot + "/login/" + encodeURIComponent(requested) + "/qr", {}, true);
                                             if (epoch !== managementEpoch || qqAttempt !== requested) return;
                                             clearQQImage();
                                             qqImage = URL.createObjectURL(blob);
                                             qqImageFor = requested;
                                             $("qq-qr").src = qqImage;
                                             $("qq-qr-box").hidden = false;
                                           } catch (error) {
                                             if (epoch === managementEpoch && qqAttempt === requested) $("qq-status").textContent = error.message;
                                           }
                                         }
                                         if (active && epoch === managementEpoch) qqTimer = setTimeout(() => loadQQ().catch((error) => {
                                           if (epoch === managementEpoch) $("qq-status").textContent = error.message;
                                         }), 2500);
                                       };
                                       $("qq-load").onclick = () => run(loadQQ);
                                       $("qq-login").onclick = () => run(async () => {
                                         await request(qqRoot + "/login", { method: "POST" });
                                         await loadQQ();
                                       });
                                       $("qq-cancel").onclick = () => run(async () => {
                                         if (qqTimer) clearTimeout(qqTimer);
                                         if (qqAttempt) await request(qqRoot + "/login/" + encodeURIComponent(qqAttempt), { method: "DELETE" });
                                         await loadQQ();
                                       });
                                       $("qq-logout").onclick = () => run(async () => {
                                         if (!confirm("确定退出 QQ 音乐？已授权用户将失去 VIP 播放能力。")) return;
                                         if (qqTimer) clearTimeout(qqTimer);
                                         await request(qqRoot + "/session", { method: "DELETE" });
                                         await loadQQ();
                                       });
                                       const identityRoot = "/api/v1/identity/admin";
                                       const cameraUsersRoot = "/api/v1/camera/admin/users";
                                       let userCursor = "";
                                       let musicVip = new Set();
                                       let cameraGrants = new Set();

                                       const soft = async (path) => {
                                         try {
                                           return await request(path);
                                         } catch (error) {
                                           if (error.message === "管理会话已结束，请重新验证。") throw error;
                                           return null;
                                         }
                                       };
                                       const renderIdentityStats = (stats) => {
                                         const target = $("identity-stats");
                                         target.replaceChildren();
                                         if (!stats) {
                                           target.hidden = true;
                                           return;
                                         }
                                         const fields = [
                                           ["users", "账户数"], ["customAvatars", "自定义头像"],
                                           ["sessions", "会话总数"], ["activeSessions", "有效会话"],
                                           ["expiredSessions", "过期会话"], ["revokedSessions", "撤销会话"],
                                           ["codesSent", "验证码发送成功"], ["codesFailed", "发送失败"],
                                           ["codesPending", "待验证"], ["codesConsumed", "已消费"], ["codesExpired", "已过期"],
                                           ["databaseBytes", "共享数据库字节数"],
                                         ];
                                         for (const [key, label] of fields) {
                                           const dt = document.createElement("dt");
                                           dt.textContent = label;
                                           const dd = document.createElement("dd");
                                           dd.textContent = Number(stats[key]).toLocaleString("zh-CN");
                                           target.append(dt, dd);
                                         }
                                         $("users-description").textContent = "验证码统计为最近 " + stats.challengeRetentionHours + " 小时；授权变更立即影响新请求。";
                                         target.hidden = false;
                                       };
                                       const renderUserRow = (user) => {
                                         const row = document.createElement("div");
                                         row.className = "device-row";
                                         const name = document.createElement("span");
                                         name.className = "device-name";
                                         name.textContent = user.email + (user.displayName ? "（" + user.displayName + "）" : "");
                                         const actions = document.createElement("span");
                                         actions.className = "device-state";
                                         const music = document.createElement("button");
                                         music.type = "button";
                                         music.className = "text-button";
                                         music.dataset.action = musicVip.has(user.id) ? "music-revoke" : "music-grant";
                                         music.dataset.user = user.id;
                                         music.textContent = musicVip.has(user.id) ? "撤销 VIP" : "授予 VIP";
                                         const camera = document.createElement("button");
                                         camera.type = "button";
                                         camera.className = "text-button";
                                         camera.dataset.action = cameraGrants.has(user.id) ? "camera-revoke" : "camera-grant";
                                         camera.dataset.user = user.id;
                                         camera.textContent = cameraGrants.has(user.id) ? "撤销摄像头" : "授予摄像头";
                                         actions.append(music, document.createTextNode(" "), camera);
                                         row.append(name, actions);
                                         return row;
                                       };
                                       const loadUsers = async (reset) => {
                                         const epoch = managementEpoch;
                                         if (reset) {
                                           userCursor = "";
                                           $("user-list").replaceChildren();
                                         }
                                         const query = new URLSearchParams({ limit: "20" });
                                         const text = $("user-query").value.trim();
                                         if (text) query.set("q", text);
                                         if (userCursor) query.set("cursor", userCursor);
                                         const [page, stats, music, camera] = await Promise.all([
                                           request(identityRoot + "/users?" + query),
                                           soft(identityRoot + "/stats"),
                                           soft(qqRoot + "/session"),
                                           soft(cameraUsersRoot),
                                         ]);
                                         if (epoch !== managementEpoch) return;
                                         musicVip = new Set(Array.isArray(music?.users) ? music.users : []);
                                         cameraGrants = new Set(Array.isArray(camera?.items) ? camera.items.map((item) => item.userId) : []);
                                         renderIdentityStats(stats);
                                         const items = Array.isArray(page?.items) ? page.items : [];
                                         for (const user of items) $("user-list").append(renderUserRow(user));
                                         if (!items.length && !userCursor) {
                                           const empty = document.createElement("p");
                                           empty.className = "hint";
                                           empty.textContent = "没有匹配的账户。";
                                           $("user-list").append(empty);
                                         }
                                         userCursor = page?.nextCursor || "";
                                         $("users-more").hidden = !userCursor;
                                         badge("users-status", "已读取", "done");
                                       };
                                       $("users-refresh").onclick = () => run(() => loadUsers(true));
                                       $("users-more").onclick = () => run(() => loadUsers(false));
                                       $("user-list").onclick = (event) => {
                                         const button = event.target.closest("button[data-action]");
                                         if (!button) return;
                                         const id = button.dataset.user;
                                         const action = button.dataset.action;
                                         run(async () => {
                                           if (action === "music-grant" || action === "music-revoke") {
                                             await request(qqRoot + "/users/" + encodeURIComponent(id), { method: action === "music-grant" ? "PUT" : "DELETE" });
                                           } else {
                                             await request(cameraUsersRoot + "/" + encodeURIComponent(id), { method: action === "camera-grant" ? "PUT" : "DELETE" });
                                           }
                                           notify(action.endsWith("revoke") ? "已撤销授权。" : "已授予授权。", "success");
                                           await loadUsers(true);
                                         });
                                       };
                                       const resetMeowvOS = () => {
                                         $("meowv-os-stats").replaceChildren();
                                         $("meowv-os-stats").hidden = true;
                                         $("meowv-os-refresh").hidden = true;
                                         $("meowv-os-description").textContent = "正在读取 MeowvOS 统计…";
                                         badge("meowv-os-status", "待检查");
                                       };
                                       const loadMeowvOS = async () => {
                                         const epoch = managementEpoch;
                                         resetMeowvOS();
                                         try {
                                           const modules = await request("/api/v1/system/modules");
                                           if (epoch !== managementEpoch) return;
                                           if (!Array.isArray(modules) || !modules.some((module) => module.name === "os" && module.status !== "disabled")) {
                                             badge("meowv-os-status", "未启用", "warning");
                                             $("meowv-os-description").textContent = "MeowvOS 模块未启用。";
                                             return;
                                           }
                                           const stats = await request("/api/v1/os/setup/stats", { method: "GET" });
                                           if (epoch !== managementEpoch) return;
                                           const fields = [
                                             ["layouts", "云布局数"], ["layoutItems", "布局项目总数"],
                                             ["preferences", "已保存偏好数"], ["databaseBytes", "API 共享数据库字节数"],
                                           ];
                                           for (const [key, label] of fields) {
                                             const dt = document.createElement("dt");
                                             dt.textContent = label;
                                             const dd = document.createElement("dd");
                                             dd.textContent = Number(stats[key]).toLocaleString("zh-CN");
                                             $("meowv-os-stats").append(dt, dd);
                                           }
                                           $("meowv-os-description").textContent = "账户、会话与验证码统计见「用户账户」。";
                                           $("meowv-os-stats").hidden = false;
                                           badge("meowv-os-status", "已读取", "done");
                                         } catch (error) {
                                           if (epoch !== managementEpoch) return;
                                           $("meowv-os-description").textContent = error.message;
                                           badge("meowv-os-status", "暂不可用", "warning");
                                         } finally {
                                           if (epoch === managementEpoch && authenticated) $("meowv-os-refresh").hidden = false;
                                         }
                                       };
                                       $("meowv-os-refresh").onclick = () => run(loadMeowvOS);
                                        $("exit").onclick = () => {
                                          managementEpoch++;
                                          clearSavedToken();
                                          resetQQ();
                                          resetUsers();
                                          resetMeowvOS();
                                          managementToken = "";
                                         authenticated = false;
                                         attemptId = "";
                                         cameraState = "pending";
                                         $("access-code").value = "";
                                         $("code-result").hidden = true;
                                         $("auth-form").reset();
                                         $("login-form").reset();
                                         $("verify-form").reset();
                                         $("workspace").hidden = true;
                                         $("gate").hidden = false;
                                         step("step-auth", "current");
                                         step("step-code", "");
                                         step("step-camera", "");
                                         notify("");
                                         setBusy(false);
                                         updateOverall();
                                         $("token").focus();
                                       };
                                        setBusy(false);
                                        const savedToken = readSavedToken();
                                        if (savedToken) run(() => startSession(savedToken));
                                     </script>
                                   </body>
                                 </html>
                                 """;
}