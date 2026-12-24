namespace Meowv.Api.Host.System.Setup;

internal static class CatalogSetupPanel
{
    internal const string Html = """
                                 <section id="panel-catalog" class="panel" aria-labelledby="catalog-title" hidden>
                                   <div class="panel-head"><h2 id="catalog-title">预设收藏夹</h2><button id="catalog-refresh" class="secondary" data-private>刷新</button></div>
                                   <p class="status-note" id="catalog-summary" role="status"></p>
                                   <div id="catalog-content" hidden>
                                     <div class="form-row">
                                       <label>分类<select id="catalog-filter" data-private></select></label>
                                       <label>搜索网站<input id="catalog-search" type="search" placeholder="标题、网址或描述" data-private></label>
                                     </div>
                                     <div class="actions">
                                       <button id="catalog-add-site" class="primary" data-private>新增网站</button>
                                       <button id="catalog-add-category" class="secondary" data-private>新增分类</button>
                                       <button id="catalog-edit-category" class="secondary" data-private>编辑分类</button>
                                       <button id="catalog-delete-category" class="text-button danger" data-private>删除空分类</button>
                                     </div>
                                     <p class="status-note" id="catalog-count" aria-live="polite"></p>
                                     <div id="catalog-list"></div>
                                     <div class="actions">
                                       <button id="catalog-prev" class="secondary" data-private>上一页</button>
                                       <span id="catalog-page"></span>
                                       <button id="catalog-next" class="secondary" data-private>下一页</button>
                                     </div>
                                   </div>
                                   <dialog id="catalog-editor" aria-labelledby="catalog-heading">
                                     <form id="catalog-form" class="form-stack">
                                       <h2 id="catalog-heading"></h2>
                                       <label>名称<input name="title" required maxlength="256"></label>
                                       <fieldset id="catalog-site-fields" class="form-stack">
                                         <label>所属分类<select name="categoryId" required></select></label>
                                         <label>网站地址<input name="url" type="url" placeholder="https://" required maxlength="4096"></label>
                                         <label>描述<input name="description" maxlength="4096"></label>
                                       </fieldset>
                                       <label><span id="catalog-icon-label"></span><input name="icon"></label>
                                       <label>排序值（越小越靠前）<input name="sortOrder" type="number" min="-2147483648" max="2147483647" required></label>
                                       <div id="catalog-error" role="alert" class="danger" hidden></div>
                                       <div class="actions"><button class="primary" data-private>保存</button><button type="button" class="secondary" id="catalog-cancel" data-private>取消</button></div>
                                     </form>
                                   </dialog>
                                 </section>
                                 """;

    internal const string Styles = """
                                   #catalog-editor{width:min(480px,94vw);padding:24px;border:1px solid var(--line);border-radius:16px;background:var(--surface);color:var(--text);box-shadow:var(--shadow)}
                                   #catalog-editor::backdrop{background:rgba(10,18,33,.45)}
                                   #catalog-site-fields{margin:0;padding:0;border:0;min-width:0}
                                   #panel-catalog label{display:grid;gap:6px;min-width:0}
                                   #catalog-list .actions{margin:0;flex-shrink:0}
                                   #catalog-list .catalog-info{min-width:0;overflow-wrap:anywhere}
                                   #catalog-list small{display:block;color:var(--muted)}
                                   #catalog-list .device-row{min-width:0}
                                   #panel-catalog .danger{color:var(--danger)}
                                   """;

    internal const string Script = """
                                   const catalog = (() => {
                                     const root = "/api/v1/os/setup/catalog";
                                     const filter = $("catalog-filter"), search = $("catalog-search"), list = $("catalog-list");
                                     const editor = $("catalog-editor"), form = $("catalog-form"), fields = form.elements;
                                     let snapshot, editing, loading = false, page = 0;
                                     const pageSize = 20;
                                     const selected = () => snapshot.categories.find(c => c.id === filter.value);
                                     const reset = () => {
                                       snapshot = editing = null;
                                       loading = false;
                                       page = 0;
                                       editor.close();
                                       form.reset();
                                       fields.categoryId.replaceChildren();
                                       filter.replaceChildren();
                                       list.replaceChildren();
                                       search.value = "";
                                       $("catalog-content").hidden = true;
                                       $("catalog-summary").textContent = "";
                                     };
                                     const action = (text, callback) => {
                                       const button = document.createElement("button");
                                       button.type = "button";
                                       button.className = "secondary";
                                       button.dataset.private = "";
                                       button.disabled = busy;
                                       button.textContent = text;
                                       button.onclick = callback;
                                       return button;
                                     };
                                     const render = () => {
                                       if (!snapshot) return;
                                       const category = selected(), query = search.value.trim().toLowerCase();
                                       const rows = (category ? [category] : snapshot.categories).flatMap(c => c.sites
                                         .filter(s => !query || [s.title, s.url, s.description].some(v => v?.toLowerCase().includes(query)))
                                         .map(site => ({ site, group: c })));
                                       const pages = Math.max(1, Math.ceil(rows.length / pageSize));
                                       page = Math.max(0, Math.min(page, pages - 1));
                                       $("catalog-edit-category").hidden = !category;
                                       $("catalog-delete-category").hidden = !category || category.sites.length !== 0;
                                       $("catalog-add-site").hidden = !snapshot.categories.length;
                                       $("catalog-count").textContent = rows.length + " 个网站" + (category?.sites.length ? " · 移动或删除全部网站后可删除分类" : "");
                                       $("catalog-page").textContent = (page + 1) + " / " + pages;
                                       $("catalog-prev").hidden = page === 0;
                                       $("catalog-next").hidden = page + 1 >= pages;
                                       list.replaceChildren();
                                       for (const { site, group } of rows.slice(page * pageSize, (page + 1) * pageSize)) {
                                         const row = document.createElement("div"), info = document.createElement("div"), actions = document.createElement("div");
                                         row.className = "device-row";
                                         info.className = "catalog-info";
                                         info.textContent = site.title;
                                         const detail = document.createElement("small");
                                         detail.textContent = group.name + " · " + site.sort_order + " · " + site.url;
                                         info.append(detail);
                                         actions.className = "actions";
                                         actions.append(action("编辑", () => edit("sites", site, group)), action("删除", () => remove("sites", site)));
                                         row.append(info, actions);
                                         list.append(row);
                                       }
                                     };
                                     const load = async () => {
                                       if (loading) return;
                                       const epoch = managementEpoch;
                                       loading = true;
                                       $("catalog-summary").textContent = "正在读取目录…";
                                       $("catalog-content").hidden = true;
                                       try {
                                         const data = await request(root);
                                         if (epoch !== managementEpoch) return;
                                         const previous = filter.value;
                                         snapshot = data;
                                         filter.replaceChildren(new Option("全部分类", ""), ...data.categories.map(c => new Option(c.name + " (" + c.sites.length + ")", c.id)));
                                         filter.value = data.categories.some(c => c.id === previous) ? previous : "";
                                         $("catalog-summary").textContent = data.categories.length + " 个分类 · 修改不会影响用户已添加的桌面项目。";
                                         $("catalog-content").hidden = false;
                                         render();
                                       } catch (error) {
                                         if (epoch === managementEpoch) $("catalog-summary").textContent = "目录读取失败，请刷新重试。" + error.message;
                                       } finally { if (epoch === managementEpoch) loading = false; }
                                     };
                                     const edit = (kind, item, group = selected()) => {
                                       const site = kind === "sites";
                                       editing = { kind, id: item?.id, revision: snapshot.revision };
                                       form.reset();
                                       $("catalog-error").hidden = true;
                                       $("catalog-heading").textContent = (item ? "编辑" : "新增") + (site ? "网站" : "分类");
                                       $("catalog-site-fields").hidden = $("catalog-site-fields").disabled = !site;
                                       fields.categoryId.replaceChildren(...snapshot.categories.map(c => new Option(c.name, c.id)));
                                       if (group) fields.categoryId.value = group.id;
                                       fields.title.value = item?.title ?? item?.name ?? "";
                                       fields.url.value = item?.url ?? "";
                                       fields.description.value = item?.description ?? "";
                                       $("catalog-icon-label").textContent = site ? "图标（留空自动获取）" : "分类图标名称";
                                       fields.icon.required = !site;
                                       fields.icon.maxLength = site ? 8192 : 128;
                                       fields.icon.value = item?.icon ?? (site ? "" : "folder");
                                       const items = site ? (group ?? snapshot.categories[0]).sites : snapshot.categories;
                                       fields.sortOrder.value = item?.sort_order ?? Math.min(2147483647, (items.at(-1)?.sort_order ?? 0) + 1);
                                       editor.showModal();
                                       fields.title.focus();
                                     };
                                     const remove = (kind, item) => {
                                       if (!confirm("确定永久删除「" + (item.title ?? item.name) + "」？此操作无法撤销。")) return;
                                       run(async () => {
                                         const query = new URLSearchParams({ id: item.id, revision: snapshot.revision });
                                         await request(root + "/" + kind + "?" + query, { method: "DELETE" });
                                         notify("已删除。");
                                         await load();
                                       });
                                     };
                                     form.onsubmit = event => {
                                       event.preventDefault();
                                       run(async () => {
                                         const { kind, id, revision } = editing;
                                         const data = { id, revision, icon: fields.icon.value, sortOrder: Number(fields.sortOrder.value) };
                                         if (kind === "sites") Object.assign(data, { title: fields.title.value, categoryId: fields.categoryId.value, url: fields.url.value, description: fields.description.value });
                                         else data.name = fields.title.value;
                                         try {
                                           await request(root + "/" + kind, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
                                         } catch (error) {
                                           if (editor.open) { $("catalog-error").hidden = false; $("catalog-error").textContent = error.message; }
                                           return;
                                         }
                                         editor.close();
                                         notify("已保存。");
                                         await load();
                                       });
                                     };
                                     editor.oncancel = event => { if (busy) event.preventDefault(); };
                                     $("catalog-cancel").onclick = () => editor.close();
                                     $("catalog-add-category").onclick = () => edit("categories");
                                     $("catalog-edit-category").onclick = () => edit("categories", selected());
                                     $("catalog-delete-category").onclick = () => remove("categories", selected());
                                     $("catalog-add-site").onclick = () => edit("sites");
                                     $("catalog-refresh").onclick = () => run(load);
                                     filter.onchange = search.oninput = () => { page = 0; render(); };
                                     $("catalog-prev").onclick = () => { page--; render(); };
                                     $("catalog-next").onclick = () => { page++; render(); };
                                     return { load, reset };
                                   })();
                                   """;
}