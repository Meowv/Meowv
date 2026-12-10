namespace Meowv.Api.Host.System.Documentation;

internal static class EndpointCatalogPage
{
    internal const string Html = """
                                   <!doctype html>
                                   <html lang="zh-CN">
                                   <head>
                                     <meta charset="utf-8" />
                                     <meta name="viewport" content="width=device-width,initial-scale=1" />
                                     <meta name="referrer" content="no-referrer" />
                                     <meta name="color-scheme" content="light dark" />
                                     <title>接口目录 · Meowv API</title>
                                     <script>
                                       try {
                                         const saved = localStorage.getItem("meowv.docs.theme");
                                         const theme = saved || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
                                         document.documentElement.dataset.theme = theme;
                                       } catch {}
                                     </script>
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
                                         --accent-soft: #eff6ff;
                                         --danger: #b91c1c;
                                         --danger-soft: #fef2f2;
                                         --radius: 8px;
                                         --topbar: 56px;
                                       }
                                       html[data-theme="dark"] {
                                         color-scheme: dark;
                                         --bg: #0f1115;
                                         --surface: #171a21;
                                         --surface-soft: #1f2937;
                                         --text: #e5e7eb;
                                         --muted: #a1a9b8;
                                         --faint: #6b7280;
                                         --line: #303640;
                                         --accent: #93c5fd;
                                         --accent-soft: #1e293b;
                                         --danger: #fca5a5;
                                         --danger-soft: #450a0a;
                                       }
                                       * { box-sizing: border-box; }
                                       [hidden] { display: none !important; }
                                       body {
                                         margin: 0;
                                         background: var(--bg);
                                         color: var(--text);
                                         font-size: 14px;
                                         line-height: 1.5;
                                       }
                                       button, input, select { font: inherit; }
                                       button { cursor: pointer; }
                                       a { color: inherit; text-decoration: none; }
                                       svg { display: block; flex-shrink: 0; }
                                       .sr-only {
                                         position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
                                         overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0;
                                       }

                                       .topbar {
                                         position: sticky; top: 0; z-index: 30;
                                         height: var(--topbar);
                                         display: flex; align-items: center; justify-content: space-between; gap: 16px;
                                         padding: 0 24px;
                                         background: var(--surface);
                                         border-bottom: 1px solid var(--line);
                                       }
                                       .brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
                                       .brand-mark {
                                         width: 28px; height: 28px; border-radius: 7px;
                                         display: grid; place-items: center;
                                         color: #fff; background: var(--accent);
                                       }
                                       html[data-theme="dark"] .brand-mark { color: #0f1115; }
                                       .brand-name { font-size: 14px; font-weight: 600; white-space: nowrap; }
                                       .brand-sep { color: var(--faint); }
                                       .brand-crumb { font-size: 13px; color: var(--muted); white-space: nowrap; }
                                       .actions { display: flex; align-items: center; gap: 4px; }
                                       .action, .icon-button {
                                         display: inline-flex; align-items: center; justify-content: center;
                                         min-width: 36px; height: 36px; padding: 0 9px;
                                         border: 0; border-radius: 7px;
                                         background: transparent; color: var(--muted);
                                         font-size: 12px; font-weight: 500;
                                         transition: background .15s, color .15s;
                                       }
                                       .action:hover, .icon-button:hover { background: var(--surface-soft); color: var(--text); }
                                       .icon-button:focus-visible, .action:focus-visible, .nav-item:focus-visible,
                                       input:focus-visible, select:focus-visible, button:focus-visible {
                                         outline: 2px solid var(--accent); outline-offset: 2px;
                                       }
                                       .theme-sun { display: none; }
                                       html[data-theme="dark"] .theme-sun { display: block; }
                                       html[data-theme="dark"] .theme-moon { display: none; }

                                       .shell { display: grid; grid-template-columns: 232px minmax(0, 1fr); min-height: calc(100vh - var(--topbar)); }
                                       .sidebar {
                                         position: sticky; top: var(--topbar);
                                         height: calc(100vh - var(--topbar));
                                         overflow-y: auto;
                                         padding: 20px 12px;
                                         background: var(--surface);
                                         border-right: 1px solid var(--line);
                                       }
                                       .side-head { padding: 0 10px 10px; font-size: 11px; font-weight: 600; color: var(--faint); }
                                       .module-nav { display: grid; gap: 2px; }
                                       .nav-item {
                                         display: flex; align-items: center; justify-content: space-between; gap: 10px;
                                         width: 100%; padding: 9px 10px;
                                         border: 0; border-radius: 6px;
                                         background: transparent; color: var(--muted);
                                         text-align: left; font-size: 13px;
                                         transition: background .15s, color .15s;
                                       }
                                       .nav-item:hover { background: var(--surface-soft); color: var(--text); }
                                       .nav-item.active { background: var(--accent-soft); color: var(--accent); font-weight: 600; }
                                       .nav-count { font-size: 11px; color: var(--faint); font-variant-numeric: tabular-nums; }
                                       .nav-item.active .nav-count { color: var(--accent); }

                                       .main { width: 100%; max-width: 1440px; min-width: 0; padding: 28px 32px 64px; }
                                       .page-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
                                       h1 { margin: 0; font-size: 24px; font-weight: 600; letter-spacing: -.4px; }
                                       .toolbar {
                                         position: sticky; top: var(--topbar); z-index: 20;
                                         display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
                                         padding: 12px 0;
                                         background: var(--bg);
                                         border-bottom: 1px solid transparent;
                                       }
                                       .search-field { position: relative; flex: 1 1 320px; min-width: 0; }
                                       .search-field svg { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: var(--faint); }
                                       .search-field input {
                                         width: 100%; height: 40px; padding: 0 36px 0 36px;
                                         border: 1px solid var(--line); border-radius: var(--radius);
                                         background: var(--surface); color: var(--text);
                                         font-size: 13px;
                                       }
                                       .search-field input::placeholder { color: var(--faint); }
                                       select {
                                         height: 40px; max-width: 150px; padding: 0 30px 0 10px;
                                         border: 1px solid var(--line); border-radius: var(--radius);
                                         background: var(--surface); color: var(--text); font-size: 12px;
                                       }
                                       .mobile-module { display: none; }

                                       #message {
                                         display: flex; align-items: center; justify-content: space-between; gap: 12px;
                                         margin: 12px 0 0; padding: 10px 12px;
                                         border: 1px solid var(--line); border-radius: var(--radius);
                                         background: var(--danger-soft); color: var(--danger); font-size: 12px;
                                       }
                                       #message button {
                                         border: 0; background: transparent; color: inherit; font-weight: 600;
                                         text-decoration: underline; text-underline-offset: 2px;
                                       }

                                       .module { margin-top: 26px; }
                                       .module + .module { border-top: 1px solid var(--line); padding-top: 24px; }
                                       .module-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
                                       .module-title { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
                                       .module-title h2 { margin: 0; font-size: 17px; font-weight: 600; }
                                       .module-title code { font: 11px ui-monospace, SFMono-Regular, Consolas, monospace; color: var(--faint); }
                                       .count { font-size: 11px; color: var(--muted); white-space: nowrap; }

                                       table { width: 100%; border-collapse: collapse; table-layout: fixed; }
                                       th {
                                         padding: 8px 8px; text-align: left;
                                         border-bottom: 1px solid var(--line);
                                         font-size: 11px; font-weight: 500; color: var(--faint);
                                       }
                                       th:first-child { width: 80px; }
                                       th:last-child { width: 180px; }
                                       td { padding: 12px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
                                       tbody tr:hover { background: var(--surface); }
                                       .method {
                                         display: inline-flex; align-items: center; justify-content: center;
                                         min-width: 54px; padding: 3px 7px; border-radius: 5px;
                                         font: 600 10px ui-monospace, SFMono-Regular, Consolas, monospace;
                                         background: var(--surface-soft); color: var(--muted);
                                       }
                                       .method[data-method="GET"] { background: #eff6ff; color: #1d4ed8; }
                                       .method[data-method="POST"] { background: #ecfdf5; color: #047857; }
                                       .method[data-method="PUT"] { background: #fff7ed; color: #c2410c; }
                                       .method[data-method="PATCH"] { background: #f5f3ff; color: #6d28d9; }
                                       .method[data-method="DELETE"] { background: #fef2f2; color: #b91c1c; }
                                       .method[data-method="ANY"] { background: #f1f5f9; color: #475569; }
                                       html[data-theme="dark"] .method[data-method="GET"] { background: #172554; color: #93c5fd; }
                                       html[data-theme="dark"] .method[data-method="POST"] { background: #052e2b; color: #6ee7b7; }
                                       html[data-theme="dark"] .method[data-method="PUT"] { background: #431407; color: #fdba74; }
                                       html[data-theme="dark"] .method[data-method="PATCH"] { background: #2e1065; color: #c4b5fd; }
                                       html[data-theme="dark"] .method[data-method="DELETE"] { background: #450a0a; color: #fca5a5; }
                                       html[data-theme="dark"] .method[data-method="ANY"] { background: #1f2937; color: #cbd5e1; }

                                       .path-row { display: flex; align-items: flex-start; gap: 6px; }
                                       .path-row code {
                                         flex: 1; min-width: 0;
                                         font: 13px ui-monospace, SFMono-Regular, Consolas, monospace;
                                         line-height: 1.6; overflow-wrap: anywhere;
                                       }
                                       .copy-button {
                                         width: 28px; height: 28px; flex-shrink: 0;
                                         display: inline-flex; align-items: center; justify-content: center;
                                         border: 1px solid transparent; border-radius: 5px;
                                         background: transparent; color: var(--faint);
                                         opacity: 0; transition: opacity .15s, background .15s, color .15s;
                                       }
                                       .path-row:hover .copy-button, .copy-button:focus-visible { opacity: 1; }
                                       .copy-button:hover { background: var(--surface-soft); color: var(--text); }
                                       .endpoint-desc { margin: 4px 0 0; font-size: 13px; color: var(--muted); line-height: 1.6; overflow-wrap: anywhere; }
                                 .auth {
                                 display: inline-flex; align-items: center;
                                 padding: 3px 8px; border: 1px solid transparent; border-radius: 5px;
                                 background: var(--surface-soft); color: var(--muted);
                                 font-size: 11px; white-space: nowrap;
                                 }
                                 .auth:hover { border-color: var(--line); }
                                       .auth[data-tone="admin"] { background: #fff7ed; color: #c2410c; }
                                       .auth[data-tone="code"] { background: #eff6ff; color: #1d4ed8; }
                                       .auth[data-tone="ticket"] { background: #f5f3ff; color: #6d28d9; }
                                       .auth[data-tone="policy"] { background: #ecfdf5; color: #047857; }
                                       .auth[data-tone="compound"] { background: #fef2f2; color: #b91c1c; }
                                       html[data-theme="dark"] .auth[data-tone="admin"] { background: #431407; color: #fdba74; }
                                       html[data-theme="dark"] .auth[data-tone="code"] { background: #172554; color: #93c5fd; }
                                       html[data-theme="dark"] .auth[data-tone="ticket"] { background: #2e1065; color: #c4b5fd; }
                                       html[data-theme="dark"] .auth[data-tone="policy"] { background: #052e2b; color: #6ee7b7; }
                                       html[data-theme="dark"] .auth[data-tone="compound"] { background: #450a0a; color: #fca5a5; }

                                       #empty { padding: 56px 16px; text-align: center; color: var(--muted); }
                                       #empty p { margin: 0 0 10px; font-size: 13px; }
                                       #empty button {
                                         height: 34px; padding: 0 12px;
                                         border: 1px solid var(--line); border-radius: 6px;
                                         background: var(--surface); color: var(--text); font-size: 12px;
                                       }
                                 .popover {
                                 position: fixed; z-index: 50;
                                 max-width: 320px; padding: 9px 10px 9px 12px;
                                 border: 1px solid var(--line); border-radius: var(--radius);
                                 background: var(--surface); color: var(--text);
                                 font-size: 12px; line-height: 1.6;
                                 box-shadow: 0 8px 24px rgba(0, 0, 0, .12);
                                 }
                                 .popover-head { display: flex; align-items: flex-start; gap: 8px; }
                                 .popover-head span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
                                 .popover-head button {
                                 width: 22px; height: 22px; flex-shrink: 0;
                                 border: 0; border-radius: 4px;
                                 background: transparent; color: var(--muted); font-size: 15px; line-height: 1;
                                 }
                                 .popover-head button:hover { background: var(--surface-soft); color: var(--text); }
                                 .toast {
                                 position: fixed; left: 50%; bottom: 24px; z-index: 40;
                                         transform: translateX(-50%);
                                         padding: 8px 12px; border-radius: 6px;
                                         background: var(--text); color: var(--bg);
                                         font-size: 12px; white-space: nowrap;
                                       }

                                       @media (prefers-reduced-motion: reduce) {
                                         *, *::before, *::after { animation: none !important; transition: none !important; }
                                       }
                                       @media (max-width: 1023px) {
                                         .shell { grid-template-columns: 200px minmax(0, 1fr); }
                                         .main { padding: 24px 22px 56px; }
                                         select { max-width: 130px; }
                                       }
                                       @media (max-width: 900px) {
                                         .shell { display: block; }
                                         .sidebar { display: none; }
                                         .mobile-module { display: block; }
                                         .main { padding: 20px 16px 48px; }
                                         .toolbar { flex-wrap: wrap; }
                                         .search-field { flex-basis: 100%; }
                                         .topbar { padding: 0 16px; }
                                       }
                                       @media (max-width: 767px) {
                                         .brand-crumb, .brand-sep { display: none; }
                                         .page-head { align-items: flex-start; flex-direction: column; gap: 4px; }
                                         h1 { font-size: 22px; }
                                         .toolbar { gap: 6px; }
                                         select { flex: 1; max-width: none; }
                                         .module-head { margin-bottom: 6px; }
                                         table, thead, tbody, tr, td { display: block; }
                                         thead { display: none; }
                                         tbody tr {
                                           display: grid; grid-template-columns: auto 1fr;
                                           gap: 6px 10px; padding: 14px 0;
                                           border-bottom: 1px solid var(--line);
                                         }
                                         tbody tr:hover { background: transparent; }
                                         td { padding: 0; border: 0; }
                                         .method-cell { grid-column: 1; grid-row: 1; }
                                         .auth-cell { grid-column: 2; grid-row: 1; justify-self: end; }
                                         .endpoint-cell { grid-column: 1 / -1; grid-row: 2; }
                                         .copy-button { opacity: 1; }
                                         .path-row code { font-size: 12px; }
                                         .endpoint-desc { font-size: 12px; }
                                         .toast { bottom: 16px; max-width: calc(100vw - 32px); white-space: normal; text-align: center; }
                                       }
                                     </style>
                                   </head>
                                   <body>
                                     <header class="topbar">
                                       <div class="brand">
                                         <span class="brand-mark" aria-hidden="true">
                                           <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                                             <path d="M4 7h6l2 3h8v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
                                             <path d="M8 7 9 4h6l1 3" />
                                           </svg>
                                         </span>
                                         <span class="brand-name">Meowv API</span>
                                         <span class="brand-sep" aria-hidden="true">/</span>
                                         <span class="brand-crumb">接口目录</span>
                                       </div>
                                       <div class="actions">
                                         <a id="json-link" class="action" href="/api/v1/system/docs" target="_blank" rel="noreferrer" title="查看原始 JSON" aria-label="查看原始 JSON">JSON</a>
                                         <button id="theme-toggle" class="icon-button" type="button" aria-label="切换主题" title="切换主题">
                                           <svg class="theme-moon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
                                             <path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5Z" />
                                           </svg>
                                           <svg class="theme-sun" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
                                             <circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                                           </svg>
                                         </button>
                                       </div>
                                     </header>

                                     <div class="shell">
                                       <aside class="sidebar">
                                         <div class="side-head">模块</div>
                                         <nav id="module-nav" class="module-nav" aria-label="模块筛选"></nav>
                                       </aside>

                                       <main class="main">
                                         <div class="page-head">
                                           <h1>接口目录</h1>
                                         </div>

                                         <div class="toolbar" role="search">
                                           <div class="search-field">
                                             <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
                                               <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
                                             </svg>
                                             <input id="search" type="search" placeholder="搜索路径、说明或模块" aria-label="搜索接口" autocomplete="off" spellcheck="false" />
                                           </div>
                                           <select id="module-filter" class="mobile-module" aria-label="按模块筛选">
                                             <option value="">全部模块</option>
                                           </select>
                                         </div>

                                         <div id="message" role="alert" hidden>
                                           <span id="message-text"></span>
                                           <button id="retry" type="button" hidden>重试</button>
                                         </div>

                                         <div id="catalog"></div>

                                         <div id="empty" hidden>
                                           <p>未找到匹配接口</p>
                                           <button id="empty-reset" type="button">清除筛选</button>
                                         </div>
                                       </main>
                                     </div>

                                     <div id="auth-popover" class="popover" role="dialog" aria-label="认证说明" hidden>
                                 <div class="popover-head">
                                 <span id="auth-popover-text"></span>
                                 <button id="auth-popover-close" type="button" aria-label="关闭认证说明">×</button>
                                 </div>
                                 </div>

                                 <div id="toast" class="toast" role="status" aria-live="polite" hidden></div>

                                     <script>
                                       const $ = (id) => document.getElementById(id);
                                       const apiRoot = location.pathname.replace(/\/docs\/?$/, "");
                                       const themeKey = "meowv.docs.theme";
                                       const moduleNames = {
                                         auth: "系统授权",
                                         camera: "摄像头",
                                         chat: "聊天室",
                                         diagnostics: "系统诊断",
                                         health: "健康检查",
                                         identity: "平台身份",
                                         music: "音乐服务",
                                         os: "MeowvOS",
                                       };
                                       const authMap = {
                                         "匿名": { label: "公开", tone: "public" },
                                         "管理密钥": { label: "管理", tone: "admin" },
                                         "通用授权码": { label: "授权码", tone: "code" },
                                         "播放票据": { label: "票据", tone: "ticket" },
                                         "策略：ChatGuest": { label: "ChatGuest", tone: "policy" },
                                         "策略：ChatGuest + ChatGuest 匿名会话 Cookie + 可信 Origin": { label: "ChatGuest+", tone: "policy" },
                                         "策略：AuthenticatedUser": { label: "登录用户", tone: "policy" },
                                         "可选身份": { label: "可选登录", tone: "policy" },
                                         "匿名 + 同源": { label: "匿名+同源", tone: "public" },
                                         "匿名；VIP 状态按有效用户会话投影": { label: "VIP 投影", tone: "policy" },
                                         "匿名；VIP 曲目需有效用户会话且已获 VIP 授权": { label: "VIP 按用户", tone: "policy" },
                                       };
                                       const state = { q: "", module: "", method: "", auth: "" };
                                 let modules = [];
                                 let loading = false;
                                 let toastTimer = 0;
                                 let authTrigger = null;

                                       const moduleName = (name) => moduleNames[name] || name;
                                       const authInfo = (value) => {
                                         if (authMap[value]) return authMap[value];
                                         if (value && value.startsWith("策略：")) {
                                           return { label: value.slice(3).split(/[ +]/)[0], tone: "policy" };
                                         }
                                         return { label: value || "其他", tone: "other" };
                                       };
                                       const element = (tag, text, className) => {
                                         const node = document.createElement(tag);
                                         if (text !== undefined) node.textContent = text;
                                         if (className) node.className = className;
                                         return node;
                                       };
                                       const syncUrl = () => {
                                         try {
                                           const params = new URLSearchParams();
                                           if (state.q) params.set("q", state.q);
                                           if (state.module) params.set("module", state.module);
                                           const query = params.toString();
                                           history.replaceState(null, "", location.pathname + (query ? "?" + query : ""));
                                         } catch {}
                                       };
                                       const readUrl = () => {
                                         const params = new URLSearchParams(location.search);
                                         state.q = (params.get("q") || "").trim();
                                         state.module = params.get("module") || "";
                                         $("search").value = state.q;
                                       };
                                       const showMessage = (text, retry = false) => {
                                         $("message-text").textContent = text;
                                         $("message").hidden = !text;
                                         $("retry").hidden = !retry;
                                       };
                                       const toast = (text) => {
                                         const node = $("toast");
                                         node.textContent = text;
                                         node.hidden = false;
                                         if (toastTimer) clearTimeout(toastTimer);
                                         toastTimer = setTimeout(() => { node.hidden = true; }, 1800);
                                       };
                                       const closeAuthPopover = (restoreFocus = true) => {
                                         const popover = $("auth-popover");
                                         if (popover.hidden) return;
                                         popover.hidden = true;
                                         if (authTrigger) authTrigger.setAttribute("aria-expanded", "false");
                                         if (restoreFocus && authTrigger) authTrigger.focus();
                                         authTrigger = null;
                                       };
                                       const openAuthPopover = (trigger, text) => {
                                         if (authTrigger === trigger && !$("auth-popover").hidden) {
                                           closeAuthPopover();
                                           return;
                                         }
                                         closeAuthPopover(false);
                                         authTrigger = trigger;
                                         trigger.setAttribute("aria-expanded", "true");
                                         $("auth-popover-text").textContent = text;
                                         const popover = $("auth-popover");
                                         popover.hidden = false;
                                         const rect = trigger.getBoundingClientRect();
                                         const top = Math.min(window.innerHeight - popover.offsetHeight - 12, rect.bottom + 6);
                                         const left = Math.max(12, Math.min(window.innerWidth - popover.offsetWidth - 12, rect.left));
                                         popover.style.top = Math.max(12, top) + "px";
                                         popover.style.left = left + "px";
                                         $("auth-popover-close").focus();
                                       };
                                       const routeMatches = (module, route, terms) => {
                                         if (!terms.length) return true;
                                         const haystack = [
                                           module.name,
                                           moduleName(module.name),
                                           module.description,
                                           route.path,
                                           route.description,
                                           route.methods.join(" "),
                                           route.authorization,
                                           authInfo(route.authorization).label,
                                         ].join(" ").toLowerCase();
                                         return terms.every((term) => haystack.includes(term));
                                       };
                                       const currentTerms = () => state.q.toLowerCase().split(/\s+/).filter(Boolean);

                                       const renderNav = () => {
                                         const nav = $("module-nav");
                                         nav.replaceChildren();
                                         const items = [{ name: "", label: "全部接口" }].concat(
                                           modules.map((module) => ({ name: module.name, label: moduleName(module.name) })),
                                         );
                                         for (const item of items) {
                                           const button = element("button", undefined, "nav-item");
                                           button.type = "button";
                                           button.dataset.module = item.name;
                                           button.setAttribute("aria-pressed", state.module === item.name ? "true" : "false");
                                           if (state.module === item.name) button.classList.add("active");
                                           button.append(
                                             element("span", item.label),
                                             element("span", "0", "nav-count"),
                                           );
                                           button.addEventListener("click", () => {
                                             state.module = item.name;
                                             $("module-filter").value = state.module;
                                             syncUrl();
                                             renderNav();
                                             render();
                                           });
                                           nav.append(button);
                                         }
                                       };
                                       const updateNavCounts = () => {
                                 for (const button of $("module-nav").querySelectorAll(".nav-item")) {
                                 const name = button.dataset.module;
                                 const target = name ? modules.filter((module) => module.name === name) : modules;
                                 const total = target.reduce((sum, module) => sum + module.endpoints.length, 0);
                                 button.querySelector(".nav-count").textContent = total;
                                 }
                                       };

                                       const renderFilters = () => {
                                         if (!modules.some((module) => module.name === state.module)) state.module = "";
                                         const moduleSelect = $("module-filter");
                                         moduleSelect.replaceChildren(element("option", "全部模块"));
                                         moduleSelect.firstChild.value = "";
                                         for (const module of modules) {
                                           const option = element("option", moduleName(module.name));
                                           option.value = module.name;
                                           moduleSelect.append(option);
                                         }
                                         moduleSelect.value = state.module;
                                       };

                                       const copyText = async (text) => {
                                         try {
                                           await navigator.clipboard.writeText(text);
                                           return true;
                                         } catch {
                                           try {
                                             const area = document.createElement("textarea");
                                             area.value = text;
                                             area.style.position = "fixed";
                                             area.style.opacity = "0";
                                             document.body.append(area);
                                             area.select();
                                             const ok = document.execCommand("copy");
                                             area.remove();
                                             return ok;
                                           } catch {
                                             return false;
                                           }
                                         }
                                       };
                                       const copyButton = (path) => {
                                         const button = element("button", undefined, "copy-button");
                                         button.type = "button";
                                         button.title = "复制路径";
                                         button.setAttribute("aria-label", "复制路径 " + path);
                                         button.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';
                                         button.addEventListener("click", async () => {
                                           const ok = await copyText(path);
                                           toast(ok ? "已复制路径" : "复制失败，请手动选择");
                                         });
                                         return button;
                                       };

                                       const render = () => {
                                         const terms = currentTerms();
                                         const catalog = $("catalog");
                                         catalog.replaceChildren();
                                         let matched = 0;
                                         let visibleModules = 0;
                                         for (const module of modules) {
                                           if (state.module && module.name !== state.module) continue;
                                           const routes = module.endpoints.filter((route) => routeMatches(module, route, terms));
                                           if (!routes.length) continue;
                                           matched += routes.length;
                                           visibleModules++;
                                           const section = element("section", undefined, "module");
                                           section.id = "module-" + module.name;
                                           const head = element("div", undefined, "module-head");
                                           const title = element("div", undefined, "module-title");
                                           const heading = element("h2", moduleName(module.name));
                                           heading.id = "title-" + module.name;
                                           title.append(heading, element("code", module.name));
                                           head.append(title, element("span", routes.length + " 个接口", "count"));
                                           section.append(head);

                                           const table = element("table");
                                           const caption = element("caption", moduleName(module.name) + " 接口列表", "sr-only");
                                           table.append(caption);
                                           const thead = element("thead");
                                           const header = element("tr");
                                           for (const text of ["方法", "接口", "认证"]) {
                                             const cell = element("th", text);
                                             cell.scope = "col";
                                             header.append(cell);
                                           }
                                           thead.append(header);
                                           table.append(thead);
                                           const tbody = element("tbody");
                                           for (const route of routes) {
                                             const row = element("tr");
                                             const methodCell = element("td", undefined, "method-cell");
                                             for (const verb of route.methods) {
                                               const badge = element("span", verb, "method");
                                               badge.dataset.method = verb;
                                               methodCell.append(badge);
                                             }
                                             const endpointCell = element("td", undefined, "endpoint-cell");
                                             const pathRow = element("div", undefined, "path-row");
                                             pathRow.append(element("code", route.path), copyButton(route.path));
                                             endpointCell.append(pathRow);
                                             if (route.description) {
                                               const desc = element("p", route.description, "endpoint-desc");
                                               desc.title = route.description;
                                               endpointCell.append(desc);
                                             }
                                 const authCell = element("td", undefined, "auth-cell");
                                 const info = authInfo(route.authorization);
                                 const auth = element("button", info.label, "auth");
                                 auth.type = "button";
                                 auth.dataset.tone = info.tone;
                                 auth.title = route.authorization;
                                 auth.setAttribute("aria-haspopup", "dialog");
                                 auth.setAttribute("aria-expanded", "false");
                                 auth.setAttribute("aria-label", "认证说明：" + route.authorization);
                                 auth.addEventListener("click", () => openAuthPopover(auth, route.authorization));
                                 authCell.append(auth);
                                             row.append(methodCell, endpointCell, authCell);
                                             tbody.append(row);
                                           }
                                           table.append(tbody);
                                           section.append(table);
                                           catalog.append(section);
                                         }

                                         $("empty").hidden = matched > 0;
                                         updateNavCounts();
                                         syncUrl();
                                       };

                                       const resetFilters = () => {
                                         state.q = "";
                                         state.module = "";
                                         $("search").value = "";
                                         $("module-filter").value = "";
                                         renderNav();
                                         render();
                                       };

                                       const load = async () => {
                                         if (loading) return;
                                         loading = true;
                                         document.body.setAttribute("aria-busy", "true");
                                         showMessage("");
                                         try {
                                           const response = await fetch(apiRoot + "/api/v1/system/docs", { cache: "no-store" });
                                           if (!response.ok) throw new Error("无法读取接口目录，请稍后重试。");
                                           const data = await response.json();
                                           if (!Array.isArray(data) || data.some((module) => !Array.isArray(module.endpoints))) {
                                             throw new Error("服务尚未提供接口目录，请确认已运行更新后的 API。");
                                           }
                                           modules = data;
                                           renderFilters();
                                           renderNav();
                                           render();
                                         } catch (error) {
                                           const text = modules.length
                                             ? "刷新失败，已保留上次结果。"
                                             : (error.message || "无法连接服务，请检查网络。");
                                           showMessage(text, true);
                                         } finally {
                                           loading = false;
                                           document.body.removeAttribute("aria-busy");
                                         }
                                       };

                                       const applyTheme = (theme) => {
                                         document.documentElement.dataset.theme = theme;
                                         $("theme-toggle").setAttribute("aria-label", theme === "dark" ? "切换到浅色主题" : "切换到深色主题");
                                       };

                                       $("json-link").href = apiRoot + "/api/v1/system/docs";
                                       $("theme-toggle").addEventListener("click", () => {
                                         const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
                                         applyTheme(next);
                                         try { localStorage.setItem(themeKey, next); } catch {}
                                       });
                                       const onSearch = () => {
                                         state.q = $("search").value.trim();
                                         render();
                                       };
                                       $("search").addEventListener("input", onSearch);
                                       $("search").addEventListener("search", onSearch);
                                       $("module-filter").addEventListener("change", () => {
                                         state.module = $("module-filter").value;
                                         renderNav();
                                         render();
                                       });
                                       $("empty-reset").addEventListener("click", resetFilters);
                                       $("retry").addEventListener("click", load);
                                       $("auth-popover-close").addEventListener("click", () => closeAuthPopover());
                                       document.addEventListener("click", (event) => {
                                         const popover = $("auth-popover");
                                         if (popover.hidden) return;
                                         if (popover.contains(event.target) || (authTrigger && authTrigger.contains(event.target))) return;
                                         closeAuthPopover(false);
                                       });
                                       document.addEventListener("keydown", (event) => {
                                         const active = document.activeElement;
                                         if (event.key === "Escape" && !$("auth-popover").hidden) {
                                           closeAuthPopover();
                                           return;
                                         }
                                         const typing = active && (active.tagName === "INPUT" || active.tagName === "SELECT" || active.tagName === "TEXTAREA");
                                         if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
                                           event.preventDefault();
                                           $("search").focus();
                                           return;
                                         }
                                         if (event.key === "/" && !typing) {
                                           event.preventDefault();
                                           $("search").focus();
                                           return;
                                         }
                                         if (event.key === "Escape" && active === $("search") && $("search").value) {
                                           $("search").value = "";
                                           state.q = "";
                                           render();
                                         }
                                       });

                                       applyTheme(document.documentElement.dataset.theme || "light");
                                       readUrl();
                                       load();
                                     </script>
                                   </body>
                                   </html>
                                 """;
}