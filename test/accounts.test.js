import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { hashPassword, identities } from '../src/auth.js'
import { createApp } from '../src/server.js'
import { openStore } from '../src/store.js'
import { demoUsers } from '../src/demo.js'

async function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'workbench-accounts-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const env = {
    APP_MODE: 'production',
    APP_ORIGIN: 'https://workbench.example.org',
    DATA_DIR: dir,
    USERS_FILE: join(dir, 'users.json'),
    SNAPSHOT_FILE: join(dir, 'snapshot.json'),
  }
  const password = randomUUID()
  const admin = { id: 'ops', name: '虚构管理员', role: 'admin', passwordHash: await hashPassword(password) }
  const users = [admin, { id: 'mapped', name: '仅关联', role: 'planner', enabled: false }]
  const save = () => writeFileSync(env.USERS_FILE, JSON.stringify(users))
  save()
  writeFileSync(env.SNAPSHOT_FILE, JSON.stringify({ version: 1, syncedAt: new Date().toISOString(), events: [] }))
  return { env, password, users, save }
}

async function serve(env, run) {
  const server = createApp(env)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port + '/api/'
  async function request(path, cookie = '', body, status = 200) {
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { cookie, origin: env.APP_ORIGIN, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await res.json()
    assert.equal(res.status, status, path + ' · ' + (data.error || res.status))
    return { ...data, cookie: res.headers.get('set-cookie')?.split(';')[0] }
  }
  const login = (id, password, status) => request('login', '', { id, password }, status)
  try {
    await run({ request, login })
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

test('只读服务在同一会话内更新发布数量与接收待办，快照异常时暂停，恢复后重新裁剪', async (t) => {
  const { env, password, users, save } = await fixture(t)
  const workerPassword = randomUUID()
  users.push({ id: 'team', role: 'workshop', name: '虚构车间', passwordHash: await hashPassword(workerPassword) })
  save()
  const handover = { id: 'm1', specs: ['白'], label: '里布', self: false, active: true,
    ownerId: 'team', arrivedAt: '2026-03-01T04:30:00.000Z' }
  const records = {
    version: 2, syncedAt: '2026-03-01T05:00:00.000Z', pendingCount: 1,
    orders: [
      { id: 'a', status: 'published', publicationRef: 'ref1', kind: 'sample' },
      { id: 'b', status: 'published', publicationRef: 'ref2', kind: 'bulk', tasks: [
        { id: 'm0', specs: ['银'], label: '拉链', self: false, active: true }, handover,
      ] },
      { id: 'c', no: 'HIDDEN-03', status: 'draft', kind: 'bulk' },
    ],
  }
  const sync = () => writeFileSync(env.SNAPSHOT_FILE, JSON.stringify(records))
  sync()
  await serve(env, async ({ request, login }) => {
    const admin = (await login('ops', password)).cookie
    const worker = (await login('team', workerPassword)).cookie
    const first = await request('state', admin)
    const mine = await request('state', worker)
    assert.deepEqual([first.orders.length, first.pendingCount], [2, 1])
    assert.deepEqual(mine.orders.map(o => o.id), ['b'])
    assert.deepEqual(mine.orders[0].tasks.filter(t => t.mine).map(t => t.id), ['m1'])
    assert.equal('pendingCount' in mine, false)
    assert.doesNotMatch(JSON.stringify([first, mine]), /HIDDEN-03/)
    writeFileSync(env.SNAPSHOT_FILE, '{')
    await request('state', admin, undefined, 503)
    await request('state', worker, undefined, 503)
    records.syncedAt = '2026-03-01T06:00:00.000Z'
    records.pendingCount = 0
    Object.assign(records.orders[2], { status: 'published', publicationRef: 'ref3' })
    Object.assign(handover, { active: false, doneAt: records.syncedAt })
    sync()
    const updated = await request('state', admin)
    assert.deepEqual([updated.orders.length, updated.pendingCount, updated.syncedAt], [3, 0, records.syncedAt])
    assert.deepEqual(updated.orders[1].tasks.filter(t => t.active).map(t => t.label), ['拉链'])
    const after = await request('state', worker)
    assert.deepEqual(after.orders.map(o => o.id), ['b', 'c'])
    assert.equal(after.orders.some(o => o.mine), false)
    assert.equal('pendingCount' in after, false)
  })
})

test('只读快照的账号管理与业务隔离，改密前受限，禁用后所有设备退出，重新启用不复活旧会话', async (t) => {
  const { env, password } = await fixture(t)
  const temp = randomUUID()
  const next = randomUUID()
  const row = { id: 'staff-1', name: '虚构业务员', role: 'sales', password: temp, type: 'create' }
  let adminCookie, staffCookie
  await serve(env, async ({ request, login }) => {
    await request('users', '', undefined, 401)
    const admin = await login('ops', password)
    adminCookie = admin.cookie
    assert.equal(admin.readOnly, true)
    await request('action', adminCookie, {}, 403)
    const manage = (body, status) => request('users', adminCookie, body, status)
    for (const invalid of [{ id: ' ' }, { name: '' }, { role: 'owner' }, { password: temp.slice(0, 8) }]) {
      await manage({ ...row, ...invalid }, 400)
    }
    for (const type of ['disable', 'reset']) await manage({ id: 'ops', type, password: temp }, 403)
    await manage({ type: 'enable', id: 'mapped' }, 403)
    for (const id of ['ops', 'mapped']) await manage({ ...row, id }, 409)
    const { users } = await manage(row)
    assert.equal(users.find((u) => u.id === 'mapped').locked, true)
    assert.equal(users.find((u) => u.id === row.id).mustChangePassword, true)
    assert.doesNotMatch(JSON.stringify(users), /scrypt|passwordHash/)
    assert.ok(!JSON.stringify(users).includes(temp))
    await manage(row, 409)
    const a = await login(row.id, temp)
    const b = await login(row.id, temp)
    assert.equal(a.user.mustChangePassword, true)
    await request('users', a.cookie, undefined, 403)
    await request('state', a.cookie, undefined, 403)
    await request('password', a.cookie, { currentPassword: randomUUID(), password: next }, 400)
    await request('password', a.cookie, { currentPassword: temp, password: temp }, 400)
    await request('password', a.cookie, { currentPassword: temp, password: next })
    for (const old of [a, b]) await request('state', old.cookie, undefined, 401)
    await login(row.id, temp, 401)
    const staff = await login(row.id, next)
    assert.deepEqual(staff.user, { id: row.id, name: row.name, role: row.role })
    await request('users', staff.cookie, { ...row, role: 'admin' }, 403)
    await request('state', staff.cookie)
    staffCookie = staff.cookie
  })
  await serve(env, async ({ request, login }) => {
    await request('state', staffCookie)
    const other = await login(row.id, next)
    await request('users', adminCookie, { id: row.id, type: 'disable' })
    await login(row.id, next, 401)
    await request('users', adminCookie, { id: row.id, type: 'enable' })
    for (const cookie of [staffCookie, other.cookie]) await request('state', cookie, undefined, 401)
    const current = await login(row.id, next)
    const reset = randomUUID()
    await request('users', adminCookie, { id: row.id, type: 'reset', password: reset })
    await request('state', current.cookie, undefined, 401)
    assert.equal((await login(row.id, reset)).user.mustChangePassword, true)
  })
  const db = new DatabaseSync(join(env.DATA_DIR, 'snapshot.sqlite'), { readOnly: true })
  try {
    const rows = db.prepare('SELECT * FROM accounts').all()
    assert.match(rows.find((r) => r.id === row.id).password_hash, /^scrypt\$/)
    const events = db.prepare('SELECT * FROM account_events').all()
    assert.deepEqual(events.map((e) => e.operation), ['create', 'password', 'disable', 'enable', 'reset'])
    for (const secret of [temp, next, password]) assert.ok(!JSON.stringify([rows, events]).includes(secret))
    assert.ok(!db.prepare('SELECT data FROM workspace').get().data.includes(row.id))
  } finally {
    db.close()
  }
})

test('用户文件仍可撤销身份，文件改密覆盖本地口令，历史 ID 不可复用', async (t) => {
  const { env, users, password, save } = await fixture(t)
  const first = randomUUID()
  const user = { id: 'old', name: '虚构老用户', role: 'buyer', passwordHash: await hashPassword(first) }
  users.push(user)
  save()
  const next = randomUUID()
  let admin, before
  await serve(env, async ({ request, login }) => {
    admin = (await login('ops', password)).cookie
    before = (await login(user.id, first)).cookie
    await request('users', admin, { type: 'reset', id: user.id, password: next })
    await request('state', before, undefined, 401)
  })
  await serve(env, async ({ login }) => {
    await login(user.id, first, 401)
    assert.equal((await login(user.id, next)).user.mustChangePassword, true)
  })
  const updated = randomUUID()
  user.passwordHash = await hashPassword(updated)
  save()
  await serve(env, async ({ login }) => {
    await login(user.id, next, 401)
    before = (await login(user.id, updated)).cookie
  })
  users.pop()
  save()
  await serve(env, async ({ request, login }) => {
    await request('state', before, undefined, 401)
    await login(user.id, updated, 401)
    await request('users', admin, { type: 'create', id: user.id, name: user.name, role: user.role, password: next }, 409)
  })
})

test('本机独立账号名册原地更新，首登管理员必须先改密，内置演示和预览均不开放管理', async (t) => {
  const { env, password, users, save } = await fixture(t)
  const config = { mode: 'local', source: 'local', usersFile: env.USERS_FILE, base: '/', origin: 'http://127.0.0.1:3180' }
  const store = openStore(':memory:', 'local', () => ({}))
  t.after(() => store.close())
  const auth = identities(config, demoUsers, store)
  const token = (login) => auth.token({ headers: { cookie: login.cookie } })
  const admin = await auth.login('', { id: 'ops', password })
  assert.doesNotMatch(admin.cookie, /Secure/)
  const roster = auth.users
  const second = { id: 'ops-2', name: '虚构第二管理员', role: 'admin', password: randomUUID() }
  await auth.manageUser(token(admin), { type: 'create', ...second })
  assert.ok(roster.some((person) => person.id === second.id))
  assert.doesNotMatch(JSON.stringify(roster), /password|scrypt/i)
  const pending = token(await auth.login('', second))
  assert.throws(() => auth.listUsers(pending), { status: 403 })
  await assert.rejects(auth.manageUser(pending, { type: 'disable', id: 'ops' }), { status: 403 })
  const creating = auth.manageUser(token(admin), { type: 'create', ...second, id: 'ops-3' })
  auth.logout(token(admin))
  await assert.rejects(creating, { status: 401 })
  assert.ok(!roster.some((person) => person.id === 'ops-3'))
  users.push({ ...users[0], id: second.id })
  save()
  assert.throws(() => identities(config, demoUsers, store), /标识重复/)
  for (const source of ['demo', 'preview']) {
    users.splice(0, users.length, { id: 'admin', role: 'admin', passwordHash: users[0].passwordHash })
    save()
    const isolated = openStore(':memory:', source, () => ({}))
    try {
      const fixed = identities({ ...config, mode: source, source, demo: source === 'demo' }, demoUsers, isolated)
      const login = await fixed.login('', { id: 'admin', password })
      if (source === 'preview') assert.match(login.cookie, /; Secure/)
      const session = fixed.token({ headers: { cookie: login.cookie } })
      assert.throws(() => fixed.listUsers(session), { status: 403 })
      await assert.rejects(fixed.manageUser(session, { type: 'create', ...second }), { status: 403 })
      await assert.rejects(fixed.changePassword(session, {}), { status: 403 })
    } finally {
      isolated.close()
    }
  }
})

test('旧独立库升级保留原业务数据和去重记录', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'workbench-migration-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'fixture.sqlite')
  const initial = { orders: [{ id: 'existing-order' }] }
  const db = new DatabaseSync(file)
  try {
    db.exec(`
      CREATE TABLE workspace (id INTEGER PRIMARY KEY, mode TEXT, data TEXT);
      CREATE TABLE requests (actor TEXT, rid TEXT, signature TEXT, PRIMARY KEY(actor,rid));
      CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, actor TEXT, identity_hash TEXT, expires INTEGER);
      PRAGMA user_version=1;
    `)
    db.prepare('INSERT INTO workspace VALUES (1,?,?)').run('standalone', JSON.stringify(initial))
    db.prepare('INSERT INTO requests VALUES (?,?,?)').run('staff', 'saved', 'different-content')
  } finally {
    db.close()
  }
  const upgraded = openStore(file, 'standalone', () => assert.fail('升级不应重建已有订单'))
  try {
    assert.deepEqual(upgraded.read(), initial)
    assert.deepEqual(upgraded.accountRows(new Map()), [])
    assert.throws(() => upgraded.change('staff', { requestId: 'saved' }, () => {}), { status: 409 })
  } finally {
    upgraded.close()
  }
})
