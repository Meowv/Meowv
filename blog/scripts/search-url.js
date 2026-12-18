'use strict';

// hexo-generator-search 直接用 config.root 拼接以 "/" 开头的 post.path，
// 当 root 为 "/" 时会生成 "//summary/..." 这样的协议相对链接。
// 在生成器结果上折叠开头的重复斜杠，避免搜索结果跳到错误域名。
const generator = hexo.extend.generator;
const original = generator.get('xml');

function normalizeSearchXml(xml) {
  return String(xml)
    .replace(/(<link href=")\/{2,}/g, '$1/')
    .replace(/(<url>)\/{2,}/g, '$1/');
}

if (typeof original === 'function') {
  generator.register('xml', async function (locals) {
    const result = await original.call(this, locals);

    if (!result) return result;

    if (Array.isArray(result)) {
      return result.map((item) => {
        if (!item || typeof item.data !== 'string') return item;
        return Object.assign({}, item, { data: normalizeSearchXml(item.data) });
      });
    }

    if (typeof result.data === 'string') {
      return Object.assign({}, result, { data: normalizeSearchXml(result.data) });
    }

    return result;
  });
}
