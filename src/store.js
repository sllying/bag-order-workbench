import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

export const digest = (value) => createHash('sha256').update(value).digest('hex')

// Each successful action and its idempotency key are a single SQLite commit.
// The state document remains private. Only the domain layer creates user views.
export function openStore(file, mode, initial) {
  const db = new DatabaseSync(file)
  function transaction(work) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = work()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  try {
    db.exec('PRAGMA busy_timeout=5000')
    transaction(() => {
      const version = db.prepare('PRAGMA user_version').get().user_version
      if (version === 0) {
        if (db.prepare("SELECT name FROM sqlite_master WHERE type='table'").get()) {
          throw new Error('目标数据库已有其他表，拒绝初始化')
        }
        db.exec(`
          CREATE TABLE workspace (
            id INTEGER PRIMARY KEY CHECK(id=1), mode TEXT NOT NULL, data TEXT NOT NULL
          );
          CREATE TABLE requests (
            actor TEXT NOT NULL, rid TEXT NOT NULL, signature TEXT NOT NULL,
            PRIMARY KEY(actor,rid)
          );
          CREATE TABLE sessions (
            token_hash TEXT PRIMARY KEY, actor TEXT NOT NULL,
            identity_hash TEXT NOT NULL, expires INTEGER NOT NULL
          );
          PRAGMA user_version=1;
        `)
        db.prepare('INSERT INTO workspace VALUES (1,?,?)').run(mode, JSON.stringify(initial()))
      } else if (version !== 1 && version !== 2) {
        throw new Error('数据库版本不兼容，请核对代码版本和备份')
      }
      if (db.prepare('SELECT mode FROM workspace WHERE id=1').get()?.mode !== mode) {
        throw new Error('数据目录与运行模式不符')
      }
      if (version < 2 && ['local', 'snapshot', 'standalone'].includes(mode)) {
        db.exec(`
          CREATE TABLE accounts (
            id TEXT PRIMARY KEY, source TEXT NOT NULL CHECK(source IN ('file','managed')),
            name TEXT, role TEXT, enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
            password_hash TEXT, file_hash TEXT, must_change INTEGER NOT NULL DEFAULT 0 CHECK(must_change IN (0,1)),
            CHECK(source='file' OR (name IS NOT NULL AND role IS NOT NULL AND password_hash IS NOT NULL))
          );
          CREATE TABLE account_events (
            at TEXT NOT NULL, actor TEXT NOT NULL, target TEXT NOT NULL, operation TEXT NOT NULL
          );
          PRAGMA user_version=2;
        `)
      }
    })
  } catch (error) {
    db.close()
    throw error
  }

  const load = db.prepare('SELECT data FROM workspace WHERE id=1')
  const save = db.prepare('UPDATE workspace SET data=? WHERE id=1')
  const lookup = db.prepare('SELECT signature FROM requests WHERE actor=? AND rid=?')
  const record = db.prepare('INSERT INTO requests VALUES (?,?,?)')
  const findSession = db.prepare('SELECT * FROM sessions WHERE token_hash=? AND expires>?')
  const clearSession = db.prepare('DELETE FROM sessions WHERE token_hash=? OR expires<=?')
  const putSession = db.prepare('INSERT INTO sessions VALUES (?,?,?,?)')
  const read = () => JSON.parse(load.get().data)

  return {
    read,
    // Reserve identity keys even after a file account is removed. An order's
    // historical owner must never be reassigned by creating a new login.
    accountRows(fileRefs) {
      return transaction(() => {
        const reserve = db.prepare("INSERT INTO accounts(id,source) VALUES (?,'file') ON CONFLICT(id) DO NOTHING")
        const clearOverride = db.prepare(`UPDATE accounts SET password_hash=NULL,file_hash=NULL,must_change=0
          WHERE id=? AND source='file' AND file_hash IS NOT NULL AND file_hash<>?`)
        for (const [id, fingerprint] of fileRefs) {
          reserve.run(id)
          clearOverride.run(id, fingerprint)
        }
        const rows = db.prepare('SELECT * FROM accounts').all()
        if (rows.some((row) => row.source === 'managed' && fileRefs.has(row.id))) {
          throw new Error('USERS_FILE 与已创建账号的标识重复')
        }
        return rows
      })
    },
    saveAccount(actor, operation, account) {
      const { id, name, role, enabled, passwordHash, fileHash, mustChangePassword } = account
      transaction(() => {
        if (operation === 'create') {
          db.prepare(`INSERT INTO accounts(id,source,name,role,password_hash,must_change)
            VALUES (?,'managed',?,?,?,1)`).run(id, name, role, passwordHash)
        } else {
          const result = db.prepare(`UPDATE accounts SET enabled=?,password_hash=?,file_hash=?,must_change=?
            WHERE id=?`).run(Number(enabled), passwordHash ?? null, fileHash ?? null, Number(mustChangePassword), id)
          if (!result.changes) throw new Error('账号记录不存在')
        }
        db.prepare('DELETE FROM sessions WHERE actor=?').run(id)
        db.prepare('INSERT INTO account_events VALUES (?,?,?,?)').run(new Date().toISOString(), actor, id, operation)
      })
    },
    change(actor, action, apply) {
      return transaction(() => {
        const key = [actor, action.requestId]
        const signature = digest(
          JSON.stringify(action, (_key, value) =>
            value && typeof value === 'object' && !Array.isArray(value)
              ? Object.fromEntries(
                  Object.keys(value)
                    .sort()
                    .map((k) => [k, value[k]]),
                )
              : value,
          ),
        )
        const previous = lookup.get(...key)
        const state = read()
        if (previous) {
          if (previous.signature !== signature) {
            throw Object.assign(new Error('请求编号已用于其他内容，请刷新后重试'), { status: 409 })
          }
          return state
        }
        apply(state)
        save.run(JSON.stringify(state))
        record.run(...key, signature)
        return state
      })
    },
    pruneSessions(fingerprints) {
      // Remove invalidated sessions permanently, even if a disabled ID returns later.
      transaction(() => {
        db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now())
        const stale = db.prepare('DELETE FROM sessions WHERE actor=? AND identity_hash=?')
        for (const { actor, identity_hash } of db
          .prepare('SELECT DISTINCT actor,identity_hash FROM sessions')
          .all()) {
          if (fingerprints.get(actor) !== identity_hash) stale.run(actor, identity_hash)
        }
      })
    },
    session: (token) => token && findSession.get(digest(token), Date.now()),
    login(oldToken, token, actor, identityHash, expires) {
      transaction(() => {
        clearSession.run(digest(oldToken), Date.now())
        putSession.run(digest(token), actor, identityHash, expires)
      })
    },
    logout: (token) => clearSession.run(digest(token), Date.now()),
    check: () => db.prepare('SELECT id FROM workspace WHERE id=1').get()?.id === 1,
    close: () => db.close(),
  }
}
