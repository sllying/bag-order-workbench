import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { accountManagement, readAccounts } from './accounts.js'
import { digest } from './store.js'

const derive = promisify(scrypt)
const cost = { N: 65536, r: 8, p: 2, maxmem: 96 * 1024 * 1024 }

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 256) {
    throw Object.assign(new Error('口令长度须为 12 至 256 个字符'), { status: 400 })
  }
  const salt = randomBytes(16)
  const key = await derive(password, salt, 32, cost)
  return ['scrypt', salt.toString('hex'), key.toString('hex')].join('$')
}

export function identities(config, demoUsers, store) {
  const { demo, base, origin } = config
  // Preview retains the full synthetic assignment roster. Only configured accounts can sign in.
  const roster = config.source === 'preview' ? demoUsers : null
  const configured = demo ? demoUsers : readAccounts(config.usersFile, roster)
  const accounts = new Map(configured.map((a) => [a.id, a]))
  const users = []
  const byId = new Map()
  const fingerprints = new Map()
  function refresh() {
    // The server holds this array by reference for assignment and snapshot replay.
    // Keep disabled people available as historical owners, without login credentials.
    users.length = 0
    byId.clear()
    fingerprints.clear()
    for (const { id, name, role } of roster || accounts.values()) {
      const person = { id, name, role }
      users.push(person)
      const account = accounts.get(id)
      if (!account || account.enabled === false) continue
      byId.set(id, account.mustChangePassword ? { ...person, mustChangePassword: true } : person)
      const fingerprint = account.mustChangePassword === undefined
        ? account
        : [id, name, role, account.passwordHash, account.mustChangePassword]
      fingerprints.set(id, digest(JSON.stringify([fingerprint, base, origin, config.readOnly])))
    }
  }
  const secure = (!demo && config.mode !== 'local') || origin?.startsWith('https:')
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
  async function limited(work) {
    const now = Date.now()
    while (recent.length && recent[0] <= now - 60_000) recent.shift()
    if (pending >= 2 || recent.length >= 30) {
      throw Object.assign(new Error('登录请求过多，请稍后重试'), { status: 429 })
    }
    recent.push(now)
    pending++
    try {
      return await work()
    } finally {
      pending--
    }
  }

  async function verify(id, password) {
    if (typeof password !== 'string' || password.length > 256) return false
    const account = byId.has(id) ? accounts.get(id) : null
    const [, salt, key] = (account?.passwordHash ?? dummy).split('$')
    const computed = await limited(() => derive(password, Buffer.from(salt, 'hex'), 32, cost))
    return timingSafeEqual(computed, Buffer.from(key, 'hex')) && !!account && account === accounts.get(id)
  }

  function identify(token) {
    const session = store.session(token)
    if (session && session.identity_hash === fingerprints.get(session.actor)) {
      return byId.get(session.actor) || null
    }
    return null
  }

  const management = accountManagement({
    config,
    accounts,
    store,
    identify,
    refresh,
    verify,
    hash: (password) => limited(() => hashPassword(password)),
  })
  refresh()
  store.pruneSessions(fingerprints)

  return {
    ...management,
    identify,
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
