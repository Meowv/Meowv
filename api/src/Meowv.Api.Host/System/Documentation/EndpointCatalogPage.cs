namespace Meowv.Api.Host.System.Documentation;

internal static class EndpointCatalogPage
{
    internal const string Html = """
                                 <!doctype html>
                                 <html lang="zh-CN">
                                 <head>
                                 <meta charset="utf-8"/>
                                 <meta name="viewport" content="width=device-width, initial-scale=1"/>
                                 <meta name="referrer" content="no-referrer"/>
                                 <meta name="color-scheme" content="light dark"/>
                                 <title>接口目录 · Meowv API</title>
                                 <script>
                                 try { const saved = localStorage.getItem("meowv.ui.theme") || localStorage.getItem("meowv.docs.theme"); document.documentElement.dataset.theme = ["light", "dark"].includes(saved) ? saved : (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"); } catch { document.documentElement.dataset.theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; }
                                 </script>
                                 <style>

                                 :root{color-scheme:light;--bg:#f5f6f8;--surface:#fff;--soft:#f4f5f7;--text:#181c25;--muted:#646c7b;--line:#e3e6eb;--accent:#315dda;--accent-soft:#edf1ff;--accent-text:#2549b6;--ok:#16734b;--ok-soft:#e9f6ee;--warn:#9a5a13;--warn-soft:#fff4e4;--danger:#b52b3b;--danger-soft:#fcecef;--shadow:0 2px 8px #17203b05;--header:64px;--side:224px;--radius:16px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;font-size:14px}
                                 :root[data-theme=dark]{color-scheme:dark;--bg:#12151b;--surface:#1b1f27;--soft:#242a34;--text:#edf0f6;--muted:#a4aebe;--line:#333b48;--accent:#7799ff;--accent-soft:#263654;--accent-text:#b9ccff;--ok:#78d6a7;--ok-soft:#203c31;--warn:#f1c183;--warn-soft:#453320;--danger:#ffa4ad;--danger-soft:#492933;--shadow:none}
                                 *{box-sizing:border-box} [hidden]{display:none!important} html{scroll-padding-top:calc(var(--header) + 20px)} body{margin:0;background:var(--bg);color:var(--text);line-height:1.55;min-width:0} button,input,select{font:inherit} button,a,input,select{-webkit-tap-highlight-color:transparent} button{cursor:pointer} button:disabled{opacity:.45;cursor:not-allowed} a{color:inherit;text-decoration:none} button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--accent);outline-offset:3px} h1,h2,h3,p,dl,dd{margin:0} h1{font-size:29px;font-weight:680;line-height:1.3;letter-spacing:-.035em} h2{font-size:17px;font-weight:650;letter-spacing:-.015em} h3{font-size:14px;font-weight:650} svg{flex:none;vertical-align:middle} code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:13px;overflow-wrap:anywhere} .sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
                                 .topbar{height:var(--header);position:sticky;top:0;z-index:30;background:var(--surface);border-bottom:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 28px;gap:16px}.brand{display:flex;align-items:center;gap:11px;font-size:16px;font-weight:700;white-space:nowrap;letter-spacing:-.025em}.brand-mark{width:34px;height:34px;display:grid;place-items:center;border-radius:10px;background:var(--text);color:var(--surface)}.topnav{display:flex;align-items:center;gap:5px;margin-right:auto}.topnav a{padding:8px 13px;color:var(--muted);border-radius:9px;font-weight:550;white-space:nowrap}.topnav a:hover,.topnav a[aria-current=page]{background:var(--soft);color:var(--text)}.topbar-meta,.actions{display:flex;align-items:center;flex-wrap:wrap;gap:9px}.shell{display:grid;grid-template-columns:var(--side) minmax(0,1fr);min-height:calc(100vh - var(--header))}.sidebar{position:sticky;top:var(--header);align-self:start;height:calc(100vh - var(--header));overflow:auto;padding:28px 14px;background:var(--surface);border-right:1px solid var(--line)}.side-head{font-size:12px;font-weight:600;color:var(--muted);padding:0 13px;margin:0 0 12px}.module-nav,.side-nav{display:grid;gap:4px}.nav-item{display:flex;justify-content:space-between;align-items:center;gap:10px;border:0;background:transparent;width:100%;text-align:left;color:var(--muted);padding:11px 13px;border-radius:10px;font-weight:550;min-height:44px}.nav-item:hover{background:var(--soft);color:var(--text)}.nav-item.active,.nav-item[aria-current=true]{background:var(--accent-soft);color:var(--accent-text);font-weight:650}.nav-count{font-size:12px;font-weight:500;font-variant-numeric:tabular-nums;opacity:.85}.main{width:100%;max-width:1260px;min-width:0;margin:0 auto;padding:32px clamp(20px,4vw,56px) 64px}.page-head{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:26px}.subtle,.hint,.status-note{color:var(--muted);font-size:13px;line-height:1.65}.panel,.module{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);min-width:0}.panel{padding:24px;margin-bottom:18px}.panel-head,.module-head{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:18px}.card-title{display:flex;align-items:center;gap:10px}.pill,.global-status{display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:5px 10px;font-size:12px;font-weight:550;white-space:nowrap;background:var(--soft);color:var(--muted)}.pill[data-state=done],.global-status[data-state=done]{background:var(--ok-soft);color:var(--ok)}.pill[data-state=warning],.global-status[data-state=warning]{background:var(--warn-soft);color:var(--warn)}.global-status:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}.primary,.secondary,.action,.text-button,.icon-button,#retry,#empty-reset{min-height:38px;padding:8px 14px;border:1px solid transparent;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;gap:7px;font-weight:550;line-height:1.3;white-space:nowrap}.primary{background:var(--accent);color:#fff}.primary:hover:not(:disabled){filter:brightness(.94)}:root[data-theme=dark] .primary{color:#111827}.secondary,.action,#retry,#empty-reset,.icon-button{background:var(--surface);color:var(--text);border-color:var(--line)}.secondary:hover:not(:disabled),.action:hover,.icon-button:hover,#retry:hover,#empty-reset:hover{background:var(--soft)}.text-button{background:transparent;color:var(--accent-text)}.text-button:hover:not(:disabled){background:var(--accent-soft)}.danger{color:var(--danger)}.danger:hover:not(:disabled){background:var(--danger-soft)}.icon-button{width:38px;padding:0}.theme-sun{display:none}:root[data-theme=dark] .theme-sun{display:block}:root[data-theme=dark] .theme-moon{display:none}.notice,#message:not(.notice){padding:13px 16px;background:var(--accent-soft);color:var(--accent-text);border:1px solid var(--line);border-radius:12px;margin-bottom:18px;overflow-wrap:anywhere}.notice[data-kind=error],#message:not(.notice){background:var(--danger-soft);color:var(--danger)}.notice[data-kind=success]{background:var(--ok-soft);color:var(--ok)}.notice:empty{display:none}
                                 @media(max-width:820px){:root{--side:190px}.main{padding:25px 24px 40px}.topbar{padding:0 18px}.panel{padding:20px}}@media(max-width:620px){:root{--header:60px}.topbar{padding:0 12px;gap:8px}.brand{font-size:14px;gap:7px}.brand-mark{width:28px;height:28px;border-radius:8px}.topnav{gap:2px}.topnav a{padding:8px;font-size:13px}.topbar-meta{gap:5px}.topbar-meta .action{padding:7px 9px;font-size:12px}.shell{display:block}.sidebar{position:static;height:auto;border-right:0;border-bottom:1px solid var(--line);padding:10px 12px;overflow-x:auto}.side-head{display:none}.side-nav,.module-nav{display:flex;gap:5px}.nav-item{width:auto;white-space:nowrap;min-height:38px;padding:8px 11px}.main{padding:24px 14px 36px}.page-head{margin-bottom:18px;gap:10px}h1{font-size:25px}.panel{padding:17px}.global-status{font-size:11px;padding:4px 7px}.panel-head{gap:9px}.actions{gap:7px}.primary,.secondary,.action,.text-button{padding:8px 11px}.brand-name{display:none}}@media(prefers-reduced-motion:reduce){*,*::before,*::after{scroll-behavior:auto!important;animation:none!important;transition:none!important}}

                                 .toolbar{display:flex;align-items:center;gap:10px;margin-bottom:20px}.search-field{display:flex;align-items:center;gap:10px;background:var(--surface);border:1px solid var(--line);border-radius:11px;padding:0 13px;min-height:44px;flex:1;color:var(--muted)}.search-field:focus-within{border-color:var(--accent)}.search-field input{background:transparent;border:0;outline:0!important;color:var(--text);min-width:0;flex:1;min-height:42px}.search-field input::placeholder{color:var(--muted)}.mobile-module{display:none}.results-count{color:var(--muted);font-size:13px;white-space:nowrap}.module{margin-bottom:18px;overflow:hidden}.module-head{padding:18px 20px;margin:0;border-bottom:1px solid var(--line)}.module-title{display:flex;align-items:center;gap:9px}.count{font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}table{width:100%;border-collapse:collapse;table-layout:fixed;text-align:left}th{font-weight:550;font-size:12px;color:var(--muted);background:var(--soft);padding:10px 18px}td{padding:13px 18px;border-top:1px solid var(--line);vertical-align:top}th:first-child{width:116px}th:last-child{width:144px}tbody tr:hover{background:var(--soft)}.method-cell{padding-top:15px}.method{display:inline-flex;align-items:center;justify-content:center;min-width:52px;font-size:11px;font-weight:700;letter-spacing:.025em;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;border-radius:6px;padding:4px 7px;margin:0 3px 4px 0;background:var(--soft);color:var(--muted)}.method[data-method=GET]{background:var(--accent-soft);color:var(--accent-text)}.method[data-method=POST]{background:var(--ok-soft);color:var(--ok)}.method[data-method=PUT],.method[data-method=PATCH]{background:var(--warn-soft);color:var(--warn)}.method[data-method=DELETE]{background:var(--danger-soft);color:var(--danger)}.path-row{display:flex;align-items:flex-start;gap:8px;min-width:0}.path-row code{font-weight:600;min-width:0;line-height:1.8;overflow-wrap:anywhere}.copy-button{flex:none;width:28px;height:28px;margin-top:-2px;display:grid;place-items:center;border:0;border-radius:7px;color:var(--muted);background:transparent}.copy-button:hover{background:var(--accent-soft);color:var(--accent-text)}.endpoint-desc{font-size:13px;line-height:1.6;color:var(--muted);margin-top:4px;overflow-wrap:anywhere}.auth{border:1px solid var(--line);border-radius:7px;background:var(--surface);color:var(--muted);padding:5px 8px;font-size:12px;max-width:100%;overflow-wrap:anywhere;text-align:left}.auth:hover{border-color:var(--accent);color:var(--accent-text)}.auth[data-tone=admin]{color:var(--warn);background:var(--warn-soft);border-color:transparent}.auth[data-tone=policy],.auth[data-tone=ticket]{color:var(--accent-text);background:var(--accent-soft);border-color:transparent}.popover{position:fixed;z-index:100;background:var(--surface);border:1px solid var(--line);box-shadow:0 10px 32px #0002;border-radius:12px;padding:14px;max-width:min(340px,calc(100vw - 24px));font-size:13px;overflow-wrap:anywhere}.popover-head{display:flex;align-items:flex-start;gap:14px}.popover-head button{flex:none;border:0;background:transparent;color:var(--muted);font-size:20px;line-height:1}.toast{position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:100;background:var(--text);color:var(--surface);padding:10px 18px;border-radius:12px;box-shadow:var(--shadow);max-width:calc(100vw - 24px);text-align:center}#empty{border:1px solid var(--line);background:var(--surface);border-radius:var(--radius);padding:46px 20px;display:grid;gap:14px;justify-items:center;color:var(--muted)}#message:not(.notice){display:flex;justify-content:space-between;align-items:center;gap:12px}@media(max-width:620px){.sidebar.docs-side{display:none}.mobile-module{display:block;max-width:118px;min-height:44px;border:1px solid var(--line);background:var(--surface);color:var(--text);border-radius:10px;padding:7px}.toolbar{gap:7px}.module-head{padding:14px 12px}table,tbody{display:block}thead{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}tbody tr{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;padding:13px;border-top:1px solid var(--line)}tbody tr:first-child{border:0}td{display:block;padding:0!important;border:0}.method-cell{grid-column:1;grid-row:1}.auth-cell{grid-column:2;grid-row:1;text-align:right}.endpoint-cell{grid-column:1/-1;grid-row:2}.method{margin-bottom:0}.results-count{font-size:12px}}

                                 </style>
                                 </head>
                                 <body>
                                 <header class="topbar"><div class="brand"><span class="brand-mark" aria-hidden="true"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h6l2 3h8v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><path d="M8 7 9 4h6l1 3"/></svg></span><span class="brand-name">Meowv API</span></div><nav class="topnav" aria-label="站点导航"><a id="setup-link" href="/setup">服务管理</a><a id="docs-link" href="/docs" aria-current="page">接口目录</a></nav><div class="topbar-meta"><a id="json-link" class="action" href="/api/v1/system/docs" target="_blank" rel="noopener noreferrer">原始数据</a><button id="theme-toggle" class="icon-button" type="button" aria-label="切换主题" title="切换主题"><svg class="theme-moon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5Z"/></svg><svg class="theme-sun" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></button></div></header>
                                 <div class="shell">
                                   <aside class="sidebar docs-side"><p class="side-head">接口模块</p><nav id="module-nav" class="module-nav" aria-label="模块筛选"></nav></aside>
                                   <main class="main">
                                     <div class="page-head"><h1>接口目录</h1><span id="results-count" class="results-count" role="status" aria-live="polite"></span></div>
                                     <div class="toolbar" role="search"><div class="search-field"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="search" type="search" placeholder="搜索路径、说明或模块" aria-label="搜索接口" autocomplete="off" spellcheck="false"/></div><select id="module-filter" class="mobile-module" aria-label="按模块筛选"><option value="">全部模块</option></select></div>
                                     <div id="message" role="alert" hidden><span id="message-text"></span><button id="retry" type="button" hidden>重试</button></div>
                                     <div id="catalog"></div><div id="empty" hidden><p>未找到匹配的接口</p><button id="empty-reset" type="button">清除筛选</button></div>
                                   </main>
                                 </div>
                                 <div id="auth-popover" class="popover" role="dialog" aria-label="认证说明" hidden><div class="popover-head"><span id="auth-popover-text"></span><button id="auth-popover-close" type="button" aria-label="关闭认证说明">×</button></div></div><div id="toast" class="toast" role="status" aria-live="polite" hidden></div>
                                 <script>
                                 const $ = id => document.getElementById(id);
                                 const apiRoot = location.pathname.replace(/\/docs\/?$/, "");
                                 $("setup-link").href = apiRoot + "/setup";
                                 $("docs-link").href = apiRoot + "/docs";
                                 $("json-link").href = apiRoot + "/api/v1/system/docs";
                                 const themeKey = "meowv.ui.theme";
                                 const applyTheme = (theme) => {
                                   document.documentElement.dataset.theme = theme;
                                   const label = theme === "dark" ? "切换到浅色主题" : "切换到深色主题";
                                   $("theme-toggle").setAttribute("aria-label", label);
                                   $("theme-toggle").title = label;
                                 };
                                 $("theme-toggle").addEventListener("click", () => {
                                   const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
                                   applyTheme(next);
                                   try { localStorage.setItem(themeKey, next); } catch {}
                                 });
                                 window.addEventListener("storage", event => { if (event.key === themeKey && ["light", "dark"].includes(event.newValue)) applyTheme(event.newValue); });
                                 applyTheme(document.documentElement.dataset.theme || "light");
                                 const moduleNames = { auth: "系统授权", camera: "摄像头", chat: "聊天室", diagnostics: "系统诊断", health: "健康检查", identity: "用户账户", music: "音乐服务", os: "MeowvOS" };
                                 const authMap = {
                                   "匿名": { label: "公开", tone: "public" },
                                   "管理密钥": { label: "管理", tone: "admin" },
                                   "播放票据": { label: "播放票据", tone: "ticket" },
                                   "策略：ChatGuest": { label: "访客", tone: "policy" },
                                   "策略：ChatGuest + ChatGuest 匿名会话 Cookie + 可信 Origin": { label: "可信访客", tone: "policy" },
                                   "策略：AuthenticatedUser": { label: "登录用户", tone: "policy" },
                                   "可选身份": { label: "可选登录", tone: "policy" },
                                   "匿名 + 同源": { label: "同源公开", tone: "public" },
                                   "匿名；VIP 状态按有效用户会话投影": { label: "会员状态", tone: "policy" },
                                   "匿名；VIP 曲目需有效用户会话且已获 VIP 授权": { label: "会员授权", tone: "policy" },
                                 };
                                 const state = { q: "", module: "" };
                                 let modules = [];
                                 let loading = false;
                                 let toastTimer = 0;
                                 let authTrigger = null;
                                 const moduleName = name => Object.hasOwn(moduleNames, name) ? moduleNames[name] : name;
                                 const authInfo = value => {
                                   if (Object.hasOwn(authMap, value)) return authMap[value];
                                   if (value && value.startsWith("策略：")) return { label: "认证策略", tone: "policy" };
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
                                 const toast = text => {
                                   const node = $("toast"); node.textContent = text; node.hidden = false;
                                   if (toastTimer) clearTimeout(toastTimer);
                                   toastTimer = setTimeout(() => { node.hidden = true; }, 1800);
                                 };
                                 const closeAuthPopover = (restoreFocus = true) => {
                                   const popover = $("auth-popover");
                                   if (popover.hidden) return;
                                   popover.hidden = true;
                                   if (authTrigger) authTrigger.setAttribute("aria-expanded", "false");
                                   if (restoreFocus && authTrigger?.isConnected) authTrigger.focus();
                                   authTrigger = null;
                                 };
                                 const openAuthPopover = (trigger, text) => {
                                   if (authTrigger === trigger && !$("auth-popover").hidden) { closeAuthPopover(); return; }
                                   closeAuthPopover(false);
                                   authTrigger = trigger;
                                   trigger.setAttribute("aria-expanded", "true");
                                   $("auth-popover-text").textContent = text || "暂无认证说明";
                                   const popover = $("auth-popover"); popover.hidden = false;
                                   const rect = trigger.getBoundingClientRect();
                                   const top = Math.min(window.innerHeight - popover.offsetHeight - 12, rect.bottom + 6);
                                   const left = Math.max(12, Math.min(window.innerWidth - popover.offsetWidth - 12, rect.left));
                                   popover.style.top = Math.max(12, top) + "px";
                                   popover.style.left = left + "px";
                                   $("auth-popover-close").focus();
                                 };
                                 const routeMatches = (module, route, terms) => {
                                   if (!terms.length) return true;
                                   const haystack = [module.name, moduleName(module.name), module.description, route.path, route.description, route.methods.join(" "), route.authorization, authInfo(route.authorization).label].join(" ").toLowerCase();
                                   return terms.every(term => haystack.includes(term));
                                 };
                                 const currentTerms = () => state.q.toLowerCase().split(/\s+/).filter(Boolean);
                                 const renderNav = () => {
                                   const nav = $("module-nav"); nav.replaceChildren();
                                   const items = [{ name: "", label: "全部接口" }].concat(modules.map(module => ({ name: module.name, label: moduleName(module.name) })));
                                   for (const item of items) {
                                     const button = element("button", undefined, "nav-item");
                                     button.type = "button"; button.dataset.module = item.name;
                                     button.setAttribute("aria-pressed", state.module === item.name ? "true" : "false");
                                     if (state.module === item.name) button.classList.add("active");
                                     button.append(element("span", item.label), element("span", "0", "nav-count"));
                                     button.addEventListener("click", () => {
                                       state.module = item.name; $("module-filter").value = state.module; renderNav(); render();
                                       [...nav.children].find(node => node.dataset.module === item.name)?.focus({preventScroll:true});
                                       window.scrollTo(0, 0);
                                     });
                                     nav.append(button);
                                   }
                                 };
                                 const updateNavCounts = () => {
                                   const terms = currentTerms();
                                   for (const button of $("module-nav").querySelectorAll(".nav-item")) {
                                     const name = button.dataset.module;
                                     const target = name ? modules.filter(module => module.name === name) : modules;
                                     const total = target.reduce((sum, module) => sum + module.endpoints.filter(route => routeMatches(module, route, terms)).length, 0);
                                     button.querySelector(".nav-count").textContent = total;
                                   }
                                 };
                                 const renderFilters = () => {
                                   if (!modules.some(module => module.name === state.module)) state.module = "";
                                   const moduleSelect = $("module-filter");
                                   moduleSelect.replaceChildren(element("option", "全部模块")); moduleSelect.firstChild.value = "";
                                   for (const module of modules) { const option = element("option", moduleName(module.name)); option.value = module.name; moduleSelect.append(option); }
                                   moduleSelect.value = state.module;
                                 };
                                 const copyText = async text => {
                                   try { await navigator.clipboard.writeText(text); return true; }
                                   catch {
                                     try {
                                       const previous = document.activeElement;
                                       const area = document.createElement("textarea"); area.value = text; area.style.position = "fixed"; area.style.opacity = "0";
                                       document.body.append(area); area.select();
                                       try { return document.execCommand("copy"); }
                                       finally { area.remove(); previous?.focus(); }
                                     } catch { return false; }
                                   }
                                 };
                                 const copyButton = path => {
                                   const button = element("button", undefined, "copy-button"); button.type = "button"; button.title = "复制路径";
                                   button.setAttribute("aria-label", "复制路径 " + path);
                                   button.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';
                                   button.addEventListener("click", async () => { const ok = await copyText(path); toast(ok ? "已复制路径" : "复制失败，请手动选择"); });
                                   return button;
                                 };
                                 const render = () => {
                                   closeAuthPopover(false);
                                   const terms = currentTerms();
                                   const catalog = $("catalog"); catalog.replaceChildren();
                                   let matched = 0;
                                   for (const module of modules) {
                                     if (state.module && module.name !== state.module) continue;
                                     const routes = module.endpoints.filter(route => routeMatches(module, route, terms));
                                     if (!routes.length) continue;
                                     matched += routes.length;
                                     const section = element("section", undefined, "module"); section.id = "module-" + module.name;
                                     const head = element("div", undefined, "module-head");
                                     const title = element("div", undefined, "module-title");
                                     const heading = element("h2", moduleName(module.name)); heading.id = "title-" + module.name;
                                     section.setAttribute("aria-labelledby", heading.id);
                                     title.append(heading); head.append(title, element("span", routes.length + " 个接口", "count")); section.append(head);
                                     const table = element("table"); table.append(element("caption", moduleName(module.name) + " 接口列表", "sr-only"));
                                     const thead = element("thead"), header = element("tr");
                                     for (const text of ["方法", "接口", "认证"]) { const cell = element("th", text); cell.scope = "col"; header.append(cell); }
                                     thead.append(header); table.append(thead);
                                     const tbody = element("tbody");
                                     for (const route of routes) {
                                       const row = element("tr"), methodCell = element("td", undefined, "method-cell");
                                       for (const verb of route.methods) { const badge = element("span", verb, "method"); badge.dataset.method = verb; methodCell.append(badge); }
                                       const endpointCell = element("td", undefined, "endpoint-cell"), pathRow = element("div", undefined, "path-row");
                                       pathRow.append(element("code", route.path), copyButton(route.path)); endpointCell.append(pathRow);
                                       if (route.description) { const desc = element("p", route.description, "endpoint-desc"); endpointCell.append(desc); }
                                       const authCell = element("td", undefined, "auth-cell"), info = authInfo(route.authorization), auth = element("button", info.label, "auth");
                                       auth.type = "button"; auth.dataset.tone = info.tone; auth.title = route.authorization || "暂无认证说明";
                                       auth.setAttribute("aria-haspopup", "dialog"); auth.setAttribute("aria-expanded", "false"); auth.setAttribute("aria-label", "认证说明：" + (route.authorization || "暂无"));
                                       auth.addEventListener("click", () => openAuthPopover(auth, route.authorization)); authCell.append(auth);
                                       row.append(methodCell, endpointCell, authCell); tbody.append(row);
                                     }
                                     table.append(tbody); section.append(table); catalog.append(section);
                                   }
                                   $("empty").hidden = matched > 0 || (loading && modules.length === 0);
                                   $("results-count").textContent = matched + " 个接口";
                                   updateNavCounts(); syncUrl();
                                 };
                                 const resetFilters = () => {
                                   state.q = ""; state.module = ""; $("search").value = ""; $("module-filter").value = ""; renderNav(); render(); $("search").focus();
                                 };
                                 const load = async () => {
                                   if (loading) return;
                                   loading = true;
                                   document.body.setAttribute("aria-busy", "true");
                                   showMessage("");
                                   if (!modules.length) { $("results-count").textContent = "加载中…"; $("empty").hidden = true; }
                                   try {
                                     const response = await fetch(apiRoot + "/api/v1/system/docs", { cache: "no-store" });
                                     if (!response.ok) throw new Error("无法读取接口目录，请稍后重试。");
                                     const data = await response.json();
                                     if (!Array.isArray(data) || data.some(module => !Array.isArray(module.endpoints))) throw new Error("服务尚未提供接口目录，请确认已运行更新后的服务。");
                                     modules = data; renderFilters(); renderNav();
                                     loading = false; render();
                                   } catch (error) {
                                     const text = modules.length ? "刷新失败，已保留上次结果。" : (error.message || "无法连接服务，请检查网络。");
                                     showMessage(text, true);
                                     if (!modules.length) { $("results-count").textContent = ""; $("empty").hidden = true; }
                                   } finally { loading = false; document.body.removeAttribute("aria-busy"); }
                                 };
                                 const onSearch = () => { state.q = $("search").value.trim(); if (!loading) render(); };
                                 $("search").addEventListener("input", onSearch);
                                 $("search").addEventListener("search", onSearch);
                                 $("module-filter").addEventListener("change", () => { state.module = $("module-filter").value; renderNav(); render(); });
                                 $("empty-reset").addEventListener("click", resetFilters);
                                 $("retry").addEventListener("click", load);
                                 $("auth-popover-close").addEventListener("click", () => closeAuthPopover());
                                 document.addEventListener("click", event => {
                                   const popover = $("auth-popover");
                                   if (popover.hidden || popover.contains(event.target) || (authTrigger && authTrigger.contains(event.target))) return;
                                   closeAuthPopover(false);
                                 });
                                 window.addEventListener("resize", () => closeAuthPopover(false));
                                 window.addEventListener("scroll", () => closeAuthPopover(false), { passive: true });
                                 document.addEventListener("keydown", event => {
                                   const active = document.activeElement;
                                   if (event.key === "Escape" && !$("auth-popover").hidden) { closeAuthPopover(); return; }
                                   const typing = active && (["INPUT", "SELECT", "TEXTAREA"].includes(active.tagName) || active.isContentEditable);
                                   if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); $("search").focus(); return; }
                                   if (event.key === "/" && !typing) { event.preventDefault(); $("search").focus(); return; }
                                   if (event.key === "Escape" && active === $("search") && $("search").value) { $("search").value = ""; state.q = ""; render(); }
                                 });
                                 readUrl(); load();

                                 </script>
                                 </body>
                                 </html>
                                 """;
}