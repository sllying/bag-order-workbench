import { createServer } from 'node:http'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { identities } from './auth.js'
import { openStore } from './store.js'
import { demoState, demoUsers } from './demo.js'
import { emptyState, mutate, validateSnapshot, view } from './domain.js'
import { validateRecords, recordsView, publishedView } from './records.js'

const root = resolve(import.meta.dirname, '..')
const fail = (status, error) => {
  throw Object.assign(new Error(error), { status })
}

function configuration(env) {
  const mode = env.APP_MODE || (env.NODE_ENV === 'production' ? 'production' : 'demo')
  if (
    !['demo', 'local', 'preview', 'production'].includes(mode) ||
    (env.NODE_ENV === 'production' && ['demo', 'local'].includes(mode))
  ) {
    throw new Error('APP_MODE 不合法或与 NODE_ENV 冲突')
  }
  const demo = mode === 'demo'
  const local = mode === 'local'
  const preview = mode === 'preview'
  const base = env.APP_BASE_PATH || '/'
  if (!/^\/(?:[A-Za-z0-9_-]+\/)*$/.test(base)) throw new Error('APP_BASE_PATH 必须以 / 开头及结尾')
  const host = env.HOST || '127.0.0.1'
  const origin = local ? 'http://127.0.0.1:' + (env.PORT || '3180') : env.APP_ORIGIN || ''
  if (local) {
    if (host !== '127.0.0.1' || env.APP_ORIGIN || !env.SNAPSHOT_FILE ||
        (env.DATA_SOURCE && env.DATA_SOURCE !== 'snapshot') ||
        (env.ALLOW_WRITES && env.ALLOW_WRITES !== 'false')) {
      throw new Error('本地验收仅支持 127.0.0.1、独立账号和只读快照')
    }
  } else if (origin || !demo || !['127.0.0.1', '::1', 'localhost'].includes(host)) {
    let url
    try {
      url = new URL(origin)
    } catch {
      /* report only the variable name */
    }
    if (url?.origin !== origin || url.protocol !== 'https:') {
      throw new Error('请设置 APP_ORIGIN 为规范 HTTPS 源，不含路径与末尾斜杠')
    }
  }
  const { DATA_DIR, USERS_FILE, SNAPSHOT_FILE, DATA_SOURCE, ALLOW_WRITES } = env
  if (demo && (USERS_FILE || SNAPSHOT_FILE || DATA_SOURCE || ALLOW_WRITES === 'true')) {
    throw new Error('配置业务数据请指定 APP_MODE=production')
  }
  if (preview && [SNAPSHOT_FILE, DATA_SOURCE, ALLOW_WRITES].some((value) => value !== undefined)) {
    throw new Error('预览模式请移除 SNAPSHOT_FILE、DATA_SOURCE、ALLOW_WRITES')
  }
  if (!demo) {
    for (const [key, file] of Object.entries({
      DATA_DIR,
      USERS_FILE,
      ...(SNAPSHOT_FILE && { SNAPSHOT_FILE }),
    })) {
      const path = file && relative(root, file)
      if (!file || !isAbsolute(file) || !(isAbsolute(path) || path.startsWith('..' + sep))) {
        throw new Error(key + ' 必须为应用目录外的绝对路径')
      }
    }
  }
  if (mode === 'production') {
    if (SNAPSHOT_FILE ? DATA_SOURCE && DATA_SOURCE !== 'snapshot' : DATA_SOURCE !== 'standalone') {
      throw new Error('生产模式请选择 SNAPSHOT_FILE 或明确设置 DATA_SOURCE=standalone')
    }
    if (ALLOW_WRITES && !['true', 'false'].includes(ALLOW_WRITES)) throw new Error('ALLOW_WRITES 取值无效')
    if (SNAPSHOT_FILE && ALLOW_WRITES === 'true') throw new Error('SNAPSHOT_FILE 仅限只读')
  }
  return {
    mode,
    demo,
    base,
    host,
    origin,
    usersFile: USERS_FILE,
    snapshot: SNAPSHOT_FILE,
    dir: resolve(DATA_DIR || join(root, 'data')),
    source: mode === 'production' ? (SNAPSHOT_FILE ? 'snapshot' : 'standalone') : mode,
    readOnly: local || (mode === 'production' && ALLOW_WRITES !== 'true'),
  }
}

function staticFiles(path, files = new Map(), prefix = '') {
  const types = {
    '.js': 'text/javascript',
    '.html': 'text/html',
    '.css': 'text/css',
    '.svg': 'image/svg+xml',
  }
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    const name = prefix + entry.name
    const disk = join(path, entry.name)
    if (entry.isDirectory()) staticFiles(disk, files, name + '/')
    const type = types[extname(name)]
    if (entry.isFile() && type) files.set(name, { type, bytes: readFileSync(disk) })
  }
  return files
}

async function readJson(req, origin) {
  if (
    origin
      ? req.headers.origin !== origin
      : req.headers.origin && req.headers.origin !== 'http://' + req.headers.host
  ) {
    fail(403, '请求来源不符')
  }
  if (req.headers['sec-fetch-site'] === 'cross-site') fail(403, '不允许跨站提交')
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) fail(415, '请提交 JSON')
  const chunks = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    if (length > 256 * 1024) fail(413, '提交内容过大')
    chunks.push(chunk)
  }
  let data
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    fail(400, 'JSON 格式错误')
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, '请提交 JSON 对象')
  return data
}

export function createApp(env = process.env) {
  const config = configuration(env)
  const { demo, readOnly, source, base, snapshot } = config
  const files = staticFiles(join(root, 'public'))
  mkdirSync(config.dir, { recursive: true, mode: 0o700 })
  const initial = demo || source === 'preview' ? demoState : emptyState
  const store = openStore(join(config.dir, source + '.sqlite'), source, initial)
  let auth
  try {
    auth = identities(config, demoUsers, store)
  } catch (error) {
    store.close()
    throw error
  }
  const { users } = auth
  const session = (user) => ({ demo, user, readOnly, source, ...(demo && { users }) })
  function readSnapshot() {
    try {
      const value = JSON.parse(readFileSync(snapshot, 'utf8').replace(/^\uFEFF/, ''))
      return value?.version === 2 ? validateRecords(value, users) : validateSnapshot(value, users)
    } catch {
      fail(503, '业务快照不可用，请检查数据同步及人员映射')
    }
  }
  function stateFor(user) {
    const state = snapshot ? readSnapshot() : store.read()
    if (!readOnly) return view(state, user, users)
    if (snapshot && state.version === 2) return recordsView(state, user, users)
    return publishedView(state, user, users)
  }

  const server = createServer({ requestTimeout: 30000 }, async (req, res) => {
    const json = (body, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(body))
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
    )
    try {
      if (config.mode === 'local' && 'http://' + req.headers.host !== config.origin) fail(403, '本地入口不匹配')
      const path = req.url.split('?')[0]
      if (base !== '/' && path === base.slice(0, -1) && req.method === 'GET') {
        res.writeHead(308, { Location: base })
        return res.end()
      }
      if (!path.startsWith(base)) fail(404, '页面不存在')
      const route = path.slice(base.length)
      const token = auth.token(req)
      if (req.method === 'GET' || req.method === 'HEAD') {
        if (route === 'healthz') {
          if (!store.check()) fail(503, '数据库不可用')
          if (snapshot) return json({ ok: true, syncedAt: readSnapshot().syncedAt })
          return json({ ok: true })
        }
        if (route === 'api/session') return json(session(auth.identify(token)))
        if (route === 'api/users') return json(auth.listUsers(token))
        if (route === 'api/state') {
          const user = auth.identify(token)
          if (!user) fail(401, '请重新登录')
          if (user.mustChangePassword) fail(403, '请先修改初始口令')
          return json(stateFor(user))
        }
        const file = files.get(route || 'index.html')
        if (!file) fail(404, '页面不存在')
        res.writeHead(200, { 'Content-Type': file.type + '; charset=utf-8' })
        return res.end(file.bytes)
      }
      if (req.method !== 'POST') fail(405, '不支持此请求方法')
      const data = await readJson(req, config.origin)
      if (route === 'api/login') {
        const login = await auth.login(token, data)
        res.setHeader('Set-Cookie', login.cookie)
        return json(session(login.user))
      }
      if (route === 'api/logout') {
        res.setHeader('Set-Cookie', auth.logout(token))
        return json(session(null))
      }
      if (route === 'api/users') return json(await auth.manageUser(token, data))
      if (route === 'api/password') {
        const result = await auth.changePassword(token, data)
        res.setHeader('Set-Cookie', auth.logout(token))
        return json(result)
      }
      if (route !== 'api/action') fail(404, '操作不存在')
      const user = auth.identify(token)
      if (!user) fail(401, '请重新登录')
      if (user.mustChangePassword) fail(403, '请先修改初始口令')
      if (readOnly) fail(403, '当前数据源只读')
      if (
        typeof data.requestId !== 'string' ||
        !/^[\w.:-]{1,128}$/.test(data.requestId) ||
        typeof data.type !== 'string'
      )
        fail(400, '缺少有效的请求编号或操作类型')
      const updated = store.change(user.id, data, (state) => mutate(state, user, users, data))
      return json(view(updated, user, users))
    } catch (error) {
      if (res.headersSent) return res.destroy()
      if (error.status >= 400 && error.status <= 599) return json({ error: error.message }, error.status)
      return json({ error: '暂时无法访问数据，请稍后重试' }, 500)
    }
  })
  server.once('close', store.close)
  return server
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const port = Number(process.env.PORT || 3180)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT 不合法')
  const { host, base, source } = configuration(process.env)
  const server = createApp()
  server.listen(port, host, () => console.log('订单工作台', source, host, port, base))
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close())
}
