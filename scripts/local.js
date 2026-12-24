// Creates only local synthetic accounts, never production credentials.
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, writeFileSync, copyFileSync, constants } from 'node:fs'
import { join, resolve, relative, isAbsolute, sep } from 'node:path'
import { demoUsers } from '../src/demo.js'
import { hashPassword } from '../src/auth.js'
import { roles } from '../public/ui.js'

const root = resolve(import.meta.dirname, '..')
const dir = process.argv[2]
const port = Number(process.argv[3] || 3180)
if (!dir || !isAbsolute(dir) || !Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('用法：node scripts/local.js <仓库外新目录的绝对路径> [端口]')
}
const path = relative(root, dir)
if (!isAbsolute(path) && !path.startsWith('..' + sep)) throw new Error('目录必须位于仓库外')
if (process.env.NODE_ENV === 'production') throw new Error('本地验收脚本不能在生产环境运行')
const file = (name) => join(dir, name)
const target = ['accounts.json', 'records.json', 'local.env', '本机验收账号.md', 'data']
if (target.some(name => existsSync(file(name)))) throw new Error('验收目录已使用，请保留账号和库，直接使用 local.env 启动')
mkdirSync(dir, {recursive:true, mode:0o700})
const lines = [
  '# 序单本机验收账号', '',
  '仅用于 http://127.0.0.1:' + port + '/ 的虚构数据。严禁上传或用于其他环境。修改口令后本清单不会自动更新。', '',
  '| 岗位 | 登录账号 | 本地初始口令 |',
  '|---|---|---|',
]
const accounts = []
for (const person of demoUsers) {
  const pw = randomBytes(18).toString('base64url')
  accounts.push({...person, passwordHash: await hashPassword(pw)})
  lines.push('| ' + roles[person.role] + ' | `' + person.id + '` | `' + pw + '` |')
}
function create(name, content) {
  writeFileSync(file(name), content, {encoding:'utf8', mode:0o600, flag:'wx'})
}
copyFileSync(join(root, 'examples', 'records.json'), file('records.json'), constants.COPYFILE_EXCL)
create('accounts.json', JSON.stringify(accounts, null, 2))
create('本机验收账号.md', lines.join('\n') + '\n')
create('local.env', ['APP_MODE=local', 'HOST=127.0.0.1', 'PORT=' + port,
  'USERS_FILE=' + JSON.stringify(file('accounts.json').replaceAll('\\', '/')),
  'SNAPSHOT_FILE=' + JSON.stringify(file('records.json').replaceAll('\\', '/')),
  'DATA_DIR=' + JSON.stringify(file('data').replaceAll('\\', '/')),
  'ALLOW_WRITES=false',''].join('\n'))
console.log('已生成本地虚构订单和 ' + accounts.length + ' 个验收账号，请在指定私有目录查看。')
