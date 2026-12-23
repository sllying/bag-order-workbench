import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { promisify } from 'node:util'
import { digest } from './store.js'

const derive = promisify(scrypt)
const cost = { N: 65536, r: 8, p: 2, maxmem: 96 * 1024 * 1024 }
const roles = new Set(['director', 'planner', 'admin', 'sales', 'buyer', 'sample', 'workshop'])

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 256) {
    throw new Error('口令长度须为 12 至 256 个字符')
  }
  const salt = randomBytes(16)
  const key = await derive(password, salt, 32, cost)
  return ['scrypt', salt.toString('hex'), key.toString('hex')].join('$')
}

function readAccounts(file, roster) {
  try {
    const accounts = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
    const ids = new Set()
    if (!Array.isArray(accounts) || !accounts.some((a) => a.enabled !== false)) throw new Error()
    for (const account of accounts) {
      if (roster) {
        const fixed = roster.find((user) => user.id === account.id && user.role === account.role)
        if (!fixed || (account.name !== undefined && account.name !== fixed.name)) throw new Error()
        account.name = fixed.name
      }
      const { id, name, role, passwordHash, enabled = true } = account
      if (
        typeof id !== 'string' ||
        !/^[\w.@-]{1,80}$/.test(id) ||
        ids.has(id) ||
        typeof name !== 'string' ||
        !name.trim() ||
        name.length > 80 ||
        !roles.has(role) ||
        typeof enabled !== 'boolean'
      )
        throw new Error()
      if (
        (enabled || passwordHash !== undefined) &&
        (typeof passwordHash !== 'string' || !/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{64}$/.test(passwordHash))
      ) {
        throw new Error()
      }
      ids.add(id)
    }
    return accounts
  } catch {
    throw new Error('USERS_FILE 不可读、账号格式错误或预览身份不匹配')
  }
}

export function identities(config, demoUsers, store) {
  const { demo, base, origin } = config
  // Preview retains the full synthetic assignment roster. Only configured accounts can sign in.
  const roster = config.source === 'preview' ? demoUsers : null
  const accounts = demo ? demoUsers : readAccounts(config.usersFile, roster)
  const users = (roster ?? accounts).map(({ id, name, role }) => ({ id, name, role }))
  const byId = new Map(users.map((user) => [user.id, user]))
  const active = accounts.filter((a) => a.enabled !== false)
  const fingerprints = new Map(
    active.map((a) => [a.id, digest(JSON.stringify([a, base, origin, config.readOnly]))]),
  )
  store.pruneSessions(fingerprints)
  const secure = !demo || origin?.startsWith('https:')
  const name = (secure ? '__Secure-' : '') + 'orders_' + digest(config.source + base).slice(0, 10)
  const dummy = ['scrypt', randomBytes(16).toString('hex'), randomBytes(32).toString('hex')].join('$')

  function cookie(token, seconds) {
    return (
      name +
      '=' +
      token +
      '; HttpOnly; SameSite=Strict; Path=' +
      base +
      (secure ? '; Secure' : '') +
      (seconds == null ? '' : '; Max-Age=' + seconds)
    )
  }

  // Limit concurrent memory-hard computations, including for unknown IDs.
  let pending = 0
  const recent = []
  async function verify(id, password) {
    if (typeof password !== 'string' || password.length > 256) return false
    const now = Date.now()
    while (recent.length && recent[0] <= now - 60_000) recent.shift()
    if (pending >= 2 || recent.length >= 30) {
      throw Object.assign(new Error('登录请求过多，请稍后重试'), { status: 429 })
    }
    recent.push(now)
    pending++
    try {
      const account = active.find((a) => a.id === id)
      const [, salt, key] = (account?.passwordHash ?? dummy).split('$')
      const computed = await derive(password, Buffer.from(salt, 'hex'), 32, cost)
      return timingSafeEqual(computed, Buffer.from(key, 'hex')) && !!account
    } finally {
      pending--
    }
  }

  return {
    users,
    token(req) {
      return (
        (req.headers.cookie ?? '')
          .split(';')
          .map((x) => x.trim())
          .find((x) => x.startsWith(name + '='))
          ?.slice(name.length + 1) ?? ''
      )
    },
    identify(token) {
      const session = store.session(token)
      if (session && session.identity_hash === fingerprints.get(session.actor)) {
        return byId.get(session.actor)
      }
      return null
    },
    async login(oldToken, { id, password, remember }) {
      if ((!demo && !(await verify(id, password))) || !byId.has(id)) {
        throw Object.assign(new Error('账号或口令不正确'), { status: 401 })
      }
      const token = randomBytes(32).toString('base64url')
      const seconds = remember === true ? 7 * 86400 : 12 * 3600
      store.login(oldToken, token, id, fingerprints.get(id), Date.now() + seconds * 1000)
      return { user: byId.get(id), cookie: cookie(token, remember === true ? seconds : null) }
    },
    logout(token) {
      store.logout(token)
      return cookie('', 0)
    },
  }
}
