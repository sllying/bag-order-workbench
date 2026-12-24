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

export const roleScopes = {
  director: '全链路订单、异常与责任人、流程变更审批、提醒与简报',
  planner: '全链路订单、拆料倒排、整单派采购、单项自办、Logo 外协管理',
  admin: '全链路进度监控、异常跟进、提醒与数据新鲜度核验',
  sales: '本人客户与订单、建单复核发布、第三方验货与发货登记',
  buyer: '仅本人获派订单的物料采购、到料登记与异常上报（隐藏客户名与尾款）',
  sample: '仅样品单的到料接收、打版、拍照与异常处理（隔离大货与敏感字段）',
  workshop: '仅大货单的到料接收、上线、日报产量与包装（隔离样品与敏感字段）',
}

export const categories = ['双肩包', '托特包', '化妆包', '斜挎包', '旅行袋', '手提袋', '水桶包', '收纳袋', '其他包袋']

export const roleOptions = (list) => list.map((p) => [p.id, p.name + ' · ' + roles[p.role]])

export const options = (pairs, selected = '') =>
  pairs
    .map(
      ([val, label]) =>
        `<option value="${h(val)}" ${String(val) === String(selected ?? '') ? 'selected' : ''}>${h(label)}</option>`,
    )
    .join('')

export const pick = (list, id) => list.find((x) => x.id === id)
export const kind = (k) => (k === 'bulk' ? '大货' : '样品')
export const badge = (k) => `<span class="chip ${k}">${kind(k)}</span>`

export const clock = (value) =>
  value
    ? new Date(value).toLocaleString('zh-CN', {
        timeZone: 'Asia/Shanghai',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '—'

export const short = (d) => (d ? d.slice(5).replace('-', '/') : '未定')

export const avatar = (name) =>
  name ? `<span class="avatar a${name.charCodeAt(0) % 5}">${h(Array.from(name)[0])}</span>` : ''

export const canManage = (role) => ['director', 'admin', 'planner'].includes(role)
export const canEdit = (role) => canManage(role) || role === 'sales'

export const btn = (act, label, cls = 'btn', attrs = '') =>
  `<button type="button" class="${cls}" data-go="${act}" ${attrs}>${label}</button>`

const icons = {
  dashboard: 'M3 13h8V3H3z M13 21h8v-6h-8z M13 3h8v8h-8z M3 21h8v-4H3z',
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  list: 'M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01',
  kanban: 'M4 4h5v16H4z M10 4h5v11h-5z M16 4h4v14h-4z',
  timeline: 'M3 6h7 M9 12h10 M6 18h8 M3 3v18',
  check: 'M9 4H5v17h14V4h-4 M9 2h6v4H9z M8.5 13l2.5 2.5 5-5',
  memo: 'M8 2v4 M16 2v4 M3 10h18 M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M9 15l2 2 4-4',
  layers: 'M12 2 2 7l10 5 10-5-10-5z M2 12l10 5 10-5 M2 17l10 5 10-5',
  file: 'M14 2H5v20h14V7z M14 2v6h5 M9 12h6 M9 16h4',
  users: 'M3 20v-1a6 6 0 0 1 12 0v1 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 4a3 3 0 0 1 0 6 M17 13q5 1 5 7',
  craft: 'M12 3l1.9 4.6L19 9.5l-4.2 3.2L16 18l-4-2.8L8 18l1.2-5.3L5 9.5l5.1-1.9z',
  shield: 'M12 3l8 3v6c0 5-3.4 8.2-8 9-4.6-.8-8-4-8-9V6z M9 12l2 2 4-4',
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
  printer: 'M6 9V3h12v6 M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2 M6 14h12v7H6z',
  sidebar: 'M3 4h18v16H3z M9 4v16',
  panel: 'M3 4h18v16H3z M15 4v16',
  maximize: 'M15 3h6v6 M9 21H3v-6 M21 3l-7 7 M3 21l7-7',
  minimize: 'M4 14h6v6 M20 10h-6V4 M14 10l7-7 M3 21l7-7',
  sun: 'M12 4v2 M12 18v2 M4 12h2 M18 12h2 M6.3 6.3l1.4 1.4 M16.3 16.3l1.4 1.4 M17.7 6.3l-1.4 1.4 M7.7 16.3l-1.4 1.4 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  moon: 'M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5z',
  trash: 'M3 6h18 M8 6V4h8v2 M6 6l1 14h10l1-14',
  edit: 'M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  repeat: 'M17 2l4 4-4 4 M3 11V9a4 4 0 0 1 4-4h14 M7 22l-4-4 4-4 M21 13v2a4 4 0 0 1-4 4H3',
  chart: 'M4 20h16 M7 16v-5 M12 16V8 M17 16v-8',
}

export const icon = (id, size = 16) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[id] || icons.dot}"/></svg>`

export const brand = '<div class="brand"><img src="mark.svg" alt="" width="24" height="24"><span>序单</span></div>'

export const search = (value, placeholder) =>
  `<label class="search-box">${icon('search', 15)}<input type="search" name="query" value="${h(value)}" placeholder="${h(placeholder)}" aria-label="${h(placeholder)}"></label>`

export const status = (t, today) =>
  t.doneAt
    ? '已完成'
    : t.due && t.due < today
      ? '已延期'
      : t.due === today
        ? '今日截止'
        : t.active
          ? '进行中'
          : '待开始'

export const glyphTone = (stage, done, urgent) => {
  if (done) return 'done'
  if (urgent) return 'danger'
  if (stage === '草稿' || stage === '待发布') return 'review'
  if (stage === '拆料排期' || stage === '到料交接') return 'warn'
  return 'active'
}

export const empty = (text, sub = '') =>
  `<div class="empty-state">${icon('file', 28)}<p>${h(text)}</p>${sub ? '<small>' + h(sub) + '</small>' : ''}</div>`
