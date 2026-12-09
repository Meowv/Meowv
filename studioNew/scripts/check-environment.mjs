import assert from 'node:assert/strict'

const [frontendInput = 'http://localhost:4002', apiInput = 'http://127.0.0.1:5000'] =
  process.argv.slice(2)

if (frontendInput === '--help') {
  console.log('node studioNew/scripts/check-environment.mjs [frontend-origin] [api-origin]')
  process.exit(0)
}

function origin(input) {
  const url = new URL(input)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
    url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Enter an HTTP(S) origin with no path, query or credentials.')
  }
  return url.origin
}

const frontend = origin(frontendInput)
const api = origin(apiInput)

async function read(origin, path) {
  return fetch(new URL(path, origin), { redirect: 'error', signal: AbortSignal.timeout(5_000) })
}

async function json(origin, path) {
  const response = await read(origin, path)
  assert.equal(response.status, 200, `${origin}${path} responded with ${response.status}`)
  return response.json()
}

async function capabilities(origin) {
  const config = await json(origin, '/api/v1/os/auth/config')
  const fields = ['registration_enabled', 'email_verification_required', 'mail_configured']
  for (const field of fields) assert.equal(typeof config[field], 'boolean', `missing ${field}`)
  return fields.map(field => config[field])
}

try {
  const page = await read(frontend, '/')
  assert.equal(page.status, 200)
  assert.match(await page.text(), /id=["']app["']/)
  console.log(`PASS frontend entry ${frontend}`)

  const [direct, proxied] = await Promise.all([api, frontend].map(url => json(url, '/api/v1/system/health/live')))
  assert.equal(direct.status, 'healthy')
  assert.equal(proxied.status, 'healthy')
  const [directConfig, proxyConfig] = await Promise.all([api, frontend].map(capabilities))
  assert.deepEqual(proxyConfig, directConfig, 'proxy and direct API capabilities differ')
  console.log(`PASS API health and MeowvOS capabilities ${api} via ${frontend}`)

  const catalog = await read(frontend, '/api/v1/os/catalog/categories')
  if (catalog.ok) {
    const result = await catalog.json()
    assert.ok(Array.isArray(result.categories), 'catalog response has no categories array')
    console.log(`PASS current catalog route, ${result.categories.length} categories`)
  } else {
    console.log(`PENDING current catalog route returned HTTP ${catalog.status}`)
  }
} catch (error) {
  console.error('FAIL environment check:', error.message)
  process.exitCode = 1
}
