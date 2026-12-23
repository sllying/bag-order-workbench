import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { hashPassword } from '../src/auth.js'
import { createApp } from '../src/server.js'
import { openStore } from '../src/store.js'
import { demoUsers } from '../src/demo.js'

function sandbox(t) {
  const dir = mkdtempSync(join(tmpdir(), 'order-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

async function serve(env, run) {
  const server = createApp(env)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const host = 'http://127.0.0.1:' + server.address().port
  const base = host + (env.APP_BASE_PATH || '/')
  const get = (path, cookie = '') => fetch(base + path, { headers: { cookie } })
  const post = (path, body, cookie = '', origin = env.APP_ORIGIN || host) =>
    fetch(base + 'api/' + path, {
      method: 'POST',
      headers: { cookie, origin, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  try {
    await run({ host, get, post })
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

function token(response) {
  assert.equal(response.status, 200)
  return response.headers.get('set-cookie').split(';')[0]
}

test('子路径、会话退出、账号隔离、并发去重及重启恢复', async (t) => {
  const env = { DATA_DIR: sandbox(t), APP_BASE_PATH: '/orders/' }
  const action = { type: 'customer', name: '方屿演示商社', requestId: randomUUID() }
  let cookie
  await serve(env, async ({ host, get, post }) => {
    assert.equal((await fetch(host + '/healthz')).status, 404)
    assert.equal((await fetch(host + '/orders', { redirect: 'manual' })).status, 308)
    assert.equal((await get('healthz')).status, 200)
    assert.equal((await get('src/server.js')).status, 404)
    assert.equal((await get('api/state')).status, 401)
    assert.equal((await post('login', { id: 'sales' }, '', 'https://example.org')).status, 403)
    assert.equal((await post('login', { id: 'nobody' })).status, 401)
    const login = await post('login', { id: 'sales', remember: true })
    assert.match(login.headers.get('set-cookie'), /Path=\/orders\/; Max-Age=604800/)
    cookie = token(login)
    const responses = await Promise.all([post('action', action, cookie), post('action', action, cookie)])
    for (const response of responses) {
      assert.equal(response.status, 200)
      assert.equal((await response.json()).customers.filter((c) => c.name === action.name).length, 1)
    }
    assert.equal((await post('action', { ...action, name: '其他内容' }, cookie)).status, 409)
    const other = token(await post('login', { id: 'sales2' }))
    const view = await (await get('api/state', other)).json()
    assert.ok(!view.customers.some((c) => c.name === action.name))
    const maker = token(await post('login', { id: 'sample' }))
    assert.equal((await post('action', { ...action, user: 'admin' }, maker)).status, 403)
  })
  await serve(env, async ({ get, post }) => {
    const before = await (await get('api/state', cookie)).json()
    assert.equal(before.customers.filter((c) => c.name === action.name).length, 1)
    assert.equal((await post('action', action, cookie)).status, 200)
    assert.equal((await post('logout', {}, cookie)).status, 200)
    assert.equal((await get('api/state', cookie)).status, 401)
  })
})

test('生产拒绝配置缺失、演示回退及不明确的数据来源', () => {
  assert.throws(() => createApp({ NODE_ENV: 'production' }), /APP_ORIGIN/)
  assert.throws(() => createApp({ NODE_ENV: 'production', APP_MODE: 'demo' }), /APP_MODE/)
  assert.throws(() => createApp({ APP_MODE: 'prod' }), /APP_MODE/)
  assert.throws(() => createApp({ DATA_SOURCE: 'standalone' }), /APP_MODE/)
  assert.throws(() => createApp({ APP_MODE: 'production', APP_ORIGIN: 'https://example.org' }), /DATA_DIR/)
})

test('受限预览必须独立配置，拒绝业务来源和未定义身份', async (t) => {
  const dir = sandbox(t)
  const env = {
    NODE_ENV: 'production',
    APP_MODE: 'preview',
    APP_ORIGIN: 'https://preview.example.org',
    DATA_DIR: dir,
    USERS_FILE: join(dir, 'preview-users.json'),
  }
  for (const key of ['DATA_DIR', 'USERS_FILE', 'APP_ORIGIN']) {
    assert.throws(() => createApp({ ...env, [key]: '' }), new RegExp(key))
  }
  assert.throws(() => createApp({ ...env, APP_ORIGIN: 'http://example.org' }), /APP_ORIGIN/)
  for (const key of ['ALLOW_WRITES', 'SNAPSHOT_FILE', 'DATA_SOURCE']) {
    assert.throws(() => createApp({ ...env, [key]: 'false' }), new RegExp(key))
  }
  const base = { id: 'director', role: 'director', passwordHash: await hashPassword(randomUUID()) }
  for (const invalid of [{ id: 'another' }, { role: 'admin' }, { name: '非预览姓名' }, { enabled: false }]) {
    writeFileSync(env.USERS_FILE, JSON.stringify([{ ...base, ...invalid }]))
    assert.throws(() => createApp(env), /USERS_FILE/)
  }
})

test('受限预览使用虚构名册、独立库和口令，撤销测试账号后原会话立即失效', async (t) => {
  const dir = sandbox(t)
  const env = {
    NODE_ENV: 'production',
    APP_MODE: 'preview',
    APP_ORIGIN: 'https://preview.example.org',
    DATA_DIR: dir,
    USERS_FILE: join(dir, 'preview-users.json'),
  }
  const password = randomUUID()
  const makerPassword = randomUUID()
  const account = { id: 'director', role: 'director', passwordHash: await hashPassword(password) }
  const maker = { id: 'sample', role: 'sample', passwordHash: await hashPassword(makerPassword) }
  const request = { type: 'customer', name: '仅在预览可见商社', salesId: 'sales', requestId: randomUUID() }
  writeFileSync(env.USERS_FILE, JSON.stringify([account, maker]))
  let review, limited
  await serve(env, async ({ get, post }) => {
    assert.deepEqual(await (await get('api/session')).json(), {
      demo: false,
      user: null,
      readOnly: false,
      source: 'preview',
    })
    assert.equal((await get('api/state')).status, 401)
    assert.equal((await post('login', { id: 'director', demo: true })).status, 401)
    assert.equal((await post('login', { id: 'admin', password })).status, 401)
    const login = await post('login', { id: 'director', password, remember: true })
    review = token(login)
    assert.match(login.headers.get('set-cookie'), /HttpOnly; SameSite=Strict; Path=\/; Secure; Max-Age=/)
    assert.deepEqual(
      (await login.json()).user,
      demoUsers.find((u) => u.id === 'director'),
    )
    const response = await post('action', request, review)
    assert.equal(response.status, 200)
    const state = await response.json()
    assert.ok(state.orders.some((o) => o.kind === 'bulk'))
    assert.ok(state.orders.some((o) => o.kind === 'sample'))
    assert.equal(state.customers[0].name, request.name)
    const login2 = await post('login', { id: maker.id, password: makerPassword, role: 'admin' })
    limited = token(login2)
    assert.equal((await login2.json()).user.role, 'sample')
    const assigned = await (await get('api/state', limited)).json()
    assert.ok(assigned.orders.length && assigned.orders.every((o) => o.kind === 'sample'))
    assert.equal((await post('action', { ...request, role: 'admin' }, limited)).status, 403)
  })
  await serve({ DATA_DIR: dir }, async ({ get, post }) => {
    const demo = token(await post('login', { id: 'director' }))
    const state = await (await get('api/state', demo)).json()
    assert.ok(!state.customers.some((c) => c.name === request.name))
  })
  writeFileSync(env.USERS_FILE, JSON.stringify([account]))
  await serve(env, async ({ get, post }) => {
    assert.equal((await get('api/state', limited)).status, 401)
    assert.equal((await post('login', { id: maker.id, password: makerPassword })).status, 401)
    const state = await (await get('api/state', review)).json()
    assert.equal(state.customers[0].name, request.name)
    assert.equal((await post('logout', {}, review)).status, 200)
    assert.equal((await get('api/state', review)).status, 401)
  })
})

test('生产口令、持久登录、只读限制、变更身份失效及快照失败', async (t) => {
  const dir = sandbox(t)
  const env = {
    APP_MODE: 'production',
    APP_ORIGIN: 'https://orders.example.org',
    DATA_DIR: dir,
    USERS_FILE: join(dir, 'accounts.json'),
  }
  const password = randomUUID()
  const id = 'reviewer'
  const account = { id, role: 'director', name: '审核人', passwordHash: await hashPassword(password) }
  writeFileSync(env.USERS_FILE, JSON.stringify([account]))
  assert.throws(() => createApp(env), /DATA_SOURCE/)
  let cookie
  const standalone = { ...env, DATA_SOURCE: 'standalone' }
  await serve(standalone, async ({ get, post }) => {
    const session = await (await get('api/session')).json()
    assert.deepEqual(session, { user: null, demo: false, source: 'standalone', readOnly: true })
    assert.equal((await post('login', { id, password }, '', 'https://example.org')).status, 403)
    assert.equal((await post('login', { id, role: 'admin' })).status, 401)
    assert.equal((await post('login', { id, password: randomUUID() })).status, 401)
    const login = await post('login', { id, password, remember: true, role: 'admin' })
    cookie = token(login)
    assert.match(login.headers.get('set-cookie'), /HttpOnly; SameSite=Strict; Path=\/; Secure; Max-Age=/)
    assert.deepEqual((await login.json()).user, { id, role: 'director', name: account.name })
    assert.deepEqual((await (await get('api/state', cookie)).json()).orders, [])
    assert.equal(
      (await post('action', { type: 'customer', name: '演示', requestId: randomUUID() }, cookie)).status,
      403,
    )
  })
  writeFileSync(env.USERS_FILE, JSON.stringify([{ ...account, role: 'sales' }]))
  await serve(standalone, async ({ get }) => {
    assert.equal((await get('api/state', cookie)).status, 401)
  })
  const snapshot = { ...env, SNAPSHOT_FILE: join(dir, 'snapshot.json') }
  const mapped = { id: 'sales', role: 'sales', name: '仅关联', enabled: false }
  writeFileSync(env.USERS_FILE, JSON.stringify([account, mapped]))
  await serve(standalone, async ({ get }) => {
    assert.equal((await get('api/state', cookie)).status, 401)
  })
  writeFileSync(snapshot.SNAPSHOT_FILE, '{')
  assert.throws(() => createApp({ ...snapshot, ALLOW_WRITES: 'true' }), /SNAPSHOT_FILE/)
  await serve(snapshot, async ({ get, post }) => {
    assert.equal((await get('healthz')).status, 503)
    const token2 = token(await post('login', { id, password }))
    assert.equal((await get('api/state', token2)).status, 503)
    assert.equal((await post('login', { id: mapped.id, password })).status, 401)
    const at = new Date().toISOString()
    const event = {
      at,
      actorId: mapped.id,
      eventId: 'event-01',
      action: { type: 'customer', name: '云岸商社' },
    }
    const source = { version: 1, syncedAt: at, events: [event, event] }
    writeFileSync(snapshot.SNAPSHOT_FILE, JSON.stringify(source))
    assert.equal((await get('healthz')).status, 200)
    const state = await (await get('api/state', token2)).json()
    assert.equal(state.customers.length, 1)
    assert.equal(state.customers[0].sales, mapped.name)
    assert.equal(state.syncedAt, at)
    assert.ok(!JSON.stringify(state).includes(account.passwordHash))
    writeFileSync(
      snapshot.SNAPSHOT_FILE,
      JSON.stringify({ ...source, events: [{ ...event, actorId: 'unknown' }] }),
    )
    assert.equal((await get('api/state', token2)).status, 503)
  })
})

test('业务异常回滚数据和去重标记，数据库禁止切换用途', (t) => {
  const file = join(sandbox(t), 'test.sqlite')
  const store = openStore(file, 'demo', () => ({ n: 0 }))
  try {
    const action = { type: 'test', requestId: randomUUID() }
    assert.throws(() =>
      store.change('sales', action, (state) => {
        state.n++
        throw new Error('fail')
      }),
    )
    assert.equal(store.read().n, 0)
    store.change('sales', action, (state) => state.n++)
    store.change('sales', action, (state) => state.n++)
    assert.equal(store.read().n, 1)
  } finally {
    store.close()
  }
  assert.throws(() => openStore(file, 'standalone', () => ({})), /运行模式/)
})

test('独立库显式启用写入后可重启恢复，与同目录演示库隔离', async (t) => {
  const dir = sandbox(t)
  const env = {
    APP_MODE: 'production',
    APP_ORIGIN: 'https://orders.example.org',
    DATA_DIR: dir,
    USERS_FILE: join(dir, 'accounts.json'),
    DATA_SOURCE: 'standalone',
    ALLOW_WRITES: 'true',
  }
  const password = randomUUID()
  const id = 'sales'
  writeFileSync(
    env.USERS_FILE,
    JSON.stringify([{ id, role: 'sales', name: '模拟业务', passwordHash: await hashPassword(password) }]),
  )
  const data = { type: 'customer', name: '虚构演练商社', requestId: randomUUID() }
  let cookie
  await serve(env, async ({ post }) => {
    cookie = token(await post('login', { id, password, remember: true }))
    const response = await post('action', data, cookie)
    assert.equal(response.status, 200)
    assert.equal((await response.json()).customers[0].name, data.name)
  })
  await serve({ DATA_DIR: dir }, async ({ get, post }) => {
    const demo = token(await post('login', { id }))
    const state = await (await get('api/state', demo)).json()
    assert.equal(
      state.customers.some((c) => c.name === data.name),
      false,
    )
  })
  await serve(env, async ({ get, post }) => {
    const stored = await (await get('api/state', cookie)).json()
    assert.deepEqual(
      stored.customers.map((c) => c.name),
      [data.name],
    )
    assert.equal((await post('action', data, cookie)).status, 200)
    const user = token(await post('login', { id, password }, cookie))
    assert.notEqual(user, cookie)
    assert.equal((await get('api/state', cookie)).status, 401)
  })
})
