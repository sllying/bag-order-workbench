export const h = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
export const roles = {
  director: '负责人',
  planner: '拆料排期',
  admin: '管理员',
  sales: '业务员',
  sample: '打版师傅',
  buyer: '采购跟单',
  workshop: '车间管理',
}
export const roleOptions = (list) => list.map((p) => [p.id, p.name + ' · ' + roles[p.role]])
export const options = (pairs, selected = '') =>
  pairs
    .map(
      ([val, label]) =>
        `<option value="${h(val)}" ${val === selected ? 'selected' : ''}>${h(label)}</option>`,
    )
    .join('')
export const pick = (list, id) => list.find((x) => x.id === id)
export const kind = (k) => (k === 'bulk' ? '大货' : '样品')
export const badge = (k) => `<span class="badge ${k}">${kind(k)}</span>`
export const clock = (value) =>
  new Date(value).toLocaleString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
export const short = (d) => (d ? d.slice(5).replace('-', '/') : '未定')
export const avatar = (name) =>
  name ? `<span class="avatar a${name.charCodeAt(0) % 5}">${h(Array.from(name)[0])}</span>` : ''
export const canManage = (role) => ['director', 'admin', 'planner'].includes(role)
export const canEdit = (role) => canManage(role) || role === 'sales'
export const btn = (act, label, cls = 'btn', attrs = '') =>
  `<button type="button" class="${cls}" data-go="${act}" ${attrs}>${label}</button>`
const icons = {
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  check: 'M9 4H5v17h14V4h-4 M9 2h6v4H9z M8.5 13l2.5 2.5 5-5',
  file: 'M14 2H5v20h14V7z M14 2v6h5 M9 12h6 M9 16h4',
  users: 'M3 20v-1a6 6 0 0 1 12 0v1 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 4a3 3 0 0 1 0 6 M17 13q5 1 5 7',
  image: 'M3 3h18v18H3z M3 17l5-5 5 5 4-4 4 4 M16 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  plus: 'M12 5v14 M5 12h14',
  down: 'm6 9 6 6 6-6',
  close: 'M6 6l12 12M6 18 18 6',
  arrow: 'm9 6 6 6-6 6',
  back: 'M20 12H4 M10 6l-6 6 6 6',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0 M16 16l5 5',
  bell: 'M4 17h16l-2-4V9a6 6 0 0 0-12 0v4z M10 20q2 3 4 0 M12 2v1',
  refresh: 'M20 9a8 8 0 0 0-14-3L3 9m0-5v5h5 M4 15a8 8 0 0 0 14 3l3-3m0 5v-5h-5',
  calendar: 'M3 5h18v16H3z M8 3v4m8-4v4M3 10h18 M9 15h1m4 0h1',
  warn: 'M11 4q1-2 2 0l9 15q1 2-1 2H3q-2 0-1-2z M12 10v4m0 3v.2',
  download: 'M4 16v5h16v-5 M12 3v13m-5-5 5 5 5-5',
  copy: 'M8 8h12v13H8z M15 5V3H4v13h1',
  out: 'M11 4H4v16h7 M9 12h12m-5-5 5 5-5 5',
  bag: 'M4 8h16l1 13H3z M8 9V6a4 4 0 0 1 8 0v3',
  box: 'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5v4',
  time: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l3 2',
  ok: 'm5 12 5 5 9-10',
  dot: 'M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
}
export const icon = (id, size = 18) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[id]}"/></svg>`
export const brand = '<div class="brand"><img src="mark.svg" alt="" width="34" height="34">序单</div>'
export const search = (value, placeholder) =>
  `<label class="search">${icon('search')}<input type="search" name="query" value="${h(value)}" placeholder="${placeholder}" aria-label="${placeholder}"></label>`
export const status = (t, today) =>
  t.doneAt
    ? '已完成'
    : t.due < today
      ? '已延期'
      : t.due === today
        ? '今日截止'
        : t.active
          ? '进行中'
          : '待开始'
export const empty = (text) => `<div class="blank">${icon('file', 32)}<p>${h(text)}</p></div>`
