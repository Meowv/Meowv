import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Playwright is provided by the local browser test environment.
const { chromium, webkit } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const cacheDir = await mkdtemp(join(tmpdir(), 'whiteboard-vite-'));
let browser, server;
try {
  server = await createServer({
    root,
    cacheDir,
    server: {
      host: '127.0.0.1',
      port: 43861,
      strictPort: false,
      open: false,
      hmr: false,
      watch: null,
    },
  });
  await server.listen();
  const origin = server.resolvedUrls.local[0];
  browser = process.argv.includes('--webkit')
    ? await webkit.launch()
    : await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const shortcut = process.platform === 'darwin' ? 'Meta' : 'Control';
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log('console', msg.text().slice(0, 230));
  });
  await page.route('**/*', (route) => {
    const req = route.request();
    if (req.isNavigationRequest())
      return route.fulfill({
        contentType: 'text/html',
        body: '<!DOCTYPE html><input id="outside"><div style="width:1150px;height:665px" id="board"></div>',
      });
    return req.url().startsWith(origin) ? route.continue() : route.abort();
  });
  await page.goto(origin);
  await page.evaluate(async () => {
    const { mountWhiteboard } = await import('/src/features/whiteboard/editor.ts');
    const { emptyScene } = await import('/src/features/whiteboard/scene.ts');
    const host = document.getElementById('board');
    window.openBoard = async (scene = emptyScene) => {
      const library = '';
      window.ready = false;
      window.foreground = true;
      window.warnings = 0;
      window.library = library;
      window.changes = [];
      window.board = await mountWhiteboard(host, {
        scene,
        library,
        theme: 'light',
        active: () => true,
        isForeground: () => window.foreground,
        ready: () => (window.ready = true),
        change: (s) => window.changes.push(JSON.parse(s)),
        warning: () => window.warnings++,
        libraryWarning: () => window.warnings++,
        updateLibrary: (s) => (window.library = s),
      });
    };
    await window.openBoard(
      JSON.stringify({
        ...JSON.parse(emptyScene),
        elements: [1, 2].map((i) => ({
          type: 'text',
          id: 'test' + i,
          text: 'fixture ' + i,
          x: 120,
          y: i * 100,
          width: 120,
          height: 27,
          fontSize: 20,
          fontFamily: 1,
        })),
      }),
    );
  });
  await page.waitForFunction(() => window.ready, null, { timeout: 20000 });
  const focus = async () =>
    page.evaluate(() => {
      document.getElementById('outside').focus();
      window.board.focus();
    });
  await focus();

  await page.keyboard.press(shortcut + '+f');
  const search = page.locator('.layer-ui__search input');
  await search.waitFor({ timeout: 3000 });
  await search.fill('fixture');
  const active = page.locator('.layer-ui__result-item.active');
  await page.locator('.layer-ui__result-item').nth(1).waitFor();
  const prior = await active.allTextContents();
  await search.press('Enter');
  await page.waitForFunction((prior) => {
    const current = document
      .querySelector('#board')
      .shadowRoot.querySelector('.layer-ui__result-item.active');
    return current && current.textContent !== prior[0];
  }, prior);
  await page.locator('#outside').focus();
  const events = await page.evaluate(() => {
    const el = document.querySelector('#outside');
    function send(el, type, init = {}) {
      const opts = { bubbles: true, cancelable: true, composed: true, ...init };
      const e =
        type === 'keydown'
          ? new KeyboardEvent(type, opts)
          : Object.assign(new Event(type, opts), { scale: 1.5 });
      el.dispatchEvent(e);
      return e.defaultPrevented;
    }
    const canvas = document.querySelector('#board').shadowRoot.querySelector('canvas');
    window.foreground = false;
    const inactive = send(canvas, 'gesturestart');
    window.foreground = true;
    const inside = send(canvas, 'gesturestart');
    send(canvas, 'gestureend');
    const outside = [
      send(el, 'keydown', { key: 'f', metaKey: true, ctrlKey: true }),
      send(el, 'keydown', { key: 'Escape' }),
      ...['gesturestart', 'gesturechange', 'gestureend', 'touchmove'].map((t) => send(el, t)),
    ];
    return {
      inactive,
      inside,
      intercepted: outside.some(Boolean),
      retainedFocus: document.activeElement === el,
    };
  });
  assert.deepEqual(events, {
    inactive: false,
    inside: true,
    intercepted: false,
    retainedFocus: true,
  });
  await search.focus();
  await page.keyboard.press('Escape');
  await search.waitFor({ state: 'hidden', timeout: 2000 });
  await focus();
  await page.keyboard.press(shortcut + '+Backspace');
  const dialog = page.locator('.confirm-dialog');
  await dialog.waitFor({ timeout: 2500 });

  await page.evaluate(async () => {
    window.board.dispose();
    await window.openBoard();
  });
  await page.waitForFunction(() => window.ready);
  await focus();
  assert.equal(await dialog.count(), 0);
  await page.keyboard.press(shortcut + '+f');
  await search.waitFor({ timeout: 2500 });
  assert.equal(await search.inputValue(), '');
  console.log('搜索、手势及跨文档状态隔离通过');
  await page.keyboard.press('Escape');
  await focus();
  await page.keyboard.press('r');
  await page.keyboard.down('Space');
  await page.locator('#outside').focus();
  await page.keyboard.up('Space');
  await focus();
  await page.mouse.move(410, 320);
  await page.mouse.down();
  await page.mouse.move(545, 415, { steps: 6 });
  await page.mouse.up();
  await page.waitForFunction(
    () =>
      window.changes.some((s) => s.elements.some((e) => e.type === 'rectangle' && e.width > 10)),
    null,
    { timeout: 3000 },
  );
  console.log('空格失焦释放通过');
  const libraryResult = await page.evaluate(async () => {
    const file = (offset, count) =>
      new File(
        [
          JSON.stringify({
            type: 'excalidrawlib',
            version: 2,
            libraryItems: Array.from({ length: count }, (_, i) => ({
              id: 'item' + (offset + i),
              status: 'unpublished',
              created: 1,
              elements: [
                {
                  type: 'rectangle',
                  id: 'shape' + (offset + i),
                  x: 0,
                  y: 0,
                  width: 50,
                  height: 80,
                },
              ],
            })),
          }),
        ],
        'test.excalidrawlib',
        { type: 'application/json' },
      );
    await window.board.importLibrary(file(0, 1));
    let rejected = false;
    try {
      await window.board.importLibrary(file(1, 300));
    } catch {
      rejected = true;
    }
    const before = JSON.parse(window.library).libraryItems.length;
    await window.board.importLibrary(file(301, 1));
    return {
      rejected,
      before,
      after: JSON.parse(window.library).libraryItems.length,
      warnings: window.warnings,
    };
  });

  assert.deepEqual(libraryResult, { rejected: true, before: 1, after: 2, warnings: 0 });
  await page.evaluate(() => window.board.dispose());
  assert.deepEqual(errors, []);
  console.log('素材库超限回滚及后续导入通过');
} finally {
  await browser?.close();
  await server?.close();
  await rm(cacheDir, { recursive: true, force: true });
}
