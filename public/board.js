import {
  h,
  roles,
  roleScopes,
  categories,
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
  glyphTone,
} from './ui.js'
import { bag } from './bags.js'

const published = (o) => o.status === 'published'
const active = (o) => published(o) && (o.completed == null ? o.tasks.some((t) => t.active) : !o.completed)
const overdue = (t, today) => Boolean(t.due && t.due < today && !t.doneAt)
const urgent = (t, today) => Boolean(t.problem || overdue(t, today))
const dateKey = (due) => due || '9999-12-31'
const materialState = (t) => t.doneAt ? 'done' : t.arrivedAt ? 'handover' : t.boughtAt ? 'bought' : 'todo'
const hasRisk = (o) => Boolean(o.issue || o.batchRisk)
const todayDue = (o, today) => o.tasks.some((t) => t.active && t.due === today)
const matches = (q, ...values) => values.join(' ').toLowerCase().includes((q || '').trim().toLowerCase())

export const pageTitles = {
  overview: '运营总览',
  board: '订单看板',
  tasks: '我的待办',
  materials: '物料与采购',
  drafts: '草稿箱',
  memos: '个人备忘',
  brief: '每日简报',
  customers: '客户档案',
  vendors: '外协工艺',
  team: '团队与规则',
}

// Only the read-only workspace uses role-specific navigation. Its first entry is the home page.
export function navPages(role) {
  switch (role) {
    case 'director':
    case 'admin':
      return ['overview', 'board', 'materials']
    case 'planner':
      return ['tasks', 'overview', 'board', 'materials']
    case 'sales':
      return ['board', 'tasks']
    case 'buyer':
      return ['tasks', 'board', 'materials']
    case 'sample':
    case 'workshop':
      return ['tasks', 'board']
    default:
      return []
  }
}

export const readOnlyTitles = { overview: '今日跟进', board: '订单看板', tasks: '我的待办', materials: '物料与采购', brief: '每日简报' }

export const defaults = () => ({
  q: '',
  stage: '',
  role: '',
  issue: '',
  category: '',
  metric: '',
  scope: 'open',
  view: 'list',
  matStatus: '',
  memoScope: 'open',
  briefScope: 'all',
  briefTheme: 'light',
})

function byMetric(o, id, today) {
  return !id || (id === 'today' ? todayDue(o, today) : id === 'risk' ? hasRisk(o) : o.kind === id)
}

function statsStrip({ orders, today }, f) {
  const doing = orders.filter(active)
  const metrics = [
    ['sample', '在做样品', 'bag'],
    ['bulk', '在做大货', 'box'],
    ['today', '今日截止', 'time'],
    ['risk', '异常订单', 'warn'],
  ]
  return `<div class="metrics-grid">${metrics
    .map(([id, label, img]) => {
      const rows = doing.filter((o) => byMetric(o, id, today))
      const sub =
        id === 'risk'
          ? '已延期 ' + rows.filter((o) => o.tasks.some((t) => t.active && t.due < today)).length + ' 单'
          : id === 'today'
            ? '含异常 ' + rows.filter((o) => o.issue).length + ' 单'
            : '今日新增 +' + orders.filter((o) => o.kind === id && o.publishedDay === today).length
      return btn(
        'metric',
        `<div class="metric-top"><span class="metric-label">${label}</span><span class="metric-icon">${icon(img, 16)}</span></div>
         <div class="metric-val-row"><span class="metric-val num ${id === 'risk' && rows.length ? 'has-risk' : ''}">${rows.length}</span><span class="metric-unit">单</span></div>
         <div class="metric-sub"><span>${sub}</span></div>`,
        'metric-card ' + id + (f.metric === id ? ' chosen' : ''),
        `data-id="${id}" aria-pressed="${f.metric === id}"`,
      )
    })
    .join('')}</div>`
}

function collectMaterials(orders, today) {
  const list = []
  for (const o of orders) {
    if (!published(o)) continue
    for (const t of o.tasks) {
      if (!t.specs) continue
      const state = materialState(t)
      const late = overdue(t, today)
      list.push({ order: o, task: t, state, late })
    }
  }
  return list.sort((a, b) => Number(b.late) - Number(a.late) || dateKey(a.task.due).localeCompare(dateKey(b.task.due)))
}

export function filterOrders(data, page, f) {
  const { today } = data
  const out = []
  for (const o of data.orders) {
    if ((page === 'tasks' && !o.mine) || (page === 'drafts') === published(o)) continue
    if (
      page === 'board' &&
      (f.scope === 'follow' ? !o.follow : f.scope !== 'all' && active(o) !== (f.scope === 'open'))
    )
      continue
    if (f.category && o.category !== f.category) continue
    if (!matches(f.q, o.title, o.no, o.customer, o.style, o.category) || !byMetric(o, f.metric, today)) continue
    const open = o.tasks.filter((t) => t.active && (page !== 'tasks' || t.mine))
    const relevant = open.filter((t) => (!f.role || t.role === f.role) && (!f.stage || t.stage === f.stage))
    const needsAttention = (t) => urgent(t, today)
    if (f.issue === 'fine' && (o.batchRisk || relevant.some(needsAttention))) continue
    if (f.issue === 'batch' && !o.batchRisk) continue
    const tasks = relevant
      .filter((t) => {
        if ((f.metric === 'today' && t.due !== today) || (f.metric === 'risk' && !o.batchRisk && !needsAttention(t))) return false
        if (f.issue === 'late') return overdue(t, today)
        if (f.issue === 'problem') return t.problem
        if (f.issue === 'any') return o.batchRisk || needsAttention(t)
        return true
      })
      .sort((a, b) => Number(needsAttention(b)) - Number(needsAttention(a)) || dateKey(a.due).localeCompare(dateKey(b.due)))
    if (open.length && !tasks.length) continue
    if (!open.length && (f.role || (f.stage && f.stage !== o.stage) ||
      (f.issue && f.issue !== 'fine' && !(o.batchRisk && ['any', 'batch'].includes(f.issue))))) continue
    out.push({ order: o, tasks })
  }
  if (f.scope === 'follow' || page === 'tasks') {
    const priority = ({ order, tasks }) => {
      if (tasks.some((t) => urgent(t, today))) return 0
      if (order.batchRisk) return 1
      if (tasks.some((t) => t.due === today)) return 2
      return 3
    }
    out.sort((a, b) => priority(a) - priority(b) || dateKey(a.tasks[0]?.due).localeCompare(dateKey(b.tasks[0]?.due)))
  }
  return out
}

function sidebarMarkup(data, session, page) {
  const { user, readOnly } = session
  const { orders, today } = data
  const edit = canEdit(user.role)
  const manage = canManage(user.role)
  const myCount = orders.filter((o) => o.mine).length
  const draftCount = orders.filter((o) => !published(o)).length
  const matPending = collectMaterials(orders, today).filter((m) => m.state !== 'done').length
  const memoPending = (data.memos || []).filter((m) => !m.done).length
  const riskCount = orders.filter((o) => active(o) && hasRisk(o)).length
  const pendingSuggest = (data.suggestions || []).filter((s) => s.status === 'pending').length

  const navItem = (id, img, count = 0, tone = '') =>
    btn(
      'nav',
      icon(img, 15) +
        '<span>' +
        (readOnly ? readOnlyTitles : pageTitles)[id] +
        '</span>' +
        (count ? `<span class="nav-badge ${tone}">${count}</span>` : ''),
      'nav-item' + (page === id || (readOnly && page === 'brief' && id === 'overview') ? ' active' : ''),
      `data-id="${id}"`,
    )

  const shortcuts = {
    overview: ['dashboard', orders.filter((o) => published(o) && o.follow).length, 'alert'],
    board: ['grid'],
    tasks: ['check', myCount, 'accent'],
    materials: ['layers', matPending],
  }
  return `<aside class="sidebar" aria-label="主导航">
    <div class="sidebar-head">
      ${brand}
      ${btn('toggle-sidebar', icon('sidebar', 16), 'icon-btn', 'aria-label="收起侧栏" title="折叠侧栏 ([)"')}
    </div>
    <div class="sidebar-actions">
      <button type="button" class="cmdk-trigger" data-go="cmdk" aria-label="打开全局快捷搜索">
        ${icon('search', 14)}<span>快捷搜索与命令…</span><kbd>Ctrl K</kbd>
      </button>
      ${!readOnly && edit ? btn('draft', icon('plus', 15) + '添加订单', 'btn primary sidebar-create-btn') : ''}
    </div>
    <nav class="sidebar-nav scroll-y">
      ${readOnly
        ? `<div class="nav-list">${navPages(user.role).map((id) => navItem(id, ...shortcuts[id])).join('')}</div>`
        : `<div>
        <div class="nav-group-label"><span>工作台</span></div>
        <div class="nav-list">
          ${navItem('overview', 'dashboard')}
          ${navItem('board', 'grid', riskCount, riskCount ? 'alert' : '')}
          ${navItem('tasks', 'check', myCount, myCount ? 'accent' : '')}
          ${navItem('memos', 'memo', memoPending)}
        </div>
      </div>
      <div>
        <div class="nav-group-label"><span>供应链与交付</span></div>
        <div class="nav-list">
          ${navItem('materials', 'layers', matPending)}
          ${edit ? navItem('drafts', 'file', draftCount) : ''}
          ${navItem('brief', 'image')}
        </div>
      </div>
      <div>
        <div class="nav-group-label"><span>档案与治理</span></div>
        <div class="nav-list">
          ${edit ? navItem('customers', 'users') : ''}
          ${manage ? navItem('vendors', 'craft') : ''}
          ${navItem('team', 'shield', manage ? pendingSuggest : 0)}
        </div>
      </div>`}
    </nav>
    <div class="sidebar-foot">
      <button type="button" class="user-pill" data-go="account" aria-label="账号与设置">
        ${avatar(user.name)}
        <span class="user-meta"><strong>${h(user.name)}</strong><small>${h(roles[user.role])}</small></span>
      </button>
      <button type="button" class="icon-btn theme-toggle" data-go="theme-toggle" aria-label="切换浅色或深色主题" title="切换深浅主题">
        <span class="icon-sun">${icon('sun', 16)}<span class="visually-hidden">切换至浅色</span></span>
        <span class="icon-moon">${icon('moon', 16)}<span class="visually-hidden">切换至深色</span></span>
      </button>
    </div>
  </aside>`
}

export function mainPage(data, session, page, f, failed, uiState = {}) {
  const { user, readOnly } = session
  const { orders, today } = data
  const edit = canEdit(user.role)
  const manage = canManage(user.role)
  const title = (readOnly ? readOnlyTitles : pageTitles)[page] || '订单工作台'
  const syncText = (failed ? '同步失败' : '最近同步') + ' ' + (data.syncedAt ? clock(data.syncedAt) : '时间未知')
  const dateLabel = new Date(today + 'T12:00:00+08:00').toLocaleDateString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  })

  const openCount = orders.filter(active).length
  const followCount = orders.filter((o) => published(o) && o.follow).length
  const closedCount = orders.filter((o) => published(o) && !active(o)).length
  const allCount = orders.filter(published).length

  const shellClasses = [
    'shell',
    readOnly ? 'readonly-workspace' : '',
    uiState.sidebarCollapsed ? 'sidebar-collapsed' : '',
    uiState.mobileNavOpen ? 'mobile-nav-open' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const headerActions = () => {
    if (readOnly) {
      if (page === 'overview') return btn('nav', icon('image', 15) + '每日简报', 'btn', 'data-id="brief"')
      if (page === 'brief') return btn('nav', icon('back', 15) + '今日跟进', 'btn', 'data-id="overview"')
      if (page !== 'board' && page !== 'materials') return ''
      const action = page === 'board' ? 'export-orders-csv' : 'export-materials-csv'
      return `<details class="export-menu">
        <summary class="btn">更多 ${icon('down', 14)}</summary>
        ${btn(action, icon('download', 14) + '导出当前结果 CSV', 'btn', failed ? 'disabled title="同步失败，请先刷新"' : '')}
      </details>`
    }
    if (page === 'customers') return !readOnly && edit ? btn('customer', icon('plus', 15) + '添加客户', 'btn primary') : ''
    if (page === 'vendors') return !readOnly && manage ? btn('vendor', icon('plus', 15) + '添加外协', 'btn primary') : ''
    if (page === 'board' || page === 'overview') {
      return (
        btn('nav', icon('image', 15) + '图片简报', 'btn', 'data-id="brief"') +
        (page === 'board' ? btn('export-orders-csv', icon('download', 15) + '导出 CSV', 'btn') : '') +
        (!readOnly && edit ? btn('draft', icon('plus', 15) + '添加订单', 'btn primary') : '')
      )
    }
    if (page === 'materials') return btn('export-materials-csv', icon('download', 15) + '导出物料表', 'btn')
    if (page === 'drafts') return !readOnly && edit ? btn('draft', icon('plus', 15) + '添加订单', 'btn primary') : ''
    return ''
  }

  const viewSwitcher =
    page === 'board'
      ? `<div class="segmented" role="group" aria-label="视图切换">
          ${[
            ['list', 'list', '列表'],
            ['kanban', 'kanban', '看板'],
            ['timeline', 'timeline', '排期'],
          ]
            .map(([id, img, label]) =>
              btn('view', icon(img, 14) + label, f.view === id ? 'active' : '', `data-id="${id}" aria-pressed="${f.view === id}"`),
            )
            .join('')}
        </div>`
      : ''

  const showOrderFilters = ['board', 'tasks', 'drafts'].includes(page)

  return `<div class="${shellClasses}">
    ${sidebarMarkup(data, session, page)}
    <div class="sidebar-scrim" data-go="close-mobile-nav" aria-hidden="true"></div>
    <div class="main-col">
      <header class="topbar">
        <div class="topbar-left">
          ${btn('toggle-sidebar', icon('sidebar', 16), 'icon-btn', 'aria-label="切换导航栏"')}
          <div class="breadcrumb">
            <span class="crumb-root">序单</span>
            <span class="crumb-sep">/</span>
            <span class="crumb-current">${h(title)}</span>
          </div>
        </div>
        <div class="topbar-right">
          ${viewSwitcher}
          ${readOnly ? '<span class="read-only-tag">只读</span>' : ''}
          <button type="button" class="sync-pill ${failed || !data.syncedAt ? 'failed' : ''}" data-go="sync" title="立即刷新同步状态">
            <span class="sync-dot"></span>
            ${icon('refresh', 13)}
            <span class="sync-text">${h(syncText)}</span>
          </button>
          ${btn('toggle-inspector', icon('panel', 16), 'icon-btn' + (uiState.inspectorOpen ? ' active' : ''), 'aria-label="切换右侧检查器" title="切换详情面板 (])"')}
        </div>
      </header>

      <main class="workspace scroll-y">
        <div class="workspace-inner">
          <div class="page-head">
            <div>
              <h1>${h(title)}</h1>
              <div class="page-sub">
                <span>${dateLabel}</span>
                <span class="muted">${h(syncText)}</span>
              </div>
            </div>
            <div class="page-actions">${headerActions()}</div>
          </div>

          ${failed ? '<div role="alert" class="notice error">同步失败，正在显示上次成功读取的数据。请刷新后再操作。</div>' : ''}
          ${!readOnly && (page === 'board' || page === 'overview') ? statsStrip(data, f) : ''}
          ${readOnly && page === 'overview' ? followSummary(data) : ''}
          ${readOnly && page === 'materials' ? materialSearch(f) : ''}

          ${
            showOrderFilters
              ? `<section class="card">
                  ${
                    page === 'board'
                      ? `<div class="tabbar" role="tablist" aria-label="订单范围">
                          ${[
                            ['open', '进行中', openCount],
                            ['follow', '今日跟进', followCount],
                            ['closed', '已交付', closedCount],
                            ['all', '全部订单', allCount],
                          ]
                            .map(([val, label, cnt]) =>
                              btn(
                                'scope',
                                `${label}<span class="tab-count">${cnt}</span>`,
                                'tab' + (f.scope === val ? ' selected' : ''),
                                `role="tab" aria-selected="${f.scope === val}" data-id="${val}"`,
                              ),
                            )
                            .join('')}
                        </div>`
                      : ''
                  }
                  ${!readOnly && f.scope === 'follow' && page === 'board' ? '<div class="notice" style="margin:12px 16px 0">含异常及今天到期的节点。配料起样品每天、大货每两天跟进一次。仅供人工核对，不自动通知。</div>' : ''}
                  ${!readOnly && page === 'tasks' ? '<div class="notice" style="margin:12px 16px 0">仅列出当前轮到你处理的订单节点，点击任意行可在右侧面板直接推进。</div>' : ''}
                  ${page === 'drafts' ? '<div class="notice" style="margin:12px 16px 0">草稿与已复核订单单独存放，正式发布后才计入正式看板和每日简报。</div>' : ''}
                  <div class="filters">
                    ${search(f.q, '搜索订单号、款式、客户、品类')}
                    ${orderFilters(orders, page, f, readOnly)}
                    ${btn('clear', '重置', 'btn ghost sm')}
                  </div>
                  <div id="results"></div>
                </section>`
              : `<div id="results"></div>`
          }
        </div>
      </main>
    </div>

    <aside id="inspector" class="inspector ${uiState.inspectorOpen ? 'open' : ''} ${uiState.inspectorMaximized ? 'maximized' : ''}" aria-label="详情检查器" ${uiState.inspectorOpen ? '' : 'aria-hidden="true"'}>
      <div class="inspector-grip" id="inspector-grip" title="拖拽调整宽度，双击恢复默认"></div>
      <div class="inspector-head">
        <div class="inspector-head-title" id="inspector-title">${icon('panel', 15)}<span>详情检查器</span></div>
        <div class="inspector-head-actions">
          ${btn('maximize-inspector', icon(uiState.inspectorMaximized ? 'minimize' : 'maximize', 15), 'icon-btn', 'aria-label="放大或还原面板"')}
          ${btn('close-inspector', icon('close', 16), 'icon-btn', 'aria-label="关闭检查器"')}
        </div>
      </div>
      <div class="inspector-body scroll-y" id="inspector-body"></div>
    </aside>
  </div>`
}

function orderFilters(orders, page, f, readOnly) {
  const list = orders.filter((o) => (page === 'drafts' ? !published(o) : published(o)))
  const stages = [...new Set(list.flatMap((o) => {
    const mine = readOnly && page === 'tasks'
    const current = o.tasks.filter((t) => t.active && (!mine || t.mine)).map((t) => t.stage)
    return mine ? current : [o.stage, ...current]
  }).filter(Boolean))]
  const sel = (name, label, pairs) => {
    if (f[name] && !pairs.some(([id]) => id === f[name])) pairs.push([f[name], f[name] + ' · 暂无匹配'])
    return `<select aria-label="${label}" name="${name}">${options([['', label], ...pairs], f[name])}</select>`
  }
  const catSel = sel(
    'category',
    '全部品类',
    (readOnly ? [...new Set(list.map((o) => o.category).filter(Boolean))] : categories).map((c) => [c, c]),
  )
  if (page === 'drafts') {
    return (
      catSel +
      sel(
        'stage',
        '全部状态',
        stages.map((s) => [s, s]),
      )
    )
  }
  const roleFilter = readOnly && page === 'tasks' ? '' : sel(
    'role',
    '全部岗位',
    Object.entries(roles).filter(([id]) => !['admin', 'director'].includes(id)),
  )
  const metricFilter = readOnly ? sel('metric', '全部范围', [
    ['sample', '样品'], ['bulk', '大货'], ['today', '今日截止'], ['risk', '风险订单'],
  ]) : ''
  return (
    metricFilter +
    catSel +
    roleFilter +
    sel(
      'stage',
      '全部阶段',
      stages.map((s) => [s, s]),
    ) +
    sel('issue', '异常筛选', [
      ['any', '有异常'],
      ['late', '已延期'],
      ['problem', '主动上报'],
      ...(readOnly ? [['batch', '分批提醒']] : []),
      ['fine', '无异常'],
    ])
  )
}

function followSummary(data) {
  const doing = data.orders.filter(active)
  const stats = [
    ['sample', '在做样品'],
    ['bulk', '在做大货'],
    ['today', '今日截止'],
    ['risk', '异常与分批提醒'],
  ]
  return `<div class="follow-summary">
    ${stats.map(([id, label]) => {
      const count = doing.filter((o) => byMetric(o, id, data.today)).length
      return btn('metric', `<span>${label}</span><strong>${count}</strong> 单`, id + (count ? ' nonzero' : ''), `data-id="${id}"`)
    }).join('')}
  </div>`
}

function renderFollowQueue(data, session, uiState) {
  const f = { ...defaults(), scope: 'follow' }
  const items = filterOrders(data, 'board', f)
  const pending = Number.isSafeInteger(data.pendingCount) ? data.pendingCount + ' 单' : '暂无法统计'
  return `<section class="card">
    <div class="card-head">
      <h2 class="card-title">待跟进 · ${items.length} 单</h2>
      ${btn('nav', '筛选跟进订单' + icon('arrow', 14), 'link-btn', 'data-id="board" data-scope="follow"')}
    </div>
    ${items.length ? readOnlyList(items, session, data.today, f, uiState) : empty('今日暂无待跟进订单')}
    <div class="list-foot">
      <span>待核对订单 · ${pending}</span>
      ${btn('nav', '查看全部订单' + icon('arrow', 14), 'link-btn', 'data-id="board" data-scope="all"')}
    </div>
  </section>`
}

function renderOverview(data, session) {
  const { orders, today } = data
  const doing = orders.filter(active)
  const stageOrder = ['拆料排期', '采购到料', '到料交接', 'Logo 工艺', '打版', '生产上线', '样品拍照', '包装', '第三方验货', '寄样', '发货']
  const stageMap = new Map(stageOrder.map((s) => [s, { sample: 0, bulk: 0 }]))
  for (const o of doing) {
    const slot = stageMap.get(o.stage) || { sample: 0, bulk: 0 }
    slot[o.kind] += 1
    stageMap.set(o.stage, slot)
  }
  const stageRows = [...stageMap.entries()].filter(([, v]) => v.sample + v.bulk > 0)
  const maxStage = Math.max(1, ...stageRows.map(([, v]) => v.sample + v.bulk))

  const urgentOrders = doing
    .filter((o) => o.issue || todayDue(o, today))
    .sort((a, b) => Number(!!b.issue) - Number(!!a.issue) || (a.due || '9').localeCompare(b.due || '9'))
    .slice(0, 6)

  const materials = collectMaterials(orders, today).filter((m) => m.state !== 'done').slice(0, 6)

  const recentEvents = orders
    .flatMap((o) => (o.history || []).slice(0, 2).map((ev) => ({ ...ev, no: o.no, title: o.title, orderId: o.id })))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 7)

  const pendingMemos = (data.memos || []).filter((m) => !m.done).slice(0, 5)

  return `<div class="dash-grid">
    <section class="card span-7">
      <div class="card-head">
        <div class="card-title">${icon('chart', 15)}各环节订单分布</div>
        ${btn('nav', '查看全部订单', 'link-btn', 'data-id="board" data-scope="all"')}
      </div>
      <div class="card-body">
        ${
          stageRows.length
            ? `<div class="funnel-list">${stageRows
                .map(([stage, v]) => {
                  const total = v.sample + v.bulk
                  const sPct = Math.round((v.sample / maxStage) * 100)
                  const bPct = Math.round((v.bulk / maxStage) * 100)
                  return `<div class="funnel-row">
                    <span class="funnel-name">${h(stage)}</span>
                    <div class="funnel-bar-track" title="样品 ${v.sample} 单，大货 ${v.bulk} 单">
                      <span class="funnel-bar-sample" style="width:${sPct}%"></span>
                      <span class="funnel-bar-bulk" style="width:${bPct}%"></span>
                    </div>
                    <span class="funnel-count">${total} 单</span>
                  </div>`
                })
                .join('')}</div>
                <div class="funnel-legend">
                  <span class="dot-legend"><i style="background:var(--accent)"></i>样品单</span>
                  <span class="dot-legend"><i style="background:var(--success)"></i>大货单</span>
                </div>`
            : empty('当前暂无进行中的正式订单')
        }
      </div>
    </section>

    <section class="card span-5">
      <div class="card-head">
        <div class="card-title">${icon('warn', 15)}今日重点跟进与异常</div>
        ${btn('nav', '进入跟进视图', 'link-btn', 'data-id="board" data-scope="follow"')}
      </div>
      <div class="card-body flush">
        ${
          urgentOrders.length
            ? urgentOrders
                .map(
                  (o) => `<button type="button" class="entity-row" data-go="detail" data-id="${h(o.id)}">
                    ${bag(o.title)}
                    <div class="entity-main">
                      <div class="entity-title"><span class="mono">${h(o.no)}</span><span>${h(o.title)}</span>${badge(o.kind)}</div>
                      <div class="entity-sub ${o.issue ? 'danger-text' : ''}">${h(o.issue || o.stage + ' · ' + o.owner + ' · 今日截止')}</div>
                    </div>
                    <span class="mono ${o.due < today ? 'danger-text' : 'warn-text'}" style="font-size:12px">${short(o.due)}</span>
                  </button>`,
                )
                .join('')
            : empty('今日暂无异常或临期卡点')
        }
      </div>
    </section>

    <section class="card span-6">
      <div class="card-head">
        <div class="card-title">${icon('layers', 15)}待齐套物料跟踪</div>
        ${btn('nav', '物料采购台账', 'link-btn', 'data-id="materials"')}
      </div>
      <div class="card-body flush">
        ${
          materials.length
            ? materials
                .map(
                  ({ order: o, task: t, state, late }) => `<button type="button" class="entity-row" data-go="detail" data-id="${h(o.id)}">
                    <div class="entity-main">
                      <div class="entity-title">
                        <span>${h(t.label)}</span>
                        <span class="chip ${state === 'handover' ? 'warn' : state === 'bought' ? 'sample' : 'neutral'}">${state === 'handover' ? '已到待接收' : state === 'bought' ? '已采购' : '待采购'}</span>
                        ${t.self ? '<span class="chip review">自办</span>' : ''}
                      </div>
                      <div class="entity-sub"><span class="mono">${h(o.no)}</span> · ${h(o.title)} · 经办 ${h(t.owner)} · ${h(t.specs.join(' / '))}</div>
                    </div>
                    <span class="mono ${late ? 'danger-text' : 'muted'}" style="font-size:12px">${short(t.due)}</span>
                  </button>`,
                )
                .join('')
            : empty('当前所有在制订单物料均已齐套交接')
        }
      </div>
    </section>

    <section class="card span-6">
      <div class="card-head">
        <div class="card-title">${recentEvents.length ? icon('time', 15) + '最近流转动态' : icon('memo', 15) + '我的待办备忘'}</div>
        ${btn('nav', recentEvents.length ? '进入个人备忘' : '全部备忘', 'link-btn', 'data-id="memos"')}
      </div>
      <div class="card-body flush">
        ${
          recentEvents.length
            ? recentEvents
                .map(
                  (ev) => `<button type="button" class="entity-row" data-go="detail" data-id="${h(ev.orderId)}">
                    <div class="entity-main">
                      <div class="entity-title"><span class="mono">${h(ev.no)}</span><span>${h(ev.by)} · ${h(ev.text)}</span></div>
                      <div class="entity-sub">${h(ev.title)}</div>
                    </div>
                    <span class="mono muted" style="font-size:11.5px">${clock(ev.at)}</span>
                  </button>`,
                )
                .join('')
            : pendingMemos.length
              ? pendingMemos
                  .map(
                    (m) => `<div class="entity-row">
                      <div class="entity-main"><div class="entity-title">${h(m.title)}</div><div class="entity-sub">${h(m.dueDate || '未设日期')} ${h(m.dueTime)}</div></div>
                    </div>`,
                  )
                  .join('')
              : empty('暂无最近动态')
        }
      </div>
    </section>
  </div>`
}

function materialSearch(f) {
  return `<div class="filters material-filters">
    ${search(f.q, '搜索单号、材料名称、规格或经办人')}
    ${btn('clear', '重置', 'btn ghost sm')}
  </div>`
}

export function filteredMaterials(data, f, all = collectMaterials(data.orders, data.today)) {
  return all.filter(({ order: o, task: t, state, late }) => {
    if (f.q && !matches(f.q, o.no, o.title, o.customer, t.label, t.owner, t.procuredName, ...t.specs)) return false
    if (f.matStatus === 'todo') return state === 'todo'
    if (f.matStatus === 'bought') return state === 'bought'
    if (f.matStatus === 'handover') return state === 'handover'
    if (f.matStatus === 'self') return t.self
    if (f.matStatus === 'done') return state === 'done'
    if (f.matStatus === 'risk') return late || Boolean(t.problem)
    return true
  })
}

const materialLabels = { todo: ['待采购', 'neutral'], bought: ['已采购未到', 'sample'], handover: ['已到待接收', 'warn'], done: ['已交接', 'done'] }

function renderMaterials(data, session, f) {
  const all = collectMaterials(data.orders, data.today)
  const filtered = filteredMaterials(data, f, all)

  return `<section class="card">
    <div class="tabbar" role="tablist" aria-label="物料状态">
      ${[
        ['', '全部', all.length],
        ['todo', '待采购', all.filter((m) => m.state === 'todo').length],
        ['bought', '已采购未到', all.filter((m) => m.state === 'bought').length],
        ['handover', '已到待接收', all.filter((m) => m.state === 'handover').length],
        ['self', '排期人自办', all.filter((m) => m.task.self).length],
        ['risk', '逾期/异常', all.filter((m) => m.late || m.task.problem).length],
        ['done', '已交接', all.filter((m) => m.state === 'done').length],
      ]
        .map(([val, label, cnt]) =>
          btn(
            'mat-status',
            `${label}<span class="tab-count">${cnt}</span>`,
            'tab' + (f.matStatus === val ? ' selected' : ''),
            `role="tab" aria-selected="${f.matStatus === val}" data-id="${val}"`,
          ),
        )
        .join('')}
    </div>
    ${session.readOnly ? '' : materialSearch(f)}
    ${
      filtered.length
        ? `<div class="data-table-wrap"><table class="data-table materials-table">
            <thead><tr><th>订单</th><th>材料名称</th><th>规格明细</th><th>经办人</th><th>状态</th><th>到料截止</th><th>操作</th></tr></thead>
            <tbody>
              ${filtered
                .map(({ order: o, task: t, state, late }) => {
                  const [stText, stTone] = materialLabels[state]
                  const actLabel = !t.boughtAt ? '登记采购' : !t.arrivedAt ? '登记到料' : '确认接收'
                  return `<tr>
                    <td><button type="button" class="link-btn mono" data-go="detail" data-id="${h(o.id)}">${h(o.no || '单号待核对')}</button><div class="muted" style="font-size:12px">${h(o.title)}</div></td>
                    <td><strong>${h(t.label)}</strong>${t.self ? ' <span class="chip review">自办</span>' : ''}${t.problem ? '<div class="danger-text" style="font-size:12px">' + h(t.problem) + '</div>' : ''}</td>
                    <td><div class="spec-chips">${t.specs.map((s) => '<span class="spec-chip">' + h(s) + '</span>').join('')}</div></td>
                    <td>${h(t.owner)}${session.readOnly && t.procuredName ? '<small class="muted">采购 ' + h(t.procuredName) + '</small>' : ''}</td>
                    <td><span class="chip ${late ? 'danger' : stTone}">${late ? '已延期 · ' + stText : stText}</span></td>
                    <td class="mono ${late ? 'danger-text' : ''}">${h(short(t.due))}</td>
                    <td>${
                      t.mine && !session.readOnly
                        ? btn('quick-advance', actLabel, 'btn accent sm', `data-id="${h(o.id)}" data-task="${h(t.id)}"`)
                        : btn('detail', '查看', 'btn sm', `data-id="${h(o.id)}"`)
                    }</td>
                  </tr>`
                })
                .join('')}
            </tbody>
          </table></div><div class="list-foot"><span>共 ${filtered.length} 条物料记录</span></div>`
        : empty('当前条件下暂无物料记录')
    }
  </section>`
}

function renderMemos(data, session, f) {
  const memos = data.memos || []
  const today = data.today
  const filtered = memos.filter((m) => {
    if (f.memoScope === 'open') return !m.done
    if (f.memoScope === 'today') return !m.done && m.dueDate === today
    if (f.memoScope === 'done') return m.done
    return true
  })
  const orderOpts = [['', '不关联订单'], ...data.orders.filter(published).map((o) => [o.id, o.no + ' · ' + o.title])]

  return `<section class="card">
    <div class="tabbar" role="tablist" aria-label="备忘筛选">
      ${[
        ['open', '未完成', memos.filter((m) => !m.done).length],
        ['today', '今日计划', memos.filter((m) => !m.done && m.dueDate === today).length],
        ['done', '已完成', memos.filter((m) => m.done).length],
        ['all', '全部', memos.length],
      ]
        .map(([val, label, cnt]) =>
          btn(
            'memo-scope',
            `${label}<span class="tab-count">${cnt}</span>`,
            'tab' + (f.memoScope === val ? ' selected' : ''),
            `role="tab" aria-selected="${f.memoScope === val}" data-id="${val}"`,
          ),
        )
        .join('')}
      <div style="margin-left:auto;display:flex;align-items:center;padding-right:4px">
        ${btn('copy-memos', icon('copy', 14) + '复制待办汇总', 'btn sm')}
      </div>
    </div>
    ${
      !session.readOnly
        ? `<form id="quick-memo" class="memo-quick-form">
            <input name="title" maxlength="140" required placeholder="输入个人提醒或待办事项，按回车快速建立任务…" aria-label="备忘事项">
            <input type="date" name="dueDate" value="${today}" aria-label="约定日期">
            <input type="time" name="dueTime" aria-label="约定时间">
            <select name="orderId" aria-label="关联订单">${options(orderOpts, '')}</select>
            <button type="submit" class="btn primary">建立任务</button>
          </form>`
        : ''
    }
    <div>
      ${
        filtered.length
          ? filtered
              .map(
                (m) => `<div class="memo-item ${m.done ? 'done' : ''}">
                  <input type="checkbox" ${m.done ? 'checked' : ''} ${session.readOnly ? 'disabled' : ''} data-go="memo-toggle" data-id="${h(m.id)}" aria-label="标记完成">
                  <div class="memo-body">
                    <div class="memo-title">${h(m.title)}</div>
                    <div class="memo-meta">
                      ${m.dueDate ? `<span class="mono ${!m.done && m.dueDate < today ? 'danger-text' : ''}">${h(m.dueDate)}${m.dueTime ? ' ' + h(m.dueTime) : ''}</span>` : '<span>未设期限</span>'}
                      ${m.orderNo ? btn('detail', icon('file', 12) + h(m.orderNo) + ' ' + h(m.orderTitle), 'link-btn', `data-id="${h(m.orderId)}"`) : ''}
                      ${m.note ? '<span>' + h(m.note) + '</span>' : ''}
                    </div>
                  </div>
                  ${!session.readOnly ? btn('memo-delete', icon('trash', 15), 'icon-btn', `data-id="${h(m.id)}" aria-label="删除备忘"`) : ''}
                </div>`,
              )
              .join('')
          : empty('当前没有个人备忘任务', '每条个人提醒均可在此建为独立任务，办完后勾选关闭')
      }
    </div>
  </section>`
}

function renderVendors(data, session) {
  const vendors = data.vendors || []
  return `<section class="card">
    <div class="card-head">
      <div class="card-title">${icon('craft', 15)}Logo 工艺与外协名录</div>
      <span class="muted" style="font-size:12.5px">拆料排期时点选工艺将自动带出对应外协，仅管理层可见</span>
    </div>
    ${
      vendors.length
        ? `<div class="data-table-wrap"><table class="data-table">
            <thead><tr><th>工艺名称</th><th>外协工坊 / 负责人</th><th>联系路径</th><th>参考周期</th><th>备注</th><th>操作</th></tr></thead>
            <tbody>
              ${vendors
                .map(
                  (v) => `<tr>
                    <td><span class="chip review">${h(v.craft)}</span></td>
                    <td><strong>${h(v.name)}</strong></td>
                    <td class="muted">${h(v.contact || '—')}</td>
                    <td class="mono">${v.leadDays ? v.leadDays + ' 天' : '—'}</td>
                    <td class="muted">${h(v.note || '—')}</td>
                    <td>${!session.readOnly ? btn('vendor', '编辑', 'btn sm', `data-id="${h(v.id)}"`) : '—'}</td>
                  </tr>`,
                )
                .join('')}
            </tbody>
          </table></div>`
        : empty('尚未登记 Logo 外协名录', '点击右上角添加固定合作外协')
    }
  </section>`
}

function renderBriefStudio(data, f, failed) {
  return `<div class="brief-layout">
    <section class="card">
      <div class="card-head"><div class="card-title">${icon('image', 15)}简报配置</div></div>
      <div class="card-body stack">
        <div class="notice">统计当前账号有权查看的正式已发布订单，增量按北京时间当日新发布计算。所有图片和文本均由人工复制发送，未自动推送。</div>
        <label>统计范围
          <select name="briefScope" data-brief-ctrl="scope">
            ${options(
              [
                ['all', '全部已发布（样品 + 大货）'],
                ['sample', '仅样品单'],
                ['bulk', '仅大货单'],
                ['risk', '仅异常关注订单'],
              ],
              f.briefScope,
            )}
          </select>
        </label>
        <label>图片风格
          <select name="briefTheme" data-brief-ctrl="theme">
            ${options(
              [
                ['light', '浅色纸质版（适合日间与打印）'],
                ['dark', '深色高对比版'],
              ],
              f.briefTheme,
            )}
          </select>
        </label>
        ${btn('copy-brief-text', icon('copy', 15) + '复制飞书群文本简报', 'btn primary', failed ? 'disabled' : '')}
      </div>
    </section>
    <section class="card">
      <div class="card-head">
        <div class="card-title">高清分页预览（1080px 手机适配）</div>
        <span class="muted mono" style="font-size:12px">${h(data.today)}</span>
      </div>
      <div class="card-body">
        <div id="brief-studio-pages" class="brief-preview-grid"></div>
      </div>
    </section>
  </div>`
}

function renderTeamAndRules(data, session) {
  const { people, orders, suggestions = [] } = data
  const isDirector = session.user.role === 'director'
  const statusMap = {
    pending: ['待负责人确认', 'warn'],
    approved: ['已确认采纳', 'done'],
    rejected: ['暂不采纳', 'neutral'],
  }
  return `<div class="dash-grid">
    <section class="card span-7">
      <div class="card-head"><div class="card-title">${icon('users', 15)}岗位分工与当前负载</div></div>
      <div class="data-table-wrap"><table class="data-table">
        <thead><tr><th>人员</th><th>岗位</th><th>当前待处理节点</th><th>权限与可见边界</th></tr></thead>
        <tbody>
          ${people
            .map((p) => {
              const activeCount = orders.reduce(
                (n, o) => n + o.tasks.filter((t) => t.active && t.ownerId === p.id).length,
                0,
              )
              return `<tr>
                <td><div class="owner-cell">${avatar(p.name)}<strong>${h(p.name)}</strong></div></td>
                <td><span class="chip neutral">${h(roles[p.role] || p.role)}</span></td>
                <td class="mono">${activeCount} 项</td>
                <td class="muted" style="font-size:12.5px">${h(roleScopes[p.role] || '—')}</td>
              </tr>`
            })
            .join('')}
        </tbody>
      </table></div>
    </section>

    <section class="card span-5">
      <div class="card-head">
        <div class="card-title">${icon('shield', 15)}流程改进建议箱</div>
        ${!session.readOnly ? btn('suggest', icon('plus', 14) + '提交建议', 'btn sm') : ''}
      </div>
      <div class="card-body flush">
        <div class="notice" style="margin:12px 16px;border-style:dashed">一线员工发现卡片漏项、提醒频率或交互不便时可直接反馈，须由负责人确认后再统一调整规则。</div>
        ${
          suggestions.length
            ? suggestions
                .map((item) => {
                  const [stLabel, stCls] = statusMap[item.status] || statusMap.pending
                  return `<div class="suggest-card">
                    <div class="suggest-head">
                      <div style="display:flex;align-items:center;gap:6px">
                        <span class="chip review">${h(item.category)}</span>
                        <strong>${h(item.by)}</strong>
                        <small class="mono muted">${clock(item.createdAt)}</small>
                      </div>
                      <span class="chip ${stCls}">${stLabel}</span>
                    </div>
                    <p style="font-size:13px">${h(item.content)}</p>
                    ${item.decisionNote ? `<p class="muted" style="font-size:12px">审批说明（${h(item.decidedByName)}）：${h(item.decisionNote)}</p>` : ''}
                    ${isDirector && !session.readOnly && item.status === 'pending' ? '<div>' + btn('suggest-decide', '审核结论', 'btn accent sm', `data-id="${h(item.id)}"`) + '</div>' : ''}
                  </div>`
                })
                .join('')
            : empty('暂无待审核的流程改进建议')
        }
      </div>
    </section>
  </div>`
}

// List, kanban and timeline use the same filtered node as the CSV and reminder.
const focusStage = ({ order, tasks }) => tasks[0]?.stage || order.stage || '进度待核对'
const orderQuantity = (o) => o.qty == null ? '数量待核对' : o.qty + ' 件'

function nodeSummary(item, today) {
  const { order: o, tasks } = item
  const t = tasks[0]
  const owner = t ? t.owner || '未匹配' : active(o) ? o.owner || '未匹配' : ''
  const stage = focusStage(item)
  const late = t && overdue(t, today)
  const risk = t?.problem || late
  const deadline = t ? short(t.due) : active(o) ? '待核对' : '—'
  const dueLabel = late ? '逾期' : t?.due === today ? '今天' : ''
  const detail = t?.specs ? t.label + ' · ' + materialLabels[materialState(t)][0] : t?.label !== stage ? t?.label : ''
  const moreHandover = tasks.slice(1).filter((other) => other.specs && other.arrivedAt && !other.doneAt)
  const awaiting = moreHandover.length ? moreHandover.map((other) => other.label).join('、') + ' · 已到待接收' : ''
  const context = [detail, t?.problem, awaiting, o.batchRisk].filter(Boolean)
  return { owner, stage, late, risk, deadline, dueLabel, context }
}

function readOnlyList(items, session, today, f, uiState) {
  const manage = canManage(session.user.role)
  return `<div class="queue-grid table-head">
    <span>订单 / 客户</span><span>当前节点 / 负责人</span><span>节点截止</span><span>关注事项</span><span>客户交期</span><span></span>
  </div>` + items.map((item) => {
    const { order: o, tasks } = item
    const t = tasks[0]
    const { owner, stage, late, risk, deadline, dueLabel, context } = nodeSummary(item, today)
    if (f.scope === 'follow' && !context.length && o.follow) context.push(o.follow)
    const attrs = `data-id="${h(o.id)}"`
    const canCopy = manage && t && o.no && t.ownerId && t.owner && t.owner !== '未匹配' && t.due
    return `<article class="order queue-grid ${uiState.selectedOrderId === o.id ? 'selected-row' : ''}" ${attrs}>
      <button type="button" class="queue-identity" data-go="detail" ${attrs}>
        <span class="order-id-line">${badge(o.kind)}<strong class="order-no">${h(o.no || '单号待核对')}</strong>${o.round > 1 ? `<span class="round-tag">第 ${h(o.round)} 轮</span>` : ''}</span>
        <span>${h(o.title || '款式待核对')}</span>
        <small>${h(o.customer || '客户待核对')} · ${h(orderQuantity(o))}</small>
      </button>
      <div class="queue-stage">
        <span class="stage-line"><i class="status-glyph ${glyphTone(stage, !active(o), risk)}"></i>${h(stage)}</span>
        ${owner ? `<small>${h(owner)}${tasks.length > 1 ? ' · 另 ' + (tasks.length - 1) + ' 项' : ''}</small>` : ''}
      </div>
      <div class="queue-deadline ${late ? 'danger-text' : dueLabel ? 'warn-text' : ''}">
        <span class="mono">${h(deadline)}</span>${dueLabel ? `<small>${dueLabel}</small>` : ''}
      </div>
      <div class="queue-context ${risk ? 'danger-text' : o.batchRisk || t?.arrivedAt ? 'warn-text' : ''}" title="${h(context.join(' · '))}">
        ${context.length ? context.map(h).join('<br>') : '<span class="muted">—</span>'}
      </div>
      <div class="queue-delivery"><span class="mono">${h(short(o.delivery))}</span>
        ${o.shipDue ? `<small>最晚发 ${h(short(o.shipDue))}</small>` : ''}</div>
      <div class="row-actions">
        ${canCopy
          ? btn('copy-follow', '复制催办', 'btn sm', `${attrs} data-task="${h(t.id)}" ${uiState.failed ? 'disabled' : ''}`)
          : btn('detail', '查看详情', 'btn sm', attrs)}
      </div>
    </article>`
  }).join('')
}

function renderKanban(items, data, selectedId, readOnly) {
  const cols = [
    ['拆料排期', ['拆料排期']],
    ['采购备料', ['采购到料']],
    ['到料交接', ['到料交接']],
    ['工艺与生产', ['Logo 工艺', '打版', '生产上线', '样品拍照']],
    ['包装与验货', ['包装', '第三方验货']],
    ['待寄/待发', ['寄样', '发货']],
    ['已交付', ['已寄样', '已发货']],
  ]
  const known = new Set(cols.flatMap(([, stages]) => stages))
  const extra = [...new Set(items.map(focusStage).filter((stage) => !known.has(stage)))]
  if (extra.length) cols.push(['其他进度', extra])
  return `<div class="kanban-board scroll-x">${cols
    .map(([title, stages]) => {
      const cards = items.filter((item) => stages.includes(focusStage(item)))
      if (readOnly && !cards.length) return ''
      return `<div class="kanban-col">
        <div class="kanban-col-head"><span>${title}</span><span class="tab-count">${cards.length}</span></div>
        <div class="kanban-cards scroll-y">${
          cards.length
            ? cards
                .map((item) => {
                  const { order: o, tasks } = item
                  const first = tasks[0]
                  const due = first?.due
                  const late = due && due < data.today
                  const { owner, stage, risk, deadline, dueLabel, context } = nodeSummary(item, data.today)
                  const attention = readOnly
                    ? context.map(h).join('<br>')
                    : h(o.issue || (o.missing?.length ? '缺料：' + o.missing.join('、') : ''))
                  return `<button type="button" class="kanban-card ${selectedId === o.id ? 'selected-row' : ''}" data-go="detail" data-id="${h(o.id)}">
                    <div class="kanban-card-top">
                      <span class="order-no">${h(o.no || '单号待核对')}</span>
                      ${badge(o.kind)}
                    </div>
                    <div class="kanban-card-title">${readOnly ? '' : bag(o.title)}<span>${h(o.title)}</span></div>
                    <div class="muted" style="font-size:12px">${h(o.customer)} · ${h(orderQuantity(o))}</div>
                    ${attention ? `<div class="${risk ? 'danger-text' : 'warn-text'}" style="font-size:12px">${attention}</div>` : ''}
                    <div class="kanban-card-foot">
                      <span>${h(readOnly ? [stage, owner].filter(Boolean).join(' · ') : owner || '—')}</span>
                      <span class="mono ${late ? 'danger-text' : due === data.today ? 'warn-text' : ''}">${h(readOnly ? [dueLabel, deadline].filter(Boolean).join(' ') : short(due || o.delivery))}</span>
                    </div>
                  </button>`
                })
                .join('')
            : '<div class="muted" style="padding:18px 8px;text-align:center;font-size:12px">暂无订单</div>'
        }</div>
      </div>`
    })
    .join('')}</div>`
}

function renderTimeline(items, data, selectedId, readOnly) {
  const findDue = (o, ids) => o.tasks.find((t) => ids.includes(t.id))
  const matSummary = (o, focus) => {
    const mats = o.tasks.filter((t) => t.specs)
    if (!mats.length) return null
    const pending = mats.filter((m) => !m.doneAt)
    const due = focus?.specs ? focus.due : (pending.length ? pending : mats).map((m) => m.due).filter(Boolean).sort()[0]
    const allDone = mats.every((m) => m.doneAt)
    const activeMat = mats.some((m) => m.active)
    const late = focus?.specs ? overdue(focus, data.today) : pending.some((m) => overdue(m, data.today))
    return { due, doneAt: allDone ? '1' : '', active: activeMat, late, sub: mats.filter((m) => m.doneAt).length + '/' + mats.length + ' 齐套' }
  }
  const cell = (t, subText = '') => {
    if (!t) return '<span class="muted">—</span>'
    const late = t.late ?? overdue(t, data.today)
    const cls = t.doneAt ? 'done' : late ? 'late' : t.active ? 'active' : ''
    return `<span class="milestone-pill ${cls}">${h(short(t.due))}${subText ? '<small>' + h(subText) + '</small>' : ''}</span>`
  }

  return `<div class="timeline-wrap scroll-x"><table class="timeline-table">
    <thead><tr><th>订单 / 客户</th>${readOnly ? '<th>当前节点 / 截止</th>' : ''}<th>拆料</th><th>物料齐套</th><th>Logo 工艺</th><th>打版 / 上线</th><th>包装</th><th>验货</th><th>最晚发货</th><th>客户交期</th></tr></thead>
    <tbody>
      ${items
        .map((item) => {
          const { order: o, tasks } = item
          const { stage, owner, risk, deadline, dueLabel, context } = nodeSummary(item, data.today)
          const splitT = findDue(o, ['split'])
          const matT = matSummary(o, tasks[0])
          const logoT = findDue(o, ['logo'])
          const lineT = findDue(o, ['line'])
          const packT = findDue(o, ['pack'])
          const inspT = findDue(o, ['inspect'])
          const shipT = findDue(o, ['ship'])
          return `<tr class="timeline-row ${selectedId === o.id ? 'selected-row' : ''}" data-go="detail" data-id="${h(o.id)}">
            <td><button type="button" class="order-identity" data-go="detail" data-id="${h(o.id)}">${readOnly ? '' : bag(o.title)}<span class="order-id-copy"><span class="order-no">${h(o.no || '单号待核对')} ${badge(o.kind)}</span><span class="order-cust-line">${h(o.title)} · ${h(o.customer)}</span></span></button></td>
            ${readOnly ? `<td class="timeline-focus"><strong>${h([stage, owner].filter(Boolean).join(' · '))}</strong>
                <div class="${risk ? 'danger-text' : 'muted'}">${h(deadline)} ${h(dueLabel)}</div>
                <div class="${risk ? 'danger-text' : 'warn-text'}">${context.map(h).join('<br>')}</div>
              </td>` : ''}
            <td>${cell(splitT)}</td>
            <td>${cell(matT, matT?.sub)}</td>
            <td>${cell(logoT)}</td>
            <td>${cell(lineT)}</td>
            <td>${cell(packT)}</td>
            <td>${inspT ? cell(inspT) : '<span class="muted">' + (readOnly ? '—' : '跳过') + '</span>'}</td>
            <td>${cell(shipT)}</td>
            <td><strong class="mono">${h(short(o.delivery))}</strong></td>
          </tr>`
        })
        .join('')}
    </tbody>
  </table></div><div class="list-foot"><span>共 ${items.length} 张订单 · 今日基准 ${h(data.today)}</span></div>`
}

export function results(data, session, page, f, uiState = {}) {
  if (session.readOnly && !navPages(session.user.role).includes(page) && !(page === 'brief' && canManage(session.user.role))) return ''
  if (page === 'overview') return session.readOnly ? renderFollowQueue(data, session, uiState) : renderOverview(data, session)
  if (page === 'materials') return renderMaterials(data, session, f)
  if (page === 'memos') return renderMemos(data, session, f)
  if (page === 'vendors') return renderVendors(data, session)
  if (page === 'brief') return renderBriefStudio(data, f, uiState.failed)
  if (page === 'team') return renderTeamAndRules(data, session)

  if (page === 'customers') {
    const rows = data.customers.filter((c) => matches(f.q, c.name, c.code, c.note))
    return `<section class="card">
      <div class="filters">
        ${search(f.q, '搜索客户名称、代号或备注')}
        ${btn('clear', '重置', 'btn ghost sm')}
      </div>
      ${
        rows.length
          ? '<div class="customers-grid">' +
            rows
              .map(
                (c) => `<button type="button" class="customer-card" data-go="customer" data-id="${h(c.id)}">
                  <div class="customer-card-head">
                    ${avatar(c.name)}
                    <div style="min-width:0;flex:1"><strong>${h(c.name)}</strong><div class="mono muted" style="font-size:12px">${h(c.code)}</div></div>
                    ${icon('arrow', 15)}
                  </div>
                  <div class="customer-card-meta"><span>业务员 ${h(c.sales)}</span><span class="mono">关联 ${data.orders.filter((o) => o.customerId === c.id).length} 单</span></div>
                  <p class="customer-card-note">${h(c.note || '暂无备注')}</p>
                </button>`,
              )
              .join('') +
            '</div>'
          : empty('暂无匹配的客户')
      }
    </section>`
  }

  const items = filterOrders(data, page, f)
  if (!items.length) {
    return empty(
      page === 'tasks'
        ? '当前没有符合条件的待办'
        : page === 'drafts'
          ? '暂无待发布订单'
          : '没有符合条件的订单',
    )
  }

  if (page === 'board' && f.view === 'kanban') return renderKanban(items, data, uiState.selectedOrderId, session.readOnly)
  if (page === 'board' && f.view === 'timeline') return renderTimeline(items, data, uiState.selectedOrderId, session.readOnly)
  if (session.readOnly) return readOnlyList(items, session, data.today, f, uiState) + `<div class="list-foot">共 ${items.length} 张订单</div>`

  const drafts = page === 'drafts'
  return `<div class="table-head order-grid">${[
    ['订单 / 款式与客户', ''],
    ['类型', ''],
    ['当前节点', ''],
    ['负责人', 'owner-col'],
    [drafts ? '品类与要求' : '未到物料 / 卡点', ''],
    [drafts ? '交货日' : '节点截止', ''],
    ['操作', ''],
  ]
    .map(([v, cls]) => `<span${cls ? ' class="' + cls + '"' : ''}>${v}</span>`)
    .join('')}</div>
    ${items.map(({ order: o, tasks }) => orderRow(o, session, page, data.today, f.scope, tasks, uiState.selectedOrderId)).join('')}
    <div class="list-foot"><span>共 ${items.length} 张订单</span><span class="muted">点击任意订单在右侧面板查看详情与操作</span></div>`
}

function orderRow(o, session, page, today, scope, tasks, selectedId) {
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
    (tasks.some((t) => t.arrivedAt) ? '待确认收料' : !published(o) ? o.category + (o.note ? ' · ' + o.note : '') : !o.buyer ? '待拆料分派' : '')
  const late = due && due < today
  const attrs = `data-id="${h(o.id)}"`
  const remind = canManage(session.user.role) && tasks.length && !session.readOnly
  const tone = glyphTone(first?.stage || o.stage, done, Boolean(issue || late))

  return `<article class="order-grid order ${selectedId === o.id ? 'selected-row' : ''}" ${attrs}>
    <button type="button" class="order-identity" data-go="detail" ${attrs}>
      ${bag(o.title)}
      <span class="order-id-copy">
        <span class="order-id-line">
          <strong class="order-no">${h(o.no)}</strong>
          <span class="order-title-text">${h(o.title)}</span>
          ${o.round > 1 ? '<span class="round-tag">R' + o.round + '</span>' : ''}
        </span>
        <span class="order-cust-line">${h(o.customer)} · ${o.qty} 件${o.producedQty ? ' · 已产 ' + o.producedQty : ''}</span>
      </span>
    </button>
    <div class="kind-cell">${badge(o.kind)}</div>
    <div class="stage-cell ${done ? 'done' : ''}">
      <span class="stage-line"><i class="status-glyph ${tone}"></i>${h(first?.stage || o.stage)}</span>
      ${published(o) ? `<div class="track" aria-label="已完成 ${count} 个节点"><i style="width:${percent}%"></i></div>` : ''}
    </div>
    <div class="owner-cell">${avatar(name)}<span>${h(names.length > 1 ? [name, ...names.filter((n) => n !== name)].join('、') : name || '—')}</span></div>
    <div class="info-cell ${issue || late ? 'danger' : ''}">
      ${issue ? icon('warn', 14) : ''}
      <div>${h(info) || '<span class="muted">正常推进</span>'}${issue && missing ? '<small>' + h(missing) + '</small>' : ''}${scope === 'follow' && o.follow ? '<small>' + h(o.follow) + '</small>' : ''}</div>
    </div>
    <div class="deadline-cell ${late ? 'danger' : due === today ? 'soon' : ''}">${due ? short(due) : published(o) ? '—' : short(o.delivery)}
      ${late ? '<small>逾期 ' + Math.round((Date.parse(today) - Date.parse(due)) / 86400000) + ' 天</small>' : due === today ? '<small>今天</small>' : ''}</div>
    <div class="row-actions">
      ${remind ? btn('remind', icon('bell', 14) + '提醒', 'btn sm', attrs + ' data-task="' + h(first.id) + '"') : btn('detail', page === 'tasks' ? '处理' : '详情', 'btn sm', attrs)}
    </div>
  </article>`
}
