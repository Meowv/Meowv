import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

const api = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(api, 'src');
const textOf = (path) => readFileSync(path, 'utf8');

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory()
      ? ['bin', 'obj', 'data'].includes(entry.name) ? [] : walk(path)
      : [path];
  });
}

const files = walk(src);
const sources = files.filter((path) => path.endsWith('.cs')).map((path) => ({ path, text: textOf(path) }));
const projects = files.filter((path) => path.endsWith('.csproj'));
assert.equal(projects.length, 6, '需要六个生产项目');

for (const path of projects) {
  const name = path.split('/').at(-1).slice(0, -7);
  const project = textOf(path);
  assert.ok(project.includes(`<RootNamespace>${name}</RootNamespace>`), path);
  const references = [...project.matchAll(/<ProjectReference Include="([^"]+)"/g)].map(([, target]) => {
    assert.ok(existsSync(resolve(dirname(path), target)), `${name}: ${target}`);
    return target.split('/').at(-1).slice(0, -7);
  });
  const expected = name === 'Meowv.Api.Infrastructure' ? [] : name === 'Meowv.Api.Host'
    ? ['Meowv.Api.Infrastructure', ...['MeowvOS', 'Music', 'Chat', 'Camera'].map((module) => 'Meowv.Api.' + module)]
    : ['Meowv.Api.Infrastructure'];
  assert.deepEqual(references.sort(), expected.sort(), name);
  for (const [, namespace] of project.matchAll(/<Using Include="([^"]+)"/g)) {
    if (!namespace.startsWith('Meowv.Api.')) continue;
    assert.ok(sources.some(({ text }) => text.includes(`namespace ${namespace};`)), `${name}: 全局导入 ${namespace} 已失效`);
  }
}

const signatures = new Set();
for (const { path, text } of sources) {
  const label = relative(src, path);
  assert.doesNotMatch(text, /\blegacy\b|\bLegacy(?:Prefix|SectionName)\b|HeaderManagementTokenRequired|UsesProblemDetails|Tools:FFmpeg|Modules:XiaomiCamera/, label);
  assert.doesNotMatch(text, /"\/api\/(?:os|chat|music|xiaomi-camera|auth|health|modules|docs)(?:\/|")/, label);
  assert.doesNotMatch(text, /"\/os\/widgets\//, label);
  if (label.startsWith('Meowv.Api.Infrastructure/')) {
    assert.doesNotMatch(text, /Meowv\.Api\.(?:MeowvOS|Music|Chat|Camera|Host)\b/, label);
  }
  const parts = label.split('/');
  if (parts[0] === 'Modules') parts.shift();
  if (!['Program.cs', 'GlobalUsings.cs'].includes(parts.at(-1))) {
    assert.equal(text.match(/^namespace ([\w.]+);/m)?.[1], parts.slice(0, -1).join('.'), label);
  }
  for (const [, method, route] of text.matchAll(/\.Map(Get|Post|Put|Delete|Patch|Hub)(?:<\w+>)?\("([^"]+)"/g)) {
    const prefix = route === '/docs' || route === '/setup' ? '' : '/api/v1';
    const signature = `${method.toUpperCase()} ${prefix}${route}`;
    assert.ok(!signatures.has(signature), `重复路由 ${signature}`);
    signatures.add(signature);
  }
  if (path.endsWith('Page.cs')) {
    for (const [, script] of text.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
      new Script(script, { filename: label });
    }
  }
}

const normalizeSignature = (value) => value.replace(/\{[^}]+\}/g, '{}');
const described = new Set();
const apiDocument = textOf(join(api, 'docs', 'API.md'));
for (const [, route, method] of apiDocument.matchAll(/^\| `([^`\n]+)` \| ([^|]+) \|/gm)) {
  if (!route.startsWith('/')) continue;
  described.add(normalizeSignature(`${method.trim().replace('WebSocket', 'HUB')} ${route}`));
}
assert.deepEqual([...described].sort(), [...signatures].map(normalizeSignature).sort(), 'API 文档与实际路由不同');

for (const module of ['MeowvOS', 'Music', 'Chat', 'Camera']) {
  const directory = `Modules/Meowv.Api.${module}/`;
  const own = sources.filter(({ path }) => relative(src, path).startsWith(directory));
  const jsonTypes = new Set(own.flatMap(({ text }) =>
    [...text.matchAll(/\[JsonSerializable\(typeof\((\w+)\)/g)].map((match) => match[1])));
  for (const { path, text } of own) {
    for (const [, type] of text.matchAll(/\[FromBody\]\s+(\w+)/g)) {
      assert.ok(jsonTypes.has(type), `${relative(src, path)}: 请求体 ${type} 缺少 JSON 源生成声明`);
    }
  }
}

const settings = JSON.parse(textOf(join(src, 'Meowv.Api.Host', 'appsettings.json')));
function configEntries(value, prefix = '') {
  return Object.entries(value).flatMap(([name, item]) => {
    const key = prefix ? `${prefix}:${name}` : name;
    return item !== null && typeof item === 'object' && !Array.isArray(item)
      ? configEntries(item, key)
      : [[key, item]];
  });
}
const defaults = configEntries(settings);
const configDoc = textOf(join(api, 'docs', 'CONFIGURATION.md'));
const documented = [...configDoc.matchAll(/^\| `([^`\n]+)` \| `([^`\n]+)` \|/gm)]
  .map(([, key, value]) => [key, JSON.parse(value)]);
assert.equal(documented.length, defaults.length);
assert.equal(new Set(documented.map(([key]) => key)).size, documented.length);
assert.deepEqual(Object.fromEntries(documented), Object.fromEntries(defaults));
for (const file of files.filter((path) => path.endsWith('.csproj'))) {
  assert.doesNotMatch(textOf(file), /InternalsVisibleTo.*(?:UnitTests|IntegrationTests)/, file);
}
for (const doc of [join(api, 'README.md'), ...walk(join(api, 'docs')).filter((path) => path.endsWith('.md'))]) {
  for (const [, ref] of textOf(doc).matchAll(/\]\(([^)]+)\)/g)) {
    const target = ref.split('#')[0];
    if (target && !target.includes('://')) assert.ok(existsSync(resolve(dirname(doc), target)), `${doc}: ${target}`);
  }
}
console.log(`通过源码检查，共 ${projects.length} 个项目、${signatures.size} 个 HTTP/SignalR 入口、${defaults.length} 个配置项。`);
