import {
  h,
  roles,
  options,
  badge,
  clock,
  short,
  avatar,
  btn,
  icon,
  brand,
  search,
  empty,
  canManage,
  canEdit,
} from './ui.js'
import { bag } from './bags.js'

const published = (o) => o.status === 'published'
const active = (o) => published(o) && o.tasks.some((t) => t.active)
const todayDue = (o, today) => o.tasks.some((t) => t.active && t.due === today)
const matches = (q, ...values) => values.join(' ').toLowerCase().includes(q.trim().toLowerCase())
const pages = { board: '订单看板', tasks: '我的待办', drafts: '草稿箱', customers: '客户档案' }
export const defaults = () => ({ q: '', stage: '', role: '', issue: '', metric: '', scope: 'open' })

function stats({ orders, today }, f) {
  const doing = orders.filter(active)
  const metrics = [
    ['sample', '在做样品', 'bag', 'blue'],
    ['bulk', '在做大货', 'box', 'green'],
    ['today', '今日截止', 'time', 'gold'],
    ['risk', '异常订单', 'warn', 'red'],
  ]
  return (
    '<div class="metrics">' +
    metrics
      .map(([id, label, image, color]) => {
        const rows = doing.filter((o) => byMetric(o, id, today))
        const sub =
          id === 'risk'
            ? '已延期 ' + rows.filter((o) => o.tasks.some((t) => t.active && t.due < today)).length
            : id === 'today'
              ? '含异常 ' + rows.filter((o) => o.issue).length
              : '今日新增 ' + orders.filter((o) => o.kind === id && o.publishedDay === today).length
        return btn(
          'metric',
          `<span class="stat-icon">${icon(image, 24)}</span><span class="stat-copy">${label}<span><b>${rows.length}</b> 单</span></span><small>${sub}</small>`,
          'stat ' + color + (f.metric === id ? ' chosen' : ''),
          `data-id="${id}" aria-pressed="${f.metric === id}"`,
        )
      })
      .join('') +
    '</div>'
  )
}
function byMetric(o, id, today) {
  return !id || (id === 'today' ? todayDue(o, today) : id === 'risk' ? !!o.issue : o.kind === id)
}

export function mainPage(data, session, page, f, failed) {
  const { user, readOnly, demo } = session
  const { orders, today } = data
  const edit = canEdit(user.role)
  const board = page === 'board',
    customers = page === 'customers'
  const nav = [
    ['board', 'grid'],
    ['tasks', 'check'],
    ...(edit
      ? [
          ['drafts', 'file'],
          ['customers', 'users'],
        ]
      : []),
  ]
    .map(([id, img]) => {
      const n =
        id === 'tasks'
          ? orders.filter((o) => o.mine).length
          : id === 'drafts'
            ? orders.filter((o) => !published(o)).length
            : 0
      return btn(
        'nav',
        icon(img) + pages[id] + (n ? ' <em>' + n + '</em>' : ''),
        page === id ? 'active' : '',
        `data-id="${id}"`,
      )
    })
    .join('')
  const newBtn = customers
    ? btn('customer', icon('plus') + '添加客户', 'btn primary')
    : btn('draft', icon('plus') + '添加订单', 'btn primary')
  const preview = session.source === 'preview'
  const sync =
    (demo ? '演示库' : preview ? '虚构数据' : session.source === 'snapshot' ? '只读快照' : '独立库') +
    ' · ' +
    (failed ? '同步失败' : '最近同步') +
    ' ' +
    clock(data.syncedAt)
  const date = new Date(today + 'T12:00:00+08:00').toLocaleDateString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  })
  return `<header><div class="wrap top">${brand}<nav>${nav}</nav>
    <div class="profile">${demo ? '<span class="demo">演示模式</span>' : preview ? '<span class="demo">受限预览</span>' : readOnly ? '<span class="demo">只读</span>' : ''}
    ${btn('account', avatar(user.name) + '<span>' + h(user.name) + ' · ' + roles[user.role] + '</span>' + icon('down', 15), 'account', 'aria-label="账号与退出"')}</div>
    </div></header>
    <main class="wrap">
      <div class="heading"><div><h1>${pages[page]}</h1>
        <div class="sub"><span>${date}</span>${btn('sync', icon('refresh', 14) + h(sync), failed ? 'danger' : 'sync')}</div>
      </div>
      <div class="actions">${board ? btn('brief', icon('image') + '图片简报') : ''}${!readOnly && edit && page !== 'tasks' ? newBtn : ''}</div></div>
      ${failed ? '<div role="alert" class="notice error">同步失败，正在显示上次成功读取的数据。请刷新后再操作。</div>' : ''}
      ${board ? stats(data, f) : ''}
      <section class="panel">
      ${
        board
          ? `<div class="tabs">${[
              ['open', '进行中'],
              ['follow', '今日跟进'],
              ['closed', '已交付'],
              ['all', '全部订单'],
            ]
              .map(([val, label]) =>
                btn('scope', label, 'tab ' + (f.scope === val ? 'selected' : ''), 'data-id="' + val + '"'),
              )
              .join('')}</div>`
          : ''
      }
      ${f.scope === 'follow' ? '<div class="intro">含异常及今天到期的节点。配料起样品每天、大货每两天跟进一次。仅供人工核对，不自动通知。</div>' : ''}
      ${page === 'tasks' ? '<div class="intro">仅列出当前轮到你处理的订单，点击查看对应任务。</div>' : ''}
      ${page === 'drafts' ? '<div class="intro">草稿与已复核的订单单独保存，正式发布后计入看板。</div>' : ''}
      <div class="filters">${search(f.q, customers ? '搜索客户名称、代号' : '搜索订单号、款式、客户')}
       ${customers ? '' : filters(orders, page, f)}
       ${btn('clear', '重置', 'link reset')}
      </div>
      <div id="results"></div></section>
    </main>`
}

function filters(orders, page, f) {
  const list = orders.filter((o) => (page === 'drafts' ? !published(o) : published(o)))
  const stages = [
    ...new Set(list.flatMap((o) => [o.stage, ...o.tasks.filter((t) => t.active).map((t) => t.stage)])),
  ]
  const select = (name, label, pairs) =>
    `<select aria-label="${label}" name="${name}">${options([['', label], ...pairs], f[name])}</select>`
  if (page === 'drafts')
    return select(
      'stage',
      '全部状态',
      stages.map((s) => [s, s]),
    )
  return (
    select(
      'role',
      '全部岗位',
      Object.entries(roles).filter(([id]) => !['admin', 'director'].includes(id)),
    ) +
    select(
      'stage',
      '全部阶段',
      stages.map((s) => [s, s]),
    ) +
    select('issue', '异常筛选', [
      ['any', '有异常'],
      ['late', '已延期'],
      ['problem', '主动上报'],
      ['fine', '无异常'],
    ])
  )
}

export function results(data, session, page, f) {
  if (page === 'customers') {
    const rows = data.customers.filter((c) => matches(f.q, c.name, c.code))
    return rows.length
      ? '<div class="customers">' +
          rows
            .map(
              (c) => `<button data-go="customer" data-id="${h(c.id)}">
      <div class="cust-head">${avatar(c.name)}<div><strong>${h(c.name)}</strong><small>${h(c.code)}</small></div>${icon('arrow')}</div>
      <span>业务员 ${h(c.sales)} · 关联 ${data.orders.filter((o) => o.customerId === c.id).length} 单</span>
      <p>${h(c.note || '暂无备注')}</p></button>`,
            )
            .join('') +
          '</div>'
      : empty('暂无匹配的客户')
  }
  const { today } = data
  const rows = []
  for (const o of data.orders) {
    if ((page === 'tasks' && !o.mine) || (page === 'drafts') === published(o)) continue
    if (
      page === 'board' &&
      (f.scope === 'follow' ? !o.follow : f.scope !== 'all' && active(o) !== (f.scope === 'open'))
    )
      continue
    if (!matches(f.q, o.title, o.no, o.customer, o.style) || !byMetric(o, f.metric, today)) continue
    const open = o.tasks.filter((t) => t.active && (page !== 'tasks' || t.mine))
    const relevant = open.filter((t) => (!f.role || t.role === f.role) && (!f.stage || t.stage === f.stage))
    const urgent = (t) => t.problem || t.due < today
    if (f.issue === 'fine' && relevant.some(urgent)) continue
    const tasks = relevant
      .filter((t) => {
        if ((f.metric === 'today' && t.due !== today) || (f.metric === 'risk' && !urgent(t))) return false
        if (f.issue === 'late') return t.due < today
        if (f.issue === 'problem') return t.problem
        if (f.issue === 'any') return urgent(t)
        return true
      })
      .sort((a, b) => a.due.localeCompare(b.due))
    if (open.length && !tasks.length) continue
    if (!open.length && (f.role || (f.stage && f.stage !== o.stage) || (f.issue && f.issue !== 'fine')))
      continue
    rows.push(orderRow(o, session, page, today, f.scope, tasks))
  }
  if (!rows.length)
    return empty(
      page === 'tasks'
        ? '当前没有符合条件的待办'
        : page === 'drafts'
          ? '暂无待发布订单'
          : '没有符合条件的订单',
    )
  const drafts = page === 'drafts'
  return `<div class="table-head order-grid">${['订单 / 客户', '类型', '当前节点', '负责人', drafts ? '款式' : '未到物料 / 卡点', drafts ? '交货日' : '节点截止', '操作'].map((v) => '<span>' + v + '</span>').join('')}</div>
    ${rows.join('')}<div class="foot">共 ${rows.length} 张订单</div>`
}

function orderRow(o, session, page, today, scope, tasks) {
  const first = tasks.find((t) => t.problem || t.due < today) || tasks[0]
  const names = [...new Set(tasks.map((t) => t.owner))]
  const name = first?.owner || o.owner
  const due = first?.due
  const count = o.tasks.filter((t) => t.doneAt).length
  const done = published(o) && !tasks.length
  const percent = done
    ? 100
    : o.tasks.length === 1
      ? 8
      : Math.round(((count + 0.35) / Math.max(o.tasks.length, 1)) * 100)
  const namesMissing = tasks.filter((t) => t.specs && !t.arrivedAt).map((t) => t.label)
  const missing = namesMissing.length ? namesMissing.join('、') + ' 未到' : ''
  const issue = tasks
    .filter((t) => t.problem)
    .map((t) => (names.length > 1 ? t.owner + ' · ' : '') + t.problem)
    .join('、')
  const info =
    issue ||
    missing ||
    (tasks.some((t) => t.arrivedAt) ? '待确认收料' : !published(o) ? o.title : !o.buyer ? '待拆料分派' : '')
  const late = due && due < today
  const attrs = `data-id="${h(o.id)}"`
  const remind = canManage(session.user.role) && tasks.length && !session.readOnly
  return `<article class="order-grid order" ${attrs}>
    <button class="identity" data-go="detail" ${attrs}>${bag(o.title)}<span><strong>${h(o.no)}</strong><small>${h(o.customer)}</small></span></button>
    <div class="kind">${badge(o.kind)}</div>
    <div class="stage ${done ? 'done' : ''}"><span>${h(first?.stage || o.stage)}</span>
      ${published(o) ? `<div class="track" aria-label="已完成 ${count} 个节点"><i style="width:${percent}%"></i></div>` : ''}</div>
    <div class="owner">${avatar(name)}<span>${h(names.length > 1 ? [name, ...names.filter((n) => n !== name)].join('、') : name || '—')}</span></div>
    <div class="info ${issue || late ? 'danger' : ''}">
      ${issue ? icon('warn', 16) : ''}<div>${h(info) || '<span class="muted">无卡点</span>'}${issue && missing ? '<small>' + h(missing) + '</small>' : ''}${scope === 'follow' ? '<small>' + h(o.follow) + '</small>' : ''}</div>
    </div>
    <div class="deadline ${late ? 'danger' : due === today ? 'soon' : ''}">${due ? short(due) : published(o) ? '—' : short(o.delivery)}
      ${late ? '<small>逾期 ' + Math.round((Date.parse(today) - Date.parse(due)) / 86400000) + ' 天</small>' : due === today ? '<small>今天</small>' : ''}</div>
    <div class="row-actions">${remind ? btn('remind', icon('bell', 15) + '提醒', 'remind', attrs + ' data-task="' + h(first.id) + '"') : btn('detail', page === 'tasks' ? '处理' : '详情', 'link', attrs)}
      ${btn('detail', icon('arrow', 17), 'more', attrs + ' aria-label="打开明细"')}</div>
  </article>`
}
