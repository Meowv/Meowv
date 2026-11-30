import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const origin = 'http://localhost:4002'
const api = origin + '/api/studio'
const defaults = join(process.env.HOME, 'Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell')
const chrome = process.env.STUDIO_CHROMIUM_EXECUTABLE ?? defaults
const fixtureData = []
for await (const chunk of process.stdin) fixtureData.push(chunk)
const { first, second, administrator, bootstrap } = JSON.parse(Buffer.concat(fixtureData))

async function wait(predicate, label) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const result = await predicate()
    if (result) return result
    await delay(100)
  }
  throw new Error('Timed out: ' + label)
}

async function browser() {
  const profile = await mkdtemp(join(tmpdir(), 'studio-candidate-browser-'))
  const child = spawn(chrome, ['--remote-debugging-port=0', '--user-data-dir=' + profile,
    '--disable-background-networking', '--no-first-run',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost', 'about:blank'], { stdio: 'ignore' })
  let socket
  const exceptions = []
  const requests = []
  let sequence = 0
  const pending = new Map()

  async function stop() {
    socket?.close()
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit')
      child.kill('SIGTERM')
      await Promise.race([exited, delay(1200)])
    }
    await rm(profile, { recursive: true, force: true })
  }

  try {
    const port = await wait(async () => {
      if (child.exitCode !== null) throw new Error('Chromium fixture process exited')
      return readFile(join(profile, 'DevToolsActivePort'), 'utf8').then(value => value.split('\n')[0]).catch(() => null)
    }, 'Chromium fixture startup')
    const [target] = await fetch('http://127.0.0.1:' + port + '/json/list').then(response => response.json())
    socket = new WebSocket(target.webSocketDebuggerUrl)
    await once(socket, 'open')
    socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data)
      if (pending.has(message.id)) {
        const { resolve, reject } = pending.get(message.id)
        pending.delete(message.id)
        if (message.error) reject(new Error(message.error.message))
        else resolve(message.result)
      }
      if (message.method === 'Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails.text)
      if (message.method === 'Network.responseReceived') {
        const { url, status } = message.params.response
        requests.push({ path: new URL(url).pathname, status })
      }
    })
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      pending.set(++sequence, { resolve, reject })
      socket.send(JSON.stringify({ id: sequence, method, params }))
    })
    const run = async (fn, ...args) => {
      const answer = await send('Runtime.evaluate', {
        expression: '(' + fn.toString() + ')(...' + JSON.stringify(args) + ')',
        returnByValue: true, awaitPromise: true,
      })
      if (answer.exceptionDetails) throw new Error('Page operation failed: ' +
        (answer.exceptionDetails.exception?.description ?? answer.exceptionDetails.text))
      return answer.result.value
    }
    const has = selector => run(s => !!document.querySelector(s), selector)
    const found = selector => wait(() => has(selector), selector)
    const click = selector => run(s => document.querySelector(s).click(), selector)
    const clickText = (selector, text) => wait(() => run((s, wanted) => {
      const button = [...document.querySelectorAll(s)].find(node => node.textContent.trim() === wanted)
      if (!button) return false
      button.click()
      return true
    }, selector, text), 'button ' + text)
    const go = async (path, selector) => {
      const started = await run(() => performance.timeOrigin)
      await send('Page.navigate', { url: origin + path })
      await wait(async () => await run((p, previous) => location.pathname === p && performance.timeOrigin !== previous,
        path.split('?')[0], started) && await has(selector), 'navigate to ' + path.split('?')[0])
    }
    await send('Page.enable')
    await send('Network.enable')
    await send('Runtime.enable')
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
    return { go, run, found, has, click, clickText, requests, exceptions, stop }
  } catch (error) {
    await stop()
    throw error
  }
}

async function request(path, { method = 'GET', body, token, extra = {}, expected = 200 } = {}) {
  const headers = { ...extra }
  if (token) headers.Authorization = 'Bearer ' + token
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const response = await fetch(api + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(6000) })
  assert.equal(response.status, expected, method + ' ' + path)
  return response.json()
}

async function login(browser, account, selector) {
  await browser.found(selector + ' input[autocomplete=username]')
  await browser.run((formSelector, account) => {
    const form = document.querySelector(formSelector)
    for (const [input, value] of [['username', account.username], ['current-password', account.password]]) {
      const field = form.querySelector('input[autocomplete=' + input + ']')
      field.value = value
      field.dispatchEvent(new Event('input', { bubbles: true }))
    }
    form.requestSubmit()
  }, selector, account)
}

const desktop = '[data-desktop-root]'
const signedIn = '[data-auth-state=in]'
const signIn = '[data-auth-state=out]'

async function verifyMail(browser, account) {
  await browser.go('/verify-email?' + new URLSearchParams({ token: account.mailToken }), '[data-shell=scroll]')
  await wait(() => browser.run(() => document.body.innerText.includes('Email verified')), 'SMTP email link verified by the built page')
}

async function signInDesktop(browser, account) {
  await browser.go('/', signIn)
  await browser.click(signIn)
  await login(browser, account, '[data-window-id=auth] form')
  await browser.found(signedIn)
}

async function signOutDesktop(browser) {
  await browser.click(signedIn)
  await browser.found('[data-window-id=profile]')
  await browser.clickText('[data-window-id=profile] button', 'Security')
  await browser.clickText('[data-window-id=profile] button', 'Sign out')
  await browser.found(signIn)
}

function link(id) {
  return { id, type: 'link', title: id, url: 'https://example.test/' + id }
}

const allItems = layout => [...layout.pages.flat(), ...layout.dock]
  .flatMap(function descend(item) { return [item, ...(item.children ?? []).flatMap(descend)] })

async function importLayout(browser, layout, { beforeApply = async () => {}, navigate = true } = {}) {
  if (navigate) await browser.go('/settings', '[data-shell=viewport] nav')
  await browser.clickText('[data-shell=viewport] nav button', 'General')
  const input = '[data-shell=viewport] input[accept*="application/json"]'
  await browser.found(input)
  await browser.run((selector, layout) => {
    const element = document.querySelector(selector)
    const files = new DataTransfer()
    files.items.add(new File([JSON.stringify(layout)], 'fixture-backup.json', { type: 'application/json' }))
    element.files = files.files
    element.dispatchEvent(new Event('change', { bubbles: true }))
  }, input, layout)
  await browser.found('[data-import-preview]')
  await beforeApply()
  await browser.click('[data-import-preview] button:first-of-type')
}

const devices = []
try {
  const a = await browser()
  devices.push(a)
  const b = await browser()
  devices.push(b)
  await a.go('/', desktop)
  await a.found(signIn)
  await a.found('[data-item-id=app-explore]')
  await a.go('/explore', '[data-explore-category]')
  await verifyMail(a, first)
  await verifyMail(b, second)
  await signInDesktop(a, first)
  await signInDesktop(b, second)
  console.log('PASS first use, preview deep links and actual SMTP links in two Chromium profiles')

  const tokenA = (await request('/auth/login', {
    method: 'POST', body: { identifier: first.username, password: first.password },
  })).token
  const tokenB = (await request('/auth/login', {
    method: 'POST', body: { identifier: second.username, password: second.password },
  })).token
  const getCloud = token => request('/layout', { token })
  const contains = (envelope, id) => envelope.layout ? allItems(envelope.layout).some(item => item.id === id) : false
  const old = {
    pages: [[{ id: 'fixture-folder', type: 'folder', title: 'Fixture folder', children: [
      { ...link('fixture-legacy'), metadata: { imported: true } },
      { id: 'fixture-ai', type: 'widget', title: 'Old AI', widgetType: 'aiAgent' },
    ] }]],
    dock: [link('fixture-dock')],
  }
  const original = await wait(async () => { const current = await getCloud(tokenA); return current.exists && current }, 'first cloud layout')
  await importLayout(a, old, { beforeApply: async () => {
    assert.equal((await getCloud(tokenA)).revision, original.revision)
    assert.ok(await a.run(() => document.querySelector('[data-import-preview]').innerText.includes('aiAgent')))
  } })
  const migrated = await wait(async () => { const current = await getCloud(tokenA); return contains(current, 'fixture-legacy') && current }, 'saved migration')
  assert.ok(contains(migrated, 'fixture-dock'))
  assert.ok(!contains(migrated, 'fixture-ai'))
  assert.deepEqual(allItems(migrated.layout).find(item => item.id === 'fixture-legacy').metadata, { imported: true })
  assert.ok(!contains(await getCloud(tokenB), 'fixture-legacy'))
  await b.go('/', signedIn)
  assert.equal(await b.has('[data-item-id=fixture-folder]'), false)
  await signOutDesktop(b)
  await signInDesktop(b, first)
  await b.found('[data-item-id=fixture-folder]')
  await a.go('/', '[data-item-id=fixture-folder]')
  console.log('PASS legacy import, pre-apply preview, unknown fields, refresh and account isolation')

  await a.go('/settings', '[data-shell=viewport] nav')
  const serverBranch = structuredClone(migrated.layout)
  serverBranch.pages[0].push(link('fixture-remote'))
  await importLayout(b, serverBranch)
  await wait(async () => contains(await getCloud(tokenA), 'fixture-remote'), 'second device advanced revision')
  const localBranch = structuredClone(migrated.layout)
  localBranch.pages[0].push(link('fixture-local'))
  await importLayout(a, localBranch, { navigate: false })
  await a.found('[data-sync-conflict]')
  assert.ok(a.requests.some(response => response.path === '/api/studio/layout' && response.status === 409))
  await a.click('[data-sync-strategy=merge]')
  const merged = await wait(async () => {
    const current = await getCloud(tokenA)
    return contains(current, 'fixture-remote') && contains(current, 'fixture-local') && current
  }, 'merged cloud revision')
  assert.ok(merged.revision > migrated.revision)
  await b.go('/', '[data-item-id=fixture-local]')
  assert.ok(await b.has('[data-item-id=fixture-remote]'))
  console.log('PASS real 409, merge and second-profile reload')

  await request('/setup/admin', { method: 'POST', body: administrator,
    extra: { 'X-Api-Bootstrap-Token': bootstrap }, expected: 201 })
  await b.go('/admin.html', 'form.admin-login')
  await login(b, { ...administrator, password: 'wrong-fixture-password' }, 'form.admin-login')
  await b.found('.admin-error[role=alert]')
  await login(b, second, 'form.admin-login')
  await wait(() => b.run(() => document.body.innerText.includes('该账号不是管理员')), 'ordinary sign-in rejected by admin page')
  assert.equal(await b.run(() => sessionStorage.getItem('studio:admin-token')), null)
  await login(b, administrator, 'form.admin-login')
  await b.found('.admin-tabs')
  await b.clickText('.admin-tabs button', '用户')
  await wait(() => b.run(name => document.body.innerText.includes(name), administrator.username), 'admin user list rendered')
  assert.ok(b.requests.some(response => response.path === '/api/studio/admin/users' && response.status === 200))
  console.log('PASS built admin.html, login error feedback, ordinary account rejection and real admin data')
  for (const device of devices) assert.deepEqual(device.exceptions, [])
} finally {
  await Promise.all(devices.map(device => device.stop()))
}
