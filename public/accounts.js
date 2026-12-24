import { h, btn, options, roles, brand, icon } from './ui.js'

export const hasAccounts = (s) => ['snapshot', 'standalone', 'local'].includes(s.source)
const passwordField = (label, name, complete = 'new-password') =>
  `<label>${label}<input type="password" name="${name}" minlength="12" maxlength="256" required autocomplete="${complete}"></label>`
const submit = (text) => `<button class="btn accent" type="submit">${text}</button>`

export function passwordForm(user, forced = false) {
  const inner = `<form id="change-password" class="stack">
    <p class="muted">账号 ${h(user.id)} · 设置 12 至 256 位新口令，修改后需重新登录。</p>
    <input type="hidden" name="username" value="${h(user.id)}" autocomplete="username">
    ${passwordField(forced ? '初始口令' : '当前口令', 'currentPassword', 'current-password')}
    ${passwordField('新口令', 'password')}
    ${passwordField('再次输入新口令', 'repeat')}
    ${submit('保存并重新登录')}
    ${forced ? btn('logout', '退出登录', 'btn') + '<div role="alert"></div>' : ''}
  </form>`
  return forced
    ? `<div class="login-shell"><div class="login-card">${brand}<h1>首次登录，请修改口令</h1>${inner}</div></div>`
    : inner
}

export function userDirectory(users, self, notice = '') {
  return `<section class="stack">
    ${notice ? '<div class="notice info" role="status">' + h(notice) + '</div>' : ''}
    <div class="access-head">
      <span class="muted">已启用 ${users.filter(u => u.enabled).length} / ${users.length} 个账号</span>
      ${btn('user-create', icon('plus', 15) + '新增用户', 'btn accent sm')}
    </div>
    <label>查找用户<input type="search" id="user-search" placeholder="输入姓名、账号或岗位"></label>
    <div class="access-list">${users.map(u => {
      const me = u.id === self
      const tag = me ? '本人' : u.locked ? '仅做人员映射' : !u.enabled ? '已停用' : u.mustChangePassword ? '待改密' : '正常'
      const attr = 'data-id="' + h(u.id) + '"'
      return `<article class="access-user">
        <div class="access-head"><strong>${h(u.name)}</strong><span class="chip ${!u.enabled ? 'neutral' : u.mustChangePassword ? 'warn' : 'done'}">${tag}</span></div>
        <div class="access-head"><span class="muted">${h(roles[u.role])} · <span class="mono">${h(u.id)}</span></span>
          ${!me && !u.locked ? '<div class="access-buttons">' +
            (u.enabled ? btn('user-reset', '重置口令', 'btn sm', attr) : '') +
            btn(u.enabled ? 'user-disable' : 'user-enable', u.enabled ? '停用' : '启用', u.enabled ? 'btn danger-btn sm' : 'btn sm', attr) + '</div>' : ''}
        </div></article>`
    }).join('')}</div>
    <p class="muted" id="no-users" hidden>没有匹配的用户</p>
  </section>`
}

export const labels = {create:'新增用户',reset:'重置口令',disable:'停用账号',enable:'启用账号'}

export function editUser(type, u) {
  const adding = type === 'create'
  const password = adding || type === 'reset'
  return `<form id="manage-user" class="stack" data-type="${type}">
    ${adding
      ? `<label>账号<input name="id" maxlength="80" required autocomplete="off" placeholder="与已确认的人员标识一致"></label>
         <label>显示姓名<input name="name" maxlength="80" required></label>
         <label>岗位<select name="role" required>${options([['','请选择岗位'],...Object.entries(roles)])}</select></label>
         <div class="notice">请核对人员映射和岗位。账号与岗位创建后固定，管理岗位可查看全部正式订单。</div>`
      : `<input type="hidden" name="id" value="${h(u.id)}"><div><strong>${h(u.name)}</strong> · ${h(roles[u.role])} · ${h(u.id)}</div>`}
    ${password ? `<div class="access-head"><span>初始口令</span>${btn('generate-password','生成随机口令','btn sm')}</div>
       <input aria-label="初始口令" type="password" name="password" minlength="12" maxlength="256" autocomplete="new-password" placeholder="至少 12 个字符" required>
       <label class="inline"><input type="checkbox" id="show-issued">显示口令</label>
       <div class="notice info">仅在本次设置时可见，请先妥善保存并单独交付本人。下次登录必须改密。</div>`
      : `<div class="notice">${type === 'disable' ? '该用户的现有登录将立即失效，保留历史订单中的人员关联。' : '该用户可以重新登录并查看其岗位权限内的订单。'}</div>`}
    <div class="access-buttons">${btn('users','返回列表','btn')}${submit('确认' + labels[type])}</div>
  </form>`
}
