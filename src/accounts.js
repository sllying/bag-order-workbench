import { readFileSync } from 'node:fs'
import { digest } from './store.js'

const roles = new Set(['director', 'planner', 'admin', 'sales', 'buyer', 'sample', 'workshop'])
const validId = (id) => typeof id === 'string' && /^[\w.@-]{1,80}$/.test(id)
const validName = (name) => typeof name === 'string' && name.trim() && name.length <= 80
const validHash = (hash) => typeof hash === 'string' && /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{64}$/.test(hash)
const check = (ok, status, message) => {
  if (!ok) throw Object.assign(new Error(message), { status })
}

export function readAccounts(file, roster) {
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
      if (!validId(id) || ids.has(id) || !validName(name) || !roles.has(role) || typeof enabled !== 'boolean') {
        throw new Error()
      }
      if ((enabled || passwordHash !== undefined) && !validHash(passwordHash)) throw new Error()
      ids.add(id)
    }
    return accounts
  } catch {
    throw new Error('USERS_FILE 不可读、账号格式错误或预览身份不匹配')
  }
}

// Keep credentials separate from the public assignment roster and business state.
// File identities take their name, role and hard login restrictions from the file.
export function accountManagement({ config, accounts, store, identify, refresh, hash, verify }) {
  const allowed = ['local', 'snapshot', 'standalone'].includes(config.source)
  const file = new Map(accounts)
  const refs = new Map([...file].map(([id, a]) => [id, digest(a.passwordHash || '')]))
  const reserved = new Set()
  if (allowed) {
    for (const row of store.accountRows(refs)) {
      const { id, name, role } = row
      reserved.add(id)
      const base = file.get(id)
      if (row.source === 'file' && !base) continue
      const passwordHash = row.password_hash ?? base?.passwordHash
      const enabled = base?.enabled !== false && !!row.enabled
      if ((!base && (!validId(id) || !validName(name) || !roles.has(role))) ||
          ((enabled || !base || passwordHash !== undefined) && !validHash(passwordHash))) {
        throw new Error('账号记录异常，请核对账号库和备份')
      }
      if (base && row.enabled && !row.password_hash) continue
      accounts.set(id, {
        ...(base || { id, name, role }),
        enabled,
        passwordHash,
        mustChangePassword: !!row.must_change,
      })
    }
  }

  function actor(token, adminOnly = true) {
    const user = identify(token)
    check(user, 401, '请重新登录')
    check(allowed, 403, '此模式不支持账号管理')
    if (adminOnly) check(user.role === 'admin' && !user.mustChangePassword, 403, '当前账号不能管理用户')
    return user
  }

  function listUsers(token) {
    actor(token)
    return {
      users: Array.from(accounts.values(), ({ id, name, role, enabled, mustChangePassword }) => ({
        id,
        name,
        role,
        enabled: enabled !== false,
        mustChangePassword: !!mustChangePassword,
        source: file.has(id) ? 'file' : 'managed',
        locked: file.get(id)?.enabled === false,
      })),
    }
  }

  function commit(user, type, account) {
    const { id } = account
    const override = file.has(id) && account.passwordHash !== file.get(id).passwordHash
    store.saveAccount(user.id, type, {
      ...account,
      enabled: account.enabled !== false,
      mustChangePassword: !!account.mustChangePassword,
      passwordHash: !file.has(id) || override ? account.passwordHash : null,
      fileHash: override ? refs.get(id) : null,
    })
    reserved.add(id)
    accounts.set(id, account)
    refresh()
  }

  async function manageUser(token, { type, id, name, role, password }) {
    const user = actor(token)
    check(validId(id), 400, '账号须为 1 至 80 位英文字母、数字、点、下划线、连字符或 @')
    const old = accounts.get(id)
    let account
    if (type === 'create') {
      check(!old && !reserved.has(id), 409, '账号已使用或已保留，请换用其他标识')
      const display = typeof name === 'string' ? name.trim() : ''
      check(validName(display) && !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(display), 400, '请填写有效姓名，最多 80 字')
      check(roles.has(role), 400, '请选择有效岗位')
      account = { id, name: display, role, enabled: true }
    } else {
      check(['enable', 'disable', 'reset'].includes(type), 400, '未知账号操作')
      check(old, 404, '账号不存在')
      check(user.id !== id, 403, '不能修改自己的账号状态或重置本人密码，请用个人改密')
      check(file.get(id)?.enabled !== false, 403, '该账号由配置文件禁止登录')
      if (type === 'disable' && old.role === 'admin') {
        const other = [...accounts.values()].some((a) => a.id !== id && a.role === 'admin' && a.enabled !== false)
        check(other, 409, '必须保留可登录的管理员')
      }
      account = { ...old }
      if (type !== 'reset') account.enabled = type === 'enable'
    }
    if (type === 'create' || type === 'reset') {
      account.passwordHash = await hash(password)
      account.mustChangePassword = true
      // Recheck authorisation and target after the asynchronous password derivation.
      actor(token)
      check(accounts.get(id) === old, 409, '账号已更新，请刷新后再试')
    }
    commit(user, type, account)
    return listUsers(token)
  }

  async function changePassword(token, { currentPassword, password }) {
    const user = actor(token, false)
    const old = accounts.get(user.id)
    check(await verify(user.id, currentPassword), 400, '当前口令不正确')
    check(currentPassword !== password, 400, '新口令须与当前口令不同')
    const passwordHash = await hash(password)
    actor(token, false)
    check(accounts.get(user.id) === old, 409, '账号已更新，请重新登录')
    commit(user, 'password', { ...old, passwordHash, mustChangePassword: false })
    return { ok: true }
  }

  return { listUsers, manageUser, changePassword }
}
