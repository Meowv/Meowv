namespace Meowv.Api.Host.System.Setup;

internal static class AuthSetupPage
{
    internal const string Html = """
                                 <!doctype html>
                                 <html lang="zh-CN">
                                 <head>
                                 <meta charset="utf-8"/>
                                 <meta name="viewport" content="width=device-width, initial-scale=1"/>
                                 <meta name="referrer" content="no-referrer"/>
                                 <meta name="color-scheme" content="light dark"/>
                                 <title>服务管理 · Meowv API</title>
                                 <script>
                                 try { const saved = localStorage.getItem("meowv.ui.theme") || localStorage.getItem("meowv.docs.theme"); document.documentElement.dataset.theme = ["light", "dark"].includes(saved) ? saved : (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"); } catch { document.documentElement.dataset.theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; }
                                 </script>
                                 <style>

                                 :root{color-scheme:light;--bg:#f5f6f8;--surface:#fff;--soft:#f4f5f7;--text:#181c25;--muted:#646c7b;--line:#e3e6eb;--accent:#315dda;--accent-soft:#edf1ff;--accent-text:#2549b6;--ok:#16734b;--ok-soft:#e9f6ee;--warn:#9a5a13;--warn-soft:#fff4e4;--danger:#b52b3b;--danger-soft:#fcecef;--shadow:0 2px 8px #17203b05;--header:64px;--side:224px;--radius:16px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;font-size:14px}
                                 :root[data-theme=dark]{color-scheme:dark;--bg:#12151b;--surface:#1b1f27;--soft:#242a34;--text:#edf0f6;--muted:#a4aebe;--line:#333b48;--accent:#7799ff;--accent-soft:#263654;--accent-text:#b9ccff;--ok:#78d6a7;--ok-soft:#203c31;--warn:#f1c183;--warn-soft:#453320;--danger:#ffa4ad;--danger-soft:#492933;--shadow:none}
                                 *{box-sizing:border-box} [hidden]{display:none!important} html{scroll-padding-top:calc(var(--header) + 20px)} body{margin:0;background:var(--bg);color:var(--text);line-height:1.55;min-width:0} button,input,select{font:inherit} button,a,input,select{-webkit-tap-highlight-color:transparent} button{cursor:pointer} button:disabled{opacity:.45;cursor:not-allowed} a{color:inherit;text-decoration:none} button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--accent);outline-offset:3px} h1,h2,h3,p,dl,dd{margin:0} h1{font-size:29px;font-weight:680;line-height:1.3;letter-spacing:-.035em} h2{font-size:17px;font-weight:650;letter-spacing:-.015em} h3{font-size:14px;font-weight:650} svg{flex:none;vertical-align:middle} code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:13px;overflow-wrap:anywhere} .sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
                                 .topbar{height:var(--header);position:sticky;top:0;z-index:30;background:var(--surface);border-bottom:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 28px;gap:16px}.brand{display:flex;align-items:center;gap:11px;font-size:16px;font-weight:700;white-space:nowrap;letter-spacing:-.025em}.topnav{display:flex;align-items:center;gap:5px;margin-right:auto}.topnav a{padding:8px 13px;color:var(--muted);border-radius:9px;font-weight:550;white-space:nowrap}.topnav a:hover,.topnav a[aria-current=page]{background:var(--soft);color:var(--text)}.topbar-meta,.actions{display:flex;align-items:center;flex-wrap:wrap;gap:9px}.shell{display:grid;grid-template-columns:var(--side) minmax(0,1fr);min-height:calc(100vh - var(--header))}.sidebar{position:sticky;top:var(--header);align-self:start;height:calc(100vh - var(--header));overflow:auto;padding:28px 14px;background:var(--surface);border-right:1px solid var(--line)}.side-head{font-size:12px;font-weight:600;color:var(--muted);padding:0 13px;margin:0 0 12px}.module-nav,.side-nav{display:grid;gap:4px}.nav-item{display:flex;justify-content:space-between;align-items:center;gap:10px;border:0;background:transparent;width:100%;text-align:left;color:var(--muted);padding:11px 13px;border-radius:10px;font-weight:550;min-height:44px}.nav-item:hover{background:var(--soft);color:var(--text)}.nav-item.active,.nav-item[aria-current=true]{background:var(--accent-soft);color:var(--accent-text);font-weight:650}.nav-count{font-size:12px;font-weight:500;font-variant-numeric:tabular-nums;opacity:.85}.main{width:100%;max-width:1260px;min-width:0;margin:0 auto;padding:32px clamp(20px,4vw,56px) 64px}.page-head{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:26px}.subtle,.hint,.status-note{color:var(--muted);font-size:13px;line-height:1.65}.panel,.module{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);min-width:0}.panel{padding:24px;margin-bottom:18px}.panel-head,.module-head{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:18px}.card-title{display:flex;align-items:center;gap:10px}.pill,.global-status{display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:5px 10px;font-size:12px;font-weight:550;white-space:nowrap;background:var(--soft);color:var(--muted)}.pill[data-state=done],.global-status[data-state=done]{background:var(--ok-soft);color:var(--ok)}.pill[data-state=warning],.global-status[data-state=warning]{background:var(--warn-soft);color:var(--warn)}.global-status:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}.primary,.secondary,.action,.text-button,#retry,#empty-reset{min-height:38px;padding:8px 14px;border:1px solid transparent;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;gap:7px;font-weight:550;line-height:1.3;white-space:nowrap}.primary{background:var(--accent);color:#fff}.primary:hover:not(:disabled){filter:brightness(.94)}:root[data-theme=dark] .primary{color:#111827}.secondary,.action,#retry,#empty-reset{background:var(--surface);color:var(--text);border-color:var(--line)}.secondary:hover:not(:disabled),.action:hover,#retry:hover,#empty-reset:hover{background:var(--soft)}.text-button{background:transparent;color:var(--accent-text)}.text-button:hover:not(:disabled){background:var(--accent-soft)}.danger{color:var(--danger)}.danger:hover:not(:disabled){background:var(--danger-soft)}.theme-toggle{display:inline-flex;align-items:center;justify-content:center;width:38px;min-height:38px;padding:0;border:1px solid var(--line);border-radius:9px;background:var(--surface);color:var(--text)}.theme-toggle:hover{background:var(--soft)}.theme-sun{display:block}.theme-moon{display:none}:root[data-theme=dark] .theme-sun{display:none}:root[data-theme=dark] .theme-moon{display:block}.notice,#message:not(.notice){padding:13px 16px;background:var(--accent-soft);color:var(--accent-text);border:1px solid var(--line);border-radius:12px;margin-bottom:18px;overflow-wrap:anywhere}.notice[data-kind=error],#message:not(.notice){background:var(--danger-soft);color:var(--danger)}.notice[data-kind=success]{background:var(--ok-soft);color:var(--ok)}.notice:empty{display:none}
                                 @media(max-width:820px){:root{--side:190px}.main{padding:25px 24px 40px}.topbar{padding:0 18px}.panel{padding:20px}}@media(max-width:620px){:root{--header:60px}.topbar{padding:0 12px;gap:8px}.brand{font-size:14px;gap:7px}.topnav{gap:2px}.topnav a{padding:8px;font-size:13px}.topbar-meta{gap:5px}.topbar-meta .action{padding:7px 9px;font-size:12px}.shell{display:block}.sidebar{position:static;height:auto;border-right:0;border-bottom:1px solid var(--line);padding:10px 12px;overflow-x:auto}.side-head{display:none}.side-nav,.module-nav{display:flex;gap:5px}.nav-item{width:auto;white-space:nowrap;min-height:38px;padding:8px 11px}.main{padding:24px 14px 36px}.page-head{margin-bottom:18px;gap:10px}h1{font-size:25px}.panel{padding:17px}.global-status{font-size:11px;padding:4px 7px}.panel-head{gap:9px}.actions{gap:7px}.primary,.secondary,.action,.text-button{padding:8px 11px}.brand-name{display:none}}@media(prefers-reduced-motion:reduce){*,*::before,*::after{scroll-behavior:auto!important;animation:none!important;transition:none!important}}

                                 body:not(.authenticated) .shell{display:block}body:not(.authenticated) .main{max-width:560px;padding-top:clamp(48px,12vh,144px)}body:not(.authenticated) .sidebar{display:none}.gate-panel{padding:32px;max-width:480px;margin:0 auto}.gate-panel h1{margin:10px 0 26px}.gate-icon{width:46px;height:46px;display:grid;place-items:center;border-radius:14px;background:var(--accent-soft);color:var(--accent-text)}.gate-panel .primary{width:100%;min-height:44px}.form-stack{display:grid;gap:16px}.form-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.form-stack label,.form-row label,form>label{display:grid;gap:7px;font-weight:550;font-size:13px;color:var(--muted)}input,select{width:100%;min-width:0;min-height:42px;background:var(--surface);color:var(--text);border:1px solid var(--line);border-radius:9px;padding:10px 12px}input::placeholder{color:var(--muted);opacity:.75}input:focus,select:focus{border-color:var(--accent)}.form-stack .hint{margin-top:-7px}.status-note{margin-bottom:16px}.divider{border-top:1px solid var(--line);margin:22px 0}.stat-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.stat{padding:14px 15px;background:var(--soft);border-radius:11px;min-width:0}.stat dt{color:var(--muted);font-size:12px;line-height:1.4}.stat dd{font-size:23px;font-weight:650;letter-spacing:-.04em;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;margin-top:5px}.search-row{display:flex;gap:9px;align-items:center;margin:15px 0}.search-row input{flex:1}.list-head{display:flex;align-items:center;justify-content:space-between;gap:10px;font-weight:650;font-size:14px}.list-head span{font-size:12px;font-weight:400;color:var(--muted)}.device-list{margin-top:12px}.device-list>.hint{padding:26px 10px;text-align:center;background:var(--soft);border-radius:10px}.device-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 0;border-bottom:1px solid var(--line)}.device-row:last-child{border-bottom:0}.device-name{overflow-wrap:anywhere;min-width:0}.device-state{display:flex;align-items:center;flex-wrap:wrap;gap:5px;flex-shrink:0}.device-state.on{color:var(--ok);font-size:13px}.device-state button{font-size:12px;min-height:32px;padding:6px 9px}.saved-state{display:flex;align-items:center;gap:9px;background:var(--ok-soft);color:var(--ok);padding:14px;border-radius:10px;margin-bottom:15px}.verification-hint{margin-bottom:10px;color:var(--muted)}#verify-form .actions{margin-top:14px}#qq-qr-box{margin-top:18px;justify-items:center;background:var(--soft);padding:20px;border-radius:12px}#qq-qr{background:#fff;border:8px solid #fff;border-radius:8px;max-width:100%;height:auto}#meowv-os-refresh{margin-top:18px}.busy-icon{width:14px;height:14px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:spin .7s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}.workspace-toolbar{display:flex;align-items:center;gap:8px}.step{display:none}.desktop-status{margin-top:12px}.panel .actions:not(.search-row){margin-top:10px}.module-group{display:grid;gap:14px}.module-group>.panel{margin:0}.section-space{margin-top:18px}@media(max-width:820px){.stat-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:620px){.stat-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.stat{padding:12px}.stat dd{font-size:21px}.form-row{grid-template-columns:1fr}.gate-panel{padding:24px}.device-row{align-items:flex-start;flex-direction:column}.device-state{flex-shrink:1}.workspace-toolbar .global-status{display:none}}

                                 """ + CatalogSetupPanel.Styles + """
                                                                  </style>
                                                                  </head>
                                                                  <body>
                                                                  <header class="topbar"><div class="brand"><span class="brand-name">Meowv API</span></div><nav class="topnav" aria-label="站点导航"><a id="setup-link" href="/setup" aria-current="page">服务管理</a><a id="docs-link" href="/docs">接口目录</a></nav><div class="topbar-meta"><button id="theme-toggle" class="theme-toggle" type="button" aria-label="切换主题" title="切换主题"><svg class="theme-sun" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><svg class="theme-moon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5Z"/></svg></button></div></header>
                                                                  <div class="shell">
                                                                    <aside class="sidebar" aria-label="管理导航">
                                                                      <p class="side-head">服务管理</p>
                                                                      <nav class="side-nav" aria-label="配置分区">
                                                                        <a class="nav-item" href="#panel-users">用户账户</a>
                                                                        <a class="nav-item" href="#panel-chat">聊天管理</a>
                                                                        <a class="nav-item" href="#panel-camera">摄像头</a>
                                                                        <a class="nav-item" href="#panel-music">音乐服务</a>
                                                                        <a class="nav-item" href="#panel-qq">音乐会员</a>
                                                                        <a class="nav-item" href="#panel-meowv-os">MeowvOS</a>
                                                                        <a class="nav-item" href="#panel-catalog">预设收藏夹</a>
                                                                      </nav>
                                                                      <div class="desktop-status"><span id="overall-status" class="global-status" role="status">等待验证</span></div>
                                                                      <div id="step-auth" class="step" aria-hidden="true"><span class="step-number"></span></div><div id="step-camera" class="step" aria-hidden="true"><span class="step-number"></span></div>
                                                                    </aside>
                                                                    <main class="main">
                                                                      <div id="message" class="notice" role="status" aria-live="polite" hidden></div>
                                                                      <section id="gate" class="panel gate-panel" aria-labelledby="gate-title">
                                                                        <span class="gate-icon" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg></span>
                                                                        <h1 id="gate-title">管理验证</h1>
                                                                        <form id="auth-form" class="form-stack">
                                                                          <label for="token">管理密钥<input id="token" type="password" autocomplete="off" placeholder="输入管理密钥" required /></label>
                                                                          <button id="continue" class="primary" type="submit">进入管理</button>
                                                                        </form>
                                                                      </section>
                                                                      <div id="workspace" hidden>
                                                                        <div class="page-head"><h1 id="workspace-title">用户账户</h1><div class="workspace-toolbar"><button id="exit" class="secondary" data-private type="button">退出管理</button></div></div>
                                                                        <section id="panel-users" class="panel" aria-labelledby="users-title">
                                                                          <div class="panel-head"><h2 id="users-title">账户统计</h2><span id="users-status" class="pill" role="status">待读取</span></div>
                                                                          <p id="users-description" class="status-note" aria-live="polite">正在读取统计…</p>
                                                                          <dl id="identity-stats" class="stat-grid" hidden></dl>
                                                                          <div class="divider"></div>
                                                                          <div class="list-head"><strong>账户与授权</strong><span>音乐会员 · 摄像头</span></div>
                                                                          <form id="user-search" class="search-row" role="search"><input id="user-query" type="search" autocomplete="off" aria-label="搜索账户" placeholder="搜索邮箱或昵称"/><button id="users-refresh" class="secondary" data-private type="submit">查询</button></form>
                                                                          <div id="user-list" class="device-list"></div>
                                                                          <div class="actions"><button id="users-more" class="secondary" data-private type="button" hidden>加载更多</button></div>
                                                                        </section>
                                                                        <section id="panel-chat" class="panel" aria-labelledby="chat-title" hidden>
                                                                          <div class="panel-head"><h2 id="chat-title">公共聊天消息</h2></div>
                                                                          <p class="status-note">点击聊天中的消息时间复制编号。标记删除后仍可恢复，永久清除无法撤销。</p>
                                                                          <form id="chat-form" class="form-stack">
                                                                            <label for="chat-id">消息编号<input id="chat-id" inputmode="numeric" autocomplete="off" pattern="[1-9][0-9]{0,18}" maxlength="19" data-private required /></label>
                                                                            <div class="actions">
                                                                              <button type="submit" class="secondary" value="delete" data-private>标记删除</button>
                                                                              <button type="submit" class="secondary" value="restore" data-private>恢复消息</button>
                                                                              <button type="submit" class="text-button" value="purge" data-private>永久清除</button>
                                                                            </div>
                                                                          </form>
                                                                          <p id="chat-status" class="status-note" role="status"></p>
                                                                        </section>
                                                                        <section id="panel-camera" class="panel" aria-labelledby="camera-title" hidden>
                                                                          <div class="panel-head"><h2 id="camera-title">小米账号</h2><span id="camera-status" class="pill" role="status">待检查</span></div>
                                                                          <p id="camera-description" class="status-note" aria-live="polite">检查中…</p>
                                                                          <div id="camera-saved" class="saved-state" hidden><span aria-hidden="true">✓</span><strong>云会话已保存</strong></div>
                                                                          <form id="login-form" class="form-stack" hidden>
                                                                            <div class="form-row"><label for="username">小米账号<input id="username" name="username" autocomplete="username" placeholder="手机号或邮箱" required /></label><label for="password">账号密码<input id="password" name="password" type="password" autocomplete="current-password" required /></label></div>
                                                                            <label for="region">设备所在区域<select id="region" name="region"><option value="cn">中国大陆</option><option value="de">欧洲</option><option value="us">美国</option><option value="sg">新加坡</option><option value="ru">俄罗斯</option><option value="i2">印度</option></select></label>
                                                                            <div><button class="primary" data-private type="submit">登录并保存</button></div><p class="hint">仅保存云会话，不保存密码。</p>
                                                                          </form>
                                                                          <form id="verify-form" hidden><p id="verification-hint" class="verification-hint"></p><label for="verification-code">验证码<input id="verification-code" name="code" inputmode="numeric" autocomplete="one-time-code" required /></label><div class="actions"><button class="primary" data-private type="submit">完成验证</button><button id="restart-login" class="text-button" data-private type="button">重新登录</button></div></form>
                                                                          <div class="actions"><button id="retry-camera" class="secondary" data-private type="button" hidden>重新检查</button><button id="reset-session" class="text-button danger" data-private type="button" hidden>切换账号</button></div>
                                                                        </section>
                                                                        <section id="panel-music" class="panel" aria-labelledby="music-title" hidden>
                                                                          <div class="panel-head"><h2 id="music-title">每日榜单</h2></div><p id="charts-status" class="status-note" aria-live="polite">可手动更新榜单快照。</p><button id="charts-refresh" class="primary" data-private type="button">刷新榜单</button>
                                                                        </section>
                                                                        <section id="panel-qq" class="panel" aria-labelledby="qq-title" hidden>
                                                                          <div class="panel-head"><h2 id="qq-title">QQ 音乐账号</h2></div><p id="qq-status" class="status-note" role="status">加载中…</p>
                                                                          <div class="actions"><button id="qq-load" class="secondary" data-private type="button">刷新状态</button><button id="qq-login" class="primary" data-private type="button" hidden>扫码登录</button><button id="qq-cancel" class="text-button" data-private type="button" hidden>取消扫码</button><button id="qq-logout" class="text-button danger" data-private type="button" hidden>退出账号</button></div>
                                                                          <div id="qq-qr-box" class="form-stack" hidden><img id="qq-qr" width="224" height="224" alt="QQ 音乐登录二维码"/><p class="hint">使用 QQ 音乐扫码并确认。</p></div>
                                                                        </section>
                                                                  """ + CatalogSetupPanel.Html + """
                                                                                                       <section id="panel-meowv-os" class="panel" aria-labelledby="meowv-os-title" hidden>
                                                                                                         <div class="panel-head"><h2 id="meowv-os-title">桌面数据</h2><span id="meowv-os-status" class="pill" role="status">待检查</span></div><p id="meowv-os-description" class="status-note" aria-live="polite">检查中…</p><dl id="meowv-os-stats" class="stat-grid" hidden></dl><button id="meowv-os-refresh" class="secondary" data-private type="button" hidden>刷新统计</button>
                                                                                                       </section>
                                                                                                     </div>
                                                                                                   </main>
                                                                                                 </div>
                                                                                                 <script>
                                                                                                 const $ = (id) => document.getElementById(id);
                                                                                                 const apiRoot = location.pathname.replace(/\/setup\/?$/, "");
                                                                                                 $("docs-link").href = apiRoot + "/docs";
                                                                                                 $("setup-link").href = apiRoot + "/setup";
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
                                                                                                 const panels = { "panel-chat": "聊天管理", "panel-users": "用户账户", "panel-camera": "摄像头", "panel-music": "音乐服务", "panel-qq": "音乐会员", "panel-meowv-os": "MeowvOS", "panel-catalog": "预设收藏夹" };
                                                                                                 const selectPanel = () => {
                                                                                                   const requested = location.hash.slice(1);
                                                                                                   const id = Object.hasOwn(panels, requested) ? requested : "panel-users";
                                                                                                   for (const key of Object.keys(panels)) $(key).hidden = key !== id;
                                                                                                   for (const link of document.querySelectorAll(".side-nav .nav-item")) {
                                                                                                     const active = link.hash === "#" + id;
                                                                                                     link.classList.toggle("active", active);
                                                                                                     if (active) link.setAttribute("aria-current", "true");
                                                                                                     else link.removeAttribute("aria-current");
                                                                                                   }
                                                                                                   $("workspace-title").textContent = panels[id];
                                                                                                   if (authenticated && id === "panel-catalog") catalog.load();
                                                                                                 };
                                                                                                 window.addEventListener("hashchange", () => { selectPanel(); window.scrollTo(0, 0); });
                                                                                                 let managementEpoch = 0;
                                                                                                 let managementToken = "", authenticated = false, busy = false, cameraState = "pending", attemptId = "";
                                                                                                 const savedTokenKey = "meowv.setup.bootstrapToken";
                                                                                                 const readSavedToken = () => { try { return globalThis.localStorage?.getItem(savedTokenKey) || ""; } catch { return ""; } };
                                                                                                 const saveToken = (value) => { try { globalThis.localStorage?.setItem(savedTokenKey, value); } catch {} };
                                                                                                 const clearSavedToken = () => { try { globalThis.localStorage?.removeItem(savedTokenKey); } catch {} };
                                                                                                 const notify = (text, kind = "info") => {
                                                                                                   const node = $("message");
                                                                                                   node.textContent = text;
                                                                                                   node.dataset.kind = kind;
                                                                                                   node.hidden = !text;
                                                                                                 };
                                                                                                 const step = (id, state) => {
                                                                                                   const node = $(id);
                                                                                                   node.dataset.state = state;
                                                                                                   node.querySelector(".step-number").textContent = state === "done" ? "✓" : id === "step-auth" ? "1" : "2";
                                                                                                 };
                                                                                                 const badge = (id, text, state = "") => {
                                                                                                   const node = $(id);
                                                                                                   node.textContent = text;
                                                                                                   node.dataset.state = state;
                                                                                                 };
                                                                                                 const updateOverall = () => {
                                                                                                   if (!authenticated) { badge("overall-status", "等待验证"); return; }
                                                                                                   if (cameraState === "saved" || cameraState === "disabled") {
                                                                                                     badge("overall-status", "系统已就绪", "done");
                                                                                                   } else {
                                                                                                     badge("overall-status", cameraState === "unavailable" ? "摄像头待修复" : "摄像头待配置", "warning");
                                                                                                   }
                                                                                                 };
                                                                                                 const setBusy = (value) => {
                                                                                                   busy = value;
                                                                                                   $("continue").disabled = value;
                                                                                                   document.querySelectorAll("[data-private]").forEach(node => node.disabled = value || !authenticated);
                                                                                                   $("continue").innerHTML = value ? '<span class="busy-icon" aria-hidden="true"></span> 正在处理…' : '进入管理';
                                                                                                 };
                                                                                                 let qqTimer = 0, qqImage = "", qqImageFor = "", qqAttempt = "";
                                                                                                 const clearQQImage = () => {
                                                                                                   if (qqImage) { URL.revokeObjectURL(qqImage); $("qq-qr").removeAttribute("src"); }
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
                                                                                                   $("users-description").textContent = "正在读取统计…";
                                                                                                   badge("users-status", "待读取");
                                                                                                 };
                                                                                                 const resetQQ = () => {
                                                                                                   if (qqTimer) clearTimeout(qqTimer);
                                                                                                   qqTimer = 0;
                                                                                                   clearQQImage();
                                                                                                   qqAttempt = "";
                                                                                                   $("qq-login").hidden = true;
                                                                                                   $("qq-cancel").hidden = true;
                                                                                                   $("qq-logout").hidden = true;
                                                                                                   $("qq-status").textContent = "待读取";
                                                                                                 };
                                                                                                 const showGate = () => {
                                                                                                   catalog.reset();
                                                                                                   $("chat-form").reset();
                                                                                                   $("chat-status").textContent = "";
                                                                                                   document.body.classList.remove("authenticated");
                                                                                                   $("workspace").hidden = true;
                                                                                                   $("gate").hidden = false;
                                                                                                 };
                                                                                                 const request = async (path, init = {}, image = false) => {
                                                                                                   const epoch = managementEpoch;
                                                                                                   if (!managementToken) throw new Error("管理会话已结束，请重新验证。");
                                                                                                   let response;
                                                                                                   try {
                                                                                                     response = await fetch(apiRoot + path, { ...init, cache: "no-store", headers: { "X-Api-Bootstrap-Token": managementToken, ...(init.headers || {}) } });
                                                                                                   } catch { throw new Error("无法连接服务，请检查网络后重试。"); }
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
                                                                                                       resetMeowvOS();
                                                                                                       showGate();
                                                                                                       step("step-auth", "current");
                                                                                                       updateOverall();
                                                                                                       setBusy(false);
                                                                                                       notify("管理密钥无效或已变更，请重新验证。", "error");
                                                                                                       throw new Error("管理密钥无效或已变更，请重新验证。");
                                                                                                     }
                                                                                                     if (path.startsWith("/api/v1/chat/") && response.status === 404) throw new Error("消息不存在或无法执行此操作。");
                                                                                                     if (path.startsWith("/api/v1/chat/") && response.status === 503) throw new Error("聊天服务暂不可用。");
                                                                                                     if (response.status === 429) throw new Error("操作过于频繁，请稍后重试。");
                                                                                                     throw new Error(data?.title || (path.startsWith("/api/v1/music/") ? "音乐凭据管理不可用，请检查模块配置。" : "") || (response.status === 503 ? "摄像头模块尚未就绪，请检查服务配置与 FFmpeg 后重启服务。" : "操作失败，请稍后重试。"));
                                                                                                   }
                                                                                                   if (!data) throw new Error("服务返回了无法识别的响应，请稍后重试。");
                                                                                                   return data;
                                                                                                 };
                                                                                                 const run = async (action) => {
                                                                                                   if (busy) return;
                                                                                                   setBusy(true);
                                                                                                   notify("");
                                                                                                   let epoch = managementEpoch;
                                                                                                   try { const work = action(); epoch = managementEpoch; await work; }
                                                                                                   catch (error) { if (epoch === managementEpoch) notify(error.message || "操作失败，请重试。", "error"); }
                                                                                                   finally { if (epoch === managementEpoch) setBusy(false); }
                                                                                                 };
                                                                                                 const showCamera = (state, text) => {
                                                                                                   cameraState = state;
                                                                                                   attemptId = "";
                                                                                                   $("verification-code").value = "";
                                                                                                   $("login-form").hidden = state !== "login";
                                                                                                   $("verify-form").hidden = true;
                                                                                                   $("camera-saved").hidden = state !== "saved";
                                                                                                   $("reset-session").hidden = state !== "saved";
                                                                                                   $("retry-camera").hidden = state !== "unavailable" && state !== "disabled";
                                                                                                   $("camera-description").textContent = text;
                                                                                                   $("camera-description").hidden = state === "saved" || !text;
                                                                                                   badge("camera-status", { login: "待登录", saved: "已配置", disabled: "未启用", unavailable: "暂不可用", pending: "检查中" }[state], state === "saved" ? "done" : state === "unavailable" ? "warning" : "");
                                                                                                   step("step-camera", state === "saved" || state === "disabled" ? "done" : state === "unavailable" ? "warning" : "current");
                                                                                                   updateOverall();
                                                                                                 };
                                                                                                 const loadCamera = async () => {
                                                                                                   showCamera("pending", "正在检查模块和登录状态…");
                                                                                                   try {
                                                                                                     const modules = await request("/api/v1/system/modules");
                                                                                                     if (!Array.isArray(modules)) throw new Error("无法读取模块信息，请重试。");
                                                                                                     if (!modules.some(module => module.name === "camera" && module.status !== "disabled")) {
                                                                                                       showCamera("disabled", "启用摄像头模块并重启服务后可继续配置。"); return;
                                                                                                     }
                                                                                                     const health = await request("/api/v1/camera/health");
                                                                                                     if (health.status !== "ready") throw new Error("摄像头模块尚未就绪，请检查服务配置与 FFmpeg 后重启服务。");
                                                                                                     const session = await request("/api/v1/camera/admin/session");
                                                                                                     if (session.status === "completed") showCamera("saved", "");
                                                                                                     else if (session.status === "login_required") showCamera("login", "");
                                                                                                     else throw new Error("无法识别摄像头登录状态，请重新检查。");
                                                                                                   } catch (error) { showCamera("unavailable", error.message); if (!authenticated) throw error; }
                                                                                                 };
                                                                                                 const completeLogin = (data) => {
                                                                                                   $("password").value = "";
                                                                                                   if (data.status === "verification_required" && data.attemptId) {
                                                                                                     attemptId = data.attemptId;
                                                                                                     cameraState = "verification";
                                                                                                     $("login-form").hidden = true;
                                                                                                     $("verify-form").hidden = false;
                                                                                                     $("camera-description").hidden = true;
                                                                                                     $("verification-hint").textContent = "请输入发送到 " + (data.verificationDestination || "已绑定账号") + " 的" + (data.verificationKind || "验证码") + "。";
                                                                                                     badge("camera-status", "待验证", "warning");
                                                                                                     $("verification-code").focus();
                                                                                                   } else if (data.status === "completed") {
                                                                                                     showCamera("saved", "");
                                                                                                     $("login-form").reset();
                                                                                                     notify("云会话已保存。", "success");
                                                                                                   } else throw new Error("无法识别登录结果，请重新登录。");
                                                                                                 };
                                                                                                 const startSession = async (token) => {
                                                                                                   managementEpoch++;
                                                                                                   managementToken = token.trim();
                                                                                                   if (!managementToken) return;
                                                                                                   await request("/api/v1/setup/session");
                                                                                                   authenticated = true;
                                                                                                   saveToken(managementToken);
                                                                                                   $("token").value = "";
                                                                                                   $("gate").hidden = true;
                                                                                                   $("workspace").hidden = false;
                                                                                                   document.body.classList.add("authenticated");
                                                                                                   selectPanel();
                                                                                                   step("step-auth", "done");
                                                                                                   await loadCamera();
                                                                                                   resetUsers();
                                                                                                   loadUsers(true).catch(error => { $("users-description").textContent = error.message; badge("users-status", "暂不可用", "warning"); });
                                                                                                   loadQQ().catch(error => { $("qq-status").textContent = error.message; });
                                                                                                   loadMeowvOS().catch(error => { badge("meowv-os-status", "暂不可用", "warning"); $("meowv-os-description").textContent = error.message; });
                                                                                                 };
                                                                                                 $("chat-form").onsubmit = event => {
                                                                                                   event.preventDefault();
                                                                                                   const id = $("chat-id").value.trim();
                                                                                                   const op = event.submitter?.value;
                                                                                                   if (!authenticated || busy || !["delete", "restore", "purge"].includes(op)) return;
                                                                                                   $("chat-status").textContent = "";
                                                                                                   if (!/^[1-9][0-9]{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n) {
                                                                                                     $("chat-status").textContent = "请填写有效的消息编号。";
                                                                                                     return;
                                                                                                   }
                                                                                                   const label = event.submitter.textContent.trim();
                                                                                                   if (op === "purge") {
                                                                                                     if (prompt("永久清除消息 " + id + " 后无法恢复。请重新输入该消息编号以确认。") !== id) return;
                                                                                                   } else if (!confirm("确定对消息 " + id + " 执行“" + label + "”吗？")) return;
                                                                                                   run(async () => {
                                                                                                     const suffix = op === "restore" ? "/restore" : op === "purge" ? "?permanent=true" : "";
                                                                                                     await request("/api/v1/chat/admin/messages/" + id + suffix, {
                                                                                                       method: op === "restore" ? "POST" : "DELETE", headers: { "X-Chat-Request": "1" }, redirect: "error"
                                                                                                     });
                                                                                                     $("chat-status").textContent = "消息 " + id + " 已完成“" + label + "”。";
                                                                                                     $("chat-form").reset();
                                                                                                   });
                                                                                                 };
                                                                                                 $("auth-form").onsubmit = event => { event.preventDefault(); run(() => startSession($("token").value)); };
                                                                                                 $("retry-camera").onclick = () => run(loadCamera);
                                                                                                 $("login-form").onsubmit = event => {
                                                                                                   event.preventDefault();
                                                                                                   run(async () => {
                                                                                                     try {
                                                                                                       const input = { username: $("username").value.trim(), password: $("password").value, region: $("region").value };
                                                                                                       if (!input.username || !input.password) throw new Error("请输入小米账号和密码。");
                                                                                                       const data = await request("/api/v1/camera/admin/session/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
                                                                                                       completeLogin(data);
                                                                                                     } finally { $("password").value = ""; }
                                                                                                   });
                                                                                                 };
                                                                                                 $("verify-form").onsubmit = event => {
                                                                                                   event.preventDefault();
                                                                                                   run(async () => {
                                                                                                     if (!attemptId) { showCamera("login", "验证已失效，请重新登录。"); return; }
                                                                                                     try {
                                                                                                       const data = await request("/api/v1/camera/admin/session/" + encodeURIComponent(attemptId) + "/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: $("verification-code").value.trim() }) });
                                                                                                       completeLogin(data);
                                                                                                     } finally { $("verification-code").value = ""; }
                                                                                                   });
                                                                                                 };
                                                                                                 $("restart-login").onclick = () => { showCamera("login", ""); notify(""); $("username").focus(); };
                                                                                                 $("reset-session").onclick = () => {
                                                                                                   if (!confirm("重新登录将清除当前小米云会话并停止现有播放，确定继续？")) return;
                                                                                                   run(async () => {
                                                                                                     await request("/api/v1/camera/admin/session", { method: "DELETE" });
                                                                                                     $("login-form").reset();
                                                                                                     showCamera("login", "已清除云会话，请重新登录。");
                                                                                                     $("username").focus();
                                                                                                   });
                                                                                                 };
                                                                                                 const qqRoot = "/api/v1/music/admin/qq";
                                                                                                 $("charts-refresh").onclick = () => run(async () => {
                                                                                                   const page = await request("/api/v1/music/admin/charts/refresh", { method: "POST" });
                                                                                                   const period = page?.period || "";
                                                                                                   const count = Array.isArray(page?.items) ? page.items.length : 0;
                                                                                                   const partial = page?.partial ? "（部分来源失败）" : "";
                                                                                                   $("charts-status").textContent = "已刷新" + (period ? " " + period : "") + " 的每日榜单" + (count ? "，共 " + count + " 首" : "") + partial + "。";
                                                                                                   notify("每日榜单已刷新。", "success");
                                                                                                 });
                                                                                                 const loadQQ = async () => {
                                                                                                   if (qqTimer) clearTimeout(qqTimer);
                                                                                                   qqTimer = 0;
                                                                                                   const epoch = managementEpoch;
                                                                                                   const data = await request(qqRoot + "/session");
                                                                                                   if (epoch !== managementEpoch) return;
                                                                                                   if (!data) throw new Error("QQ 音乐状态无效。");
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
                                                                                                     } catch (error) { if (epoch === managementEpoch && qqAttempt === requested) $("qq-status").textContent = error.message; }
                                                                                                   }
                                                                                                   if (active && epoch === managementEpoch) qqTimer = setTimeout(() => loadQQ().catch(error => { if (epoch === managementEpoch) $("qq-status").textContent = error.message; }), 2500);
                                                                                                 };
                                                                                                 $("qq-load").onclick = () => run(loadQQ);
                                                                                                 $("qq-login").onclick = () => run(async () => { await request(qqRoot + "/login", { method: "POST" }); await loadQQ(); });
                                                                                                 $("qq-cancel").onclick = () => run(async () => {
                                                                                                   if (qqTimer) clearTimeout(qqTimer);
                                                                                                   if (qqAttempt) await request(qqRoot + "/login/" + encodeURIComponent(qqAttempt), { method: "DELETE" });
                                                                                                   await loadQQ();
                                                                                                 });
                                                                                                 $("qq-logout").onclick = () => run(async () => {
                                                                                                   if (!confirm("确定退出 QQ 音乐？已授权用户将失去会员歌曲播放能力。")) return;
                                                                                                   if (qqTimer) clearTimeout(qqTimer);
                                                                                                   await request(qqRoot + "/session", { method: "DELETE" });
                                                                                                   await loadQQ();
                                                                                                 });
                                                                                                 const identityRoot = "/api/v1/identity/admin";
                                                                                                 const cameraUsersRoot = "/api/v1/camera/admin/users";
                                                                                                 let userCursor = "";
                                                                                                 let musicVip = new Set();
                                                                                                 let cameraGrants = new Set();
                                                                                                 const soft = async path => {
                                                                                                   try { return await request(path); }
                                                                                                   catch (error) { if (error.message === "管理会话已结束，请重新验证。") throw error; return null; }
                                                                                                 };
                                                                                                 const bytesPerMb = 1024 * 1024;
                                                                                                 const appendStat = (target, label, value, toMb = false) => {
                                                                                                   const box = document.createElement("div");
                                                                                                   box.className = "stat";
                                                                                                   const dt = document.createElement("dt");
                                                                                                   dt.textContent = label;
                                                                                                   const dd = document.createElement("dd");
                                                                                                   const number = Number(value);
                                                                                                   dd.textContent = value == null || !Number.isFinite(number) ? "—"
                                                                                                     : (toMb ? (number / bytesPerMb).toLocaleString("zh-CN", { maximumFractionDigits: 2 }) : number.toLocaleString("zh-CN"));
                                                                                                   box.append(dt, dd);
                                                                                                   target.append(box);
                                                                                                 };
                                                                                                 const renderIdentityStats = stats => {
                                                                                                   const target = $("identity-stats");
                                                                                                   target.replaceChildren();
                                                                                                   if (!stats) { target.hidden = true; $("users-description").textContent = "统计暂不可用"; return; }
                                                                                                   const fields = [
                                                                                                     ["users", "账户数"], ["customAvatars", "自定义头像"], ["sessions", "会话总数"], ["activeSessions", "有效会话"],
                                                                                                     ["expiredSessions", "过期会话"], ["revokedSessions", "撤销会话"], ["codesSent", "验证码发送成功"], ["codesFailed", "验证码发送失败"],
                                                                                                     ["codesPending", "待验证"], ["codesConsumed", "已使用"], ["codesExpired", "已过期"], ["databaseBytes", "共享数据库（MB）", true],
                                                                                                   ];
                                                                                                   for (const [key, label, toMb] of fields) appendStat(target, label, stats[key], toMb);
                                                                                                   $("users-description").textContent = "验证码统计范围：最近 " + stats.challengeRetentionHours + " 小时";
                                                                                                   target.hidden = false;
                                                                                                 };
                                                                                                 const renderUserRow = user => {
                                                                                                   const row = document.createElement("div"); row.className = "device-row";
                                                                                                   const name = document.createElement("span"); name.className = "device-name";
                                                                                                   name.textContent = user.email + (user.displayName ? "（" + user.displayName + "）" : "");
                                                                                                   const actions = document.createElement("span"); actions.className = "device-state";
                                                                                                   const music = document.createElement("button"); music.type = "button"; music.className = "text-button";
                                                                                                   music.dataset.action = musicVip.has(user.id) ? "music-revoke" : "music-grant"; music.dataset.user = user.id;
                                                                                                   music.textContent = musicVip.has(user.id) ? "撤销会员" : "授予会员";
                                                                                                   if (musicVip.has(user.id)) music.classList.add("danger");
                                                                                                   const camera = document.createElement("button"); camera.type = "button"; camera.className = "text-button";
                                                                                                   camera.dataset.action = cameraGrants.has(user.id) ? "camera-revoke" : "camera-grant"; camera.dataset.user = user.id;
                                                                                                   camera.textContent = cameraGrants.has(user.id) ? "撤销摄像头" : "授予摄像头";
                                                                                                   if (cameraGrants.has(user.id)) camera.classList.add("danger");
                                                                                                   actions.append(music, camera); row.append(name, actions); return row;
                                                                                                 };
                                                                                                 const loadUsers = async reset => {
                                                                                                   const epoch = managementEpoch;
                                                                                                   if (reset) { userCursor = ""; $("user-list").replaceChildren(); }
                                                                                                   const query = new URLSearchParams({ limit: "20" });
                                                                                                   const text = $("user-query").value.trim();
                                                                                                   if (text) query.set("q", text);
                                                                                                   if (userCursor) query.set("cursor", userCursor);
                                                                                                   const [page, stats, music, camera] = await Promise.all([request(identityRoot + "/users?" + query), soft(identityRoot + "/stats"), soft(qqRoot + "/session"), soft(cameraUsersRoot)]);
                                                                                                   if (epoch !== managementEpoch) return;
                                                                                                   musicVip = new Set(Array.isArray(music?.users) ? music.users : []);
                                                                                                   cameraGrants = new Set(Array.isArray(camera?.items) ? camera.items.map(item => item.userId) : []);
                                                                                                   renderIdentityStats(stats);
                                                                                                   const items = Array.isArray(page?.items) ? page.items : [];
                                                                                                   for (const user of items) $("user-list").append(renderUserRow(user));
                                                                                                   if (!items.length && !userCursor) {
                                                                                                     const empty = document.createElement("p"); empty.className = "hint"; empty.textContent = "没有匹配的账户"; $("user-list").append(empty);
                                                                                                   }
                                                                                                   userCursor = page?.nextCursor || "";
                                                                                                   $("users-more").hidden = !userCursor;
                                                                                                   badge("users-status", "已读取", "done");
                                                                                                 };
                                                                                                 $("user-search").onsubmit = event => { event.preventDefault(); run(() => loadUsers(true)); };
                                                                                                 $("users-more").onclick = () => run(() => loadUsers(false));
                                                                                                 $("user-list").onclick = event => {
                                                                                                   const button = event.target.closest("button[data-action]");
                                                                                                   if (!button) return;
                                                                                                   const id = button.dataset.user;
                                                                                                   const action = button.dataset.action;
                                                                                                   run(async () => {
                                                                                                     if (action === "music-grant" || action === "music-revoke") await request(qqRoot + "/users/" + encodeURIComponent(id), { method: action === "music-grant" ? "PUT" : "DELETE" });
                                                                                                     else await request(cameraUsersRoot + "/" + encodeURIComponent(id), { method: action === "camera-grant" ? "PUT" : "DELETE" });
                                                                                                     notify(action.endsWith("revoke") ? "已撤销授权。" : "已授予授权。", "success");
                                                                                                     await loadUsers(true);
                                                                                                   });
                                                                                                 };
                                                                                                 const resetMeowvOS = () => {
                                                                                                   $("meowv-os-stats").replaceChildren();
                                                                                                   $("meowv-os-stats").hidden = true;
                                                                                                   $("meowv-os-refresh").hidden = true;
                                                                                                   $("meowv-os-description").textContent = "正在读取统计…";
                                                                                                   $("meowv-os-description").hidden = false;
                                                                                                   badge("meowv-os-status", "待检查");
                                                                                                 };
                                                                                                 const loadMeowvOS = async () => {
                                                                                                   const epoch = managementEpoch;
                                                                                                   resetMeowvOS();
                                                                                                   try {
                                                                                                     const modules = await request("/api/v1/system/modules");
                                                                                                     if (epoch !== managementEpoch) return;
                                                                                                     if (!Array.isArray(modules) || !modules.some(module => module.name === "os" && module.status !== "disabled")) {
                                                                                                       badge("meowv-os-status", "未启用", "warning"); $("meowv-os-description").textContent = "桌面模块未启用。"; return;
                                                                                                     }
                                                                                                     const stats = await request("/api/v1/os/setup/stats", { method: "GET" });
                                                                                                     if (epoch !== managementEpoch) return;
                                                                                                     for (const [key, label, toMb] of [["layouts", "云布局数"], ["layoutItems", "布局项目数"], ["preferences", "已保存偏好"], ["databaseBytes", "共享数据库（MB）", true]]) appendStat($("meowv-os-stats"), label, stats[key], toMb);
                                                                                                     $("meowv-os-description").hidden = true;
                                                                                                     $("meowv-os-stats").hidden = false;
                                                                                                     badge("meowv-os-status", "已读取", "done");
                                                                                                   } catch (error) {
                                                                                                     if (epoch !== managementEpoch) return;
                                                                                                     $("meowv-os-description").hidden = false;
                                                                                                     $("meowv-os-description").textContent = error.message;
                                                                                                     badge("meowv-os-status", "暂不可用", "warning");
                                                                                                   } finally { if (epoch === managementEpoch && authenticated) $("meowv-os-refresh").hidden = false; }
                                                                                                 };
                                                                                                 $("meowv-os-refresh").onclick = () => run(loadMeowvOS);
                                                                                                 """ + CatalogSetupPanel.Script + """
                                                                                                                                  $("exit").onclick = () => {
                                                                                                                                    managementEpoch++;
                                                                                                                                    clearSavedToken(); resetQQ(); resetUsers(); resetMeowvOS();
                                                                                                                                    managementToken = ""; authenticated = false; attemptId = ""; cameraState = "pending";
                                                                                                                                    $("auth-form").reset(); $("login-form").reset(); $("verify-form").reset();
                                                                                                                                    showGate(); step("step-auth", "current"); step("step-camera", ""); notify(""); setBusy(false); updateOverall(); $("token").focus();
                                                                                                                                  };
                                                                                                                                  setBusy(false);
                                                                                                                                  selectPanel();
                                                                                                                                  const savedToken = readSavedToken();
                                                                                                                                  if (savedToken) run(() => startSession(savedToken));

                                                                                                                                  </script>
                                                                                                                                  </body>
                                                                                                                                  </html>
                                                                                                                                  """;
}