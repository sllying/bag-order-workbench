import { h, icon, btn, pick, roles, canEdit, canManage } from './ui.js'
import { mainPage, results, defaults, filterOrders, filteredMaterials, navPages, readOnlyTitles } from './board.js'
import { passwordForm, editUser, userDirectory, labels, hasAccounts } from './accounts.js'
import { csvCell, orderCsvRows, materialCsvRows, followText } from './outputs.js'
import {
  loginForm,
  accountForm,
  customerForm,
  vendorForm,
  draftForm,
  wireDraft,
  readDraft,
  detail,
  reminder,
  updateReminder,
  confirmPanel,
  dailyLogForm,
  reviseForm,
  inspectFailForm,
  suggestDecideForm,
  buildPrintSheet,
  buildBriefText,
  submit,
} from './panels.js'
import { planForm, wirePlan, readPlan } from './plan.js'
import { makeBrief } from './brief.js'

const $ = (selector) => document.querySelector(selector)
const app = $('#app')
const drawer = $('#drawer')
const cmdk = $('#cmdk')
const printSheet = $('#print-sheet')

let data,
  session,
  page = 'overview',
  filter = defaults(),
  failed = false,
  busy = false,
  timer
let order, customer, vendor, source, task, action, suggestion
let detailTab = 'progress'
let cmdkIndex = 0
let cmdkItems = []
let lastGTime = 0

const uiState = {
  sidebarCollapsed: false,
  mobileNavOpen: false,
  inspectorOpen: false,
  inspectorMaximized: false,
  selectedOrderId: '',
  inspectorWidth: readStoredWidth(),
}

function readStoredWidth() {
  try {
    const v = Number(localStorage.getItem('xudan.inspectorWidth'))
    return Number.isFinite(v) && v >= 340 && v <= 760 ? v : 440
  } catch {
    return 440
  }
}

function saveStoredWidth(w) {
  try {
    localStorage.setItem('xudan.inspectorWidth', String(Math.round(w)))
  } catch {}
}

function applyInspectorWidth() {
  document.documentElement.style.setProperty('--inspector-width', uiState.inspectorWidth + 'px')
}
applyInspectorWidth()

// Modern Web Guidance: light-dismiss-a-dialog fallback when closedby is unsupported
function wireLightDismiss(dlg) {
  if ('closedBy' in HTMLDialogElement.prototype) return
  dlg.addEventListener('click', (event) => {
    if (event.target !== dlg) return
    const rect = dlg.getBoundingClientRect()
    const inside =
      rect.top <= event.clientY &&
      event.clientY <= rect.top + rect.height &&
      rect.left <= event.clientX &&
      event.clientX <= rect.left + rect.width
    if (!inside) dlg.close()
  })
}
wireLightDismiss(drawer)
wireLightDismiss(cmdk)

// Modern Web Guidance: validate-input-after-interaction ARIA sync & fallback
const dirtyFields = new WeakMap()
const supportsUserInvalid = CSS.supports('selector(:user-invalid)')
function syncFieldValidity(el) {
  if (!el?.matches?.('input, select, textarea') || !el.checkValidity) return
  let invalid = false
  if (supportsUserInvalid) {
    invalid = el.matches(':user-invalid')
  } else {
    const st = dirtyFields.get(el)
    invalid = Boolean(st?.hasInteracted && st?.hasBlurred && !el.validity.valid)
    el.classList.toggle('user-invalid-fallback', invalid)
  }
  el.setAttribute('aria-invalid', invalid ? 'true' : 'false')
}
document.addEventListener(
  'blur',
  (e) => {
    if (!e.target?.matches?.('input, select, textarea')) return
    const st = dirtyFields.get(e.target) || { hasInteracted: false, hasBlurred: false }
    st.hasBlurred = true
    dirtyFields.set(e.target, st)
    syncFieldValidity(e.target)
  },
  true,
)
document.addEventListener('input', (e) => {
  if (!e.target?.matches?.('input, select, textarea')) return
  const st = dirtyFields.get(e.target) || { hasInteracted: false, hasBlurred: false }
  st.hasInteracted = true
  dirtyFields.set(e.target, st)
  syncFieldValidity(e.target)
})
document.addEventListener(
  'invalid',
  (e) => {
    dirtyFields.set(e.target, { hasInteracted: true, hasBlurred: true })
    syncFieldValidity(e.target)
  },
  true,
)

async function api(path, body) {
  const res = await fetch(
    'api/' + path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : { cache: 'no-store' },
  )
  const json = await res.json()
  if (!res.ok) {
    if (res.status === 401 && path !== 'login' && session) logoutScreen()
    throw new Error(json.error || '请求失败')
  }
  return json
}

function toast(text) {
  const bar = $('#toast')
  clearTimeout(timer)
  bar.textContent = text
  bar.hidden = false
  timer = setTimeout(() => (bar.hidden = true), 3200)
}

function error(err) {
  const alert = drawer.open ? drawer.querySelector('[role=alert]') : app.querySelector('[role=alert]')
  const message = err instanceof TypeError ? '连接失败，请稍后重试' : err.message
  if (!alert) return toast(message)
  alert.textContent = message
  alert.scrollIntoView({ block: 'nearest' })
}

function defaultPageFor(role) {
  if (session.readOnly) return navPages(role)[0]
  if (['sample', 'buyer', 'workshop', 'planner'].includes(role)) return 'tasks'
  if (role === 'sales') return 'board'
  return 'overview'
}

let directory = []
function logoutScreen() {
  uiState.mobileNavOpen = false
  directory = []
  cmdkItems = []
  cmdk.replaceChildren()
  printSheet.replaceChildren()
  source = customer = vendor = task = suggestion = undefined
  failed = false
  data = undefined
  session.user = null
  order = undefined
  uiState.inspectorOpen = false
  uiState.inspectorMaximized = false
  uiState.selectedOrderId = ''
  drawer.close()
  cmdk.close()
  app.innerHTML = loginForm(session)
  page = 'overview'
  filter = defaults()
  $('#toast').hidden = true
}

function drawBriefStudio() {
  const host = $('#brief-studio-pages')
  if (!host || !data) return
  if (failed) {
    host.innerHTML = '<div class="notice error">同步失败，请刷新后再生成简报。</div>'
    return
  }
  const pub = data.orders.filter((o) => o.status === 'published')
  const list =
    filter.briefScope === 'sample'
      ? pub.filter((o) => o.kind === 'sample')
      : filter.briefScope === 'bulk'
        ? pub.filter((o) => o.kind === 'bulk')
        : filter.briefScope === 'risk'
          ? pub.filter((o) => o.issue || o.batchRisk)
          : pub
  const pages = makeBrief({ today: data.today, orders: list, syncedAt: data.syncedAt, scope: filter.briefScope }, { theme: filter.briefTheme })
  host.replaceChildren()
  pages.forEach((canvas, i) => {
    const card = document.createElement('div')
    card.className = 'brief-page-card'
    const link = document.createElement('a')
    link.download = `订单简报-${data.today}-${i + 1}.png`
    link.href = canvas.toDataURL('image/png')
    link.className = 'btn accent sm'
    link.innerHTML = icon('download', 14) + `导出第 ${i + 1} / ${pages.length} 页 PNG`
    card.append(link, canvas)
    host.append(card)
  })
}

function drawInspector() {
  const aside = $('#inspector')
  const body = $('#inspector-body')
  const titleEl = $('#inspector-title')
  if (!aside || !body || !titleEl) return
  order = data && uiState.selectedOrderId ? pick(data.orders, uiState.selectedOrderId) : undefined
  if (uiState.selectedOrderId && !order) {
    uiState.selectedOrderId = ''
    uiState.inspectorOpen = uiState.inspectorMaximized = false
  }
  aside.classList.toggle('open', uiState.inspectorOpen)
  aside.classList.toggle('maximized', uiState.inspectorOpen && uiState.inspectorMaximized)
  aside.setAttribute('aria-hidden', uiState.inspectorOpen ? 'false' : 'true')
  if (!uiState.inspectorOpen) {
    body.replaceChildren()
    return
  }
  if (order) {
    titleEl.innerHTML = `${icon('file', 15)}<span class="mono">${h(order.no)}</span><span class="muted" style="font-weight:400;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${h(order.title)}</span>`
    body.innerHTML = detail(order, data, session, detailTab, failed)
  } else {
    titleEl.innerHTML = `${icon('panel', 15)}<span>详情检查器</span>`
    body.innerHTML = '<div class="empty-state"><p>在左侧选择任意订单</p><small>即可在此查看节点排期、用料单、产量日报与催办记录</small></div>'
  }
  wireInspectorGrip()
}

function wireInspectorGrip() {
  const grip = $('#inspector-grip')
  const aside = $('#inspector')
  if (!grip || !aside || grip.dataset.wired) return
  grip.dataset.wired = '1'
  let drag = null
  grip.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.preventDefault()
    grip.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, startX: e.clientX, startW: uiState.inspectorWidth }
    aside.classList.add('dragging')
    document.body.style.userSelect = 'none'
  })
  grip.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return
    const maxW = Math.min(760, Math.max(360, window.innerWidth - 420))
    const next = Math.min(maxW, Math.max(340, drag.startW + (drag.startX - e.clientX)))
    uiState.inspectorWidth = next
    applyInspectorWidth()
  })
  const stop = () => {
    if (!drag) return
    drag = null
    aside.classList.remove('dragging')
    document.body.style.userSelect = ''
    saveStoredWidth(uiState.inspectorWidth)
  }
  grip.addEventListener('pointerup', stop)
  grip.addEventListener('lostpointercapture', stop)
  grip.addEventListener('dblclick', () => {
    uiState.inspectorWidth = 440
    applyInspectorWidth()
    saveStoredWidth(440)
  })
}

function drawRows() {
  const host = $('#results')
  if (!host) return
  host.innerHTML = results(data, session, page, filter, { ...uiState, failed })
  if (page === 'brief') drawBriefStudio()
}

function render() {
  app.innerHTML = mainPage(data, session, page, filter, failed, uiState)
  drawRows()
  drawInspector()
}

function refreshPage() {
  const areas = () => [...app.querySelectorAll('.scroll-x, .scroll-y, .data-table-wrap, .tabbar')]
  const before = areas().map(el => [el.scrollLeft, el.scrollTop])
  render()
  areas().forEach((el, i) => {
    if (before[i]) el.scrollTo(...before[i])
  })
}

async function refresh() {
  if (!session?.user) return
  if (session.user.mustChangePassword) {
    app.innerHTML = passwordForm(session.user, true)
    return
  }
  try {
    data = await api('state')
    failed = false
    refreshPage()
  } catch (err) {
    failed = true
    if (data) refreshPage()
    else if (session?.user) {
      app.innerHTML = `<div class="boot-blank">读取失败 · ${h(err.message)}<div style="display:flex;gap:8px">${btn('retry', '重试', 'btn primary')} ${hasAccounts(session) ? btn('account','我的账号','btn') : ''}${btn('logout', '退出登录', 'btn')}</div></div>`
    }
  }
}

async function login(payload) {
  session = await api('login', payload)
  uiState.mobileNavOpen = false
  if (session.demo) localStorage.removeItem('demoLoggedOut')
  data = null
  order = undefined
  uiState.selectedOrderId = ''
  uiState.inspectorOpen = false
  uiState.inspectorMaximized = false
  page = defaultPageFor(session.user.role)
  filter = defaults()
  drawer.close()
  cmdk.close()
  await refresh()
}

async function init() {
  try {
    session = await api('session')
    if (!session.user && session.demo && !localStorage.getItem('demoLoggedOut'))
      return await login({ id: 'director' })
    if (!session.user) return logoutScreen()
    page = defaultPageFor(session.user.role)
    await refresh()
  } catch {
    app.innerHTML = '<div class="boot-blank">无法读取工作台，请检查服务状态。' + btn('retry', '重试', 'btn primary') + '</div>'
  }
}

function panel(title, body, back = false) {
  drawer.innerHTML = `<div class="drawer-header">${back ? btn('back', icon('back', 16), 'icon-btn', 'aria-label="返回"') : ''}<h2 id="panel-title">${h(title)}</h2>${btn('close', icon('close', 18), 'icon-btn', 'aria-label="关闭"')}</div>
    <div class="drawer-body">${body}<div role="alert"></div></div>`
  if (!drawer.open) drawer.showModal()
  drawer.scrollTop = 0
}

function openInspectorOrder(id) {
  const target = pick(data.orders, id)
  if (!target) return
  if (uiState.selectedOrderId !== id) detailTab = 'progress'
  order = target
  uiState.selectedOrderId = target.id
  uiState.inspectorOpen = true
  drawer.close()
  if (uiState.mobileNavOpen) {
    uiState.mobileNavOpen = false
    return render()
  }
  for (const row of app.querySelectorAll('#results .order, #results .kanban-card, #results tr[data-id]')) {
    row.classList.toggle('selected-row', row.dataset.id === id)
  }
  drawInspector()
  $('#inspector-body')?.scrollTo(0,0)
}

function downloadCsv(filename, rows) {
  const csv = '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function printOrderSheet(targetOrder, mode) {
  printSheet.innerHTML = buildPrintSheet(targetOrder, mode)
  window.print()
}

function openCmdk() {
  if (!data || !session?.user || drawer.open) return
  cmdkIndex = 0
  cmdk.innerHTML = `<div class="cmdk-input-row">
      ${icon('search', 16)}
      <input type="search" id="cmdk-input" placeholder="搜索订单号、款式、客户，或输入页面与快捷操作…" autocomplete="off" autofocus>
      <kbd style="font-family:var(--font-mono);font-size:11px;color:var(--muted-fg)">ESC</kbd>
    </div>
    <div class="cmdk-list scroll-y" id="cmdk-list"></div>
    <div class="cmdk-foot">
      <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
      <span><kbd>Enter</kbd> 执行</span>
      <span><kbd>[</kbd> 侧栏</span>
      <span><kbd>]</kbd> 检查器</span>
    </div>`
  renderCmdkList('')
  cmdk.showModal()
  $('#cmdk-input')?.focus()
}

function renderCmdkList(raw) {
  const q = raw.trim().toLowerCase()
  const edit = canEdit(session.user.role)
  const manage = canManage(session.user.role)
  const groups = []

  const actions = [
    ...(!session.readOnly && edit ? [{ label: '新建订单草稿', hint: '快捷键 N', run: () => handleClick({ dataset: { go: 'draft' } }) }] : []),
    ...(!session.readOnly && edit ? [{ label: '添加新客户', hint: '客户档案', run: () => handleClick({ dataset: { go: 'customer' } }) }] : []),
    { label: '切换浅色 / 深色主题', hint: '外观', run: () => handleClick({ dataset: { go: 'theme-toggle' } }) },
    ...(!session.readOnly || manage ? [{ label: '打开每日图片简报', hint: '简报', run: () => navigate('brief') }] : []),
    ...(hasAccounts(session) && session.user.role === 'admin' ? [{ label: '用户管理', hint: '账号与岗位', run: () => showDirectory() }] : []),
    { label: '立即刷新同步状态', hint: '同步', run: () => refresh() },
    ...(session.demo ? [{ label: '切换身份角色', hint: '账号设置', run: () => panel('我的账号', accountForm(session)) }] : []),
  ].filter((item) => !q || (item.label + item.hint).toLowerCase().includes(q))
  if (actions.length) groups.push({ title: '快捷操作', items: actions })

  const navList = (session.readOnly ? navPages(session.user.role).map(id => [id, readOnlyTitles[id]]) : [
    ['overview', '运营总览'],
    ['board', '订单看板（列表/看板/排期）'],
    ['tasks', '我的待办'],
    ['materials', '物料与采购台账'],
    ['memos', '个人备忘与任务'],
    ...(edit ? [['drafts', '草稿与复核箱'], ['customers', '客户档案']] : []),
    ...(manage ? [['vendors', 'Logo 外协工艺名录']] : []),
    ['brief', '每日图片简报'],
    ['team', '团队分工与流程建议'],
  ])
    .filter(([, label]) => !q || label.toLowerCase().includes(q))
    .map(([id, label]) => ({ label, hint: '跳转页面', run: () => navigate(id) }))
  if (navList.length) groups.push({ title: '工作台导航', items: navList })

  const matchedOrders = data.orders
    .filter((o) => !q || [o.no, o.title, o.customer, o.stage, o.category].join(' ').toLowerCase().includes(q))
    .slice(0, 8)
    .map((o) => ({
      label: `${o.no} · ${o.title}`,
      hint: `${o.customer} · ${o.stage}`,
      run: () => openInspectorOrder(o.id),
    }))
  if (matchedOrders.length) groups.push({ title: '订单', items: matchedOrders })

  const matchedCust = (session.readOnly ? [] : data.customers)
    .filter((c) => !q || [c.name, c.code].join(' ').toLowerCase().includes(q))
    .slice(0, 5)
    .map((c) => ({
      label: `${c.name} (${c.code})`,
      hint: `业务员 ${c.sales}`,
      run: () => {
        customer = c
        panel('客户档案', customerForm(c, data, session))
      },
    }))
  if (matchedCust.length) groups.push({ title: '客户', items: matchedCust })

  cmdkItems = groups.flatMap((g) => g.items)
  if (cmdkIndex >= cmdkItems.length) cmdkIndex = 0
  const host = $('#cmdk-list')
  if (!host) return
  if (!cmdkItems.length) {
    host.innerHTML = '<div class="empty-state" style="padding:28px"><p>未找到匹配的命令或订单</p></div>'
    return
  }
  let idx = 0
  host.innerHTML = groups
    .map(
      (g) =>
        `<div class="cmdk-group-title">${h(g.title)}</div>` +
        g.items
          .map((item) => {
            const cur = idx++
            return `<button type="button" class="cmdk-item ${cur === cmdkIndex ? 'active' : ''}" data-cmdk-idx="${cur}"><span>${h(item.label)}</span><small>${h(item.hint)}</small></button>`
          })
          .join(''),
    )
    .join('')
}

function navigate(nextPage, customFilter) {
  if (session.readOnly && !navPages(session.user.role).includes(nextPage) &&
      !(nextPage === 'brief' && canManage(session.user.role))) return
  if (page !== nextPage) {
    uiState.inspectorOpen = uiState.inspectorMaximized = false
    uiState.selectedOrderId = ''
    order = undefined
  }
  page = nextPage
  uiState.mobileNavOpen = false
  if (customFilter) filter = { ...defaults(), ...customFilter }
  else filter = { ...defaults(), view: filter.view, briefScope: filter.briefScope, briefTheme: filter.briefTheme }
  render()
}

async function save(type, values = {}, record = order) {
  if (failed) throw new Error('同步失败，请关闭面板并刷新')
  const id = record?.id
  data = await api('action', {
    ...values,
    type,
    id,
    version: record?.version,
    requestId: crypto.randomUUID(),
  })
  if (type === 'customer') {
    page = 'customers'
    drawer.close()
    render()
    return toast('客户已保存')
  }
  if (type === 'vendor') {
    page = 'vendors'
    drawer.close()
    render()
    return toast('外协工艺已保存')
  }
  if (type === 'memo' || type === 'memo_toggle' || type === 'memo_delete') {
    render()
    return toast(type === 'memo' ? '已建立个人备忘' : type === 'memo_delete' ? '已删除备忘' : '已更新任务状态')
  }
  if (type === 'suggest' || type === 'suggest_decide') {
    drawer.close()
    render()
    return toast(type === 'suggest' ? '建议已提交，待负责人审核' : '已完成审核')
  }
  if (type === 'draft' || type === 'publish') {
    page = type === 'draft' ? 'drafts' : 'board'
    filter = { ...defaults(), view: filter.view }
  }
  const targetId = id || data.orders.find((o) => o.no === values.no?.normalize('NFKC').trim())?.id
  if (targetId) {
    order = pick(data.orders, targetId)
    uiState.selectedOrderId = targetId
    uiState.inspectorOpen = true
  }
  render()
  if (type === 'remind') {
    panel(
      '提醒已生成 · 未发送',
      `<div class="stack"><div class="notice warn">通知渠道尚未接通，请复制下方文案后手动转达。</div>
      <textarea rows="5" readonly>${h(values.message)}</textarea>${btn('copy', icon('copy', 15) + '复制文案', 'btn accent', 'data-n="0"')}</div>`,
    )
  } else {
    drawer.close()
    const messages = {
      draft: '订单草稿已保存',
      review: '已完成人工复核',
      return: '已退回草稿箱',
      publish: '订单已正式发布',
      plan: '已完成拆料排期并派工',
      advance: '进度节点已更新',
      issue: '异常状态已更新',
      daily_log: '生产日报已登记',
      revise: '已发起新一轮改样',
      inspect_fail: '已登记验货不合格返工',
    }
    toast(messages[type] || '操作已保存')
  }
}

async function showDirectory(result, notice) {
  const response = result || await api('users')
  directory = response.users
  panel('用户管理', userDirectory(directory, session.user.id, notice))
}

async function copyValue(value, label) {
  try {
    await navigator.clipboard.writeText(value)
    drawer.close()
    toast(label)
  } catch {
    panel('请手动复制', `<textarea readonly rows="6">${h(value)}</textarea>`)
    drawer.querySelector('textarea').select()
  }
}

async function handleClick(button) {
  const { go, id, task: taskId } = button.dataset
  if (failed && /^(copy|export-|print-)/.test(go)) throw new Error('同步失败，请先刷新数据')
  if (go === 'users') return showDirectory()
  if (go === 'password') return panel('修改口令', passwordForm(session.user))
  if (go === 'generate-password') {
    const input = drawer.querySelector('input[name=password]')
    input.value = crypto.randomUUID().replaceAll('-', '')
    input.type = 'text'
    $('#show-issued').checked = true
    input.select()
    return
  }
  if (go?.startsWith('user-')) {
    const type = go.slice(5)
    return panel(labels[type], editUser(type, pick(directory,id)))
  }
  if (go === 'copy-no') {
    const current = pick(data.orders,id)
    if (current?.no) return copyValue(current.no, '已复制订单号')
    return
  }
  if (go === 'copy-follow' && canManage(session.user.role)) {
    const current = pick(data.orders,id)
    const node = current?.tasks.find(t => t.id === taskId && t.active)
    if (!node || !current.no || !node.ownerId || !node.due) throw new Error('请先在飞书核对单号、经办人和截止日')
    return panel('核对催办文案', `<form id="copy-follow-form" class="stack">
      <textarea rows="7" readonly aria-label="催办文案">${h(followText(current,node))}</textarea>
      <div class="notice info">仅复制到剪贴板。请核对经办人和日期，回飞书手动转达。</div>
      ${submit('复制文案')}</form>`)
  }
  if (go === 'retry') return init()
  if (go === 'cmdk') return openCmdk()
  if (go === 'toggle-sidebar') {
    if (window.innerWidth <= 960) uiState.mobileNavOpen = !uiState.mobileNavOpen
    else uiState.sidebarCollapsed = !uiState.sidebarCollapsed
    return render()
  }
  if (go === 'close-mobile-nav') {
    uiState.mobileNavOpen = false
    return render()
  }
  if (go === 'toggle-inspector') {
    uiState.inspectorOpen = !uiState.inspectorOpen
    if (!uiState.inspectorOpen) uiState.inspectorMaximized = false
    return render()
  }
  if (go === 'maximize-inspector') {
    uiState.inspectorMaximized = !uiState.inspectorMaximized
    return drawInspector()
  }
  if (go === 'close-inspector') {
    order = undefined
    uiState.inspectorOpen = false
    uiState.inspectorMaximized = false
    uiState.selectedOrderId = ''
    return render()
  }
  if (go === 'theme-toggle') {
    const resolved = window.__xudanTheme?.toggle()
    toast(resolved === 'dark' ? '已切换至深色外观' : '已切换至浅色外观')
    return
  }
  if (go === 'theme-set') {
    window.__xudanTheme?.set(id)
    panel('我的账号', accountForm(session))
    return
  }
  if (go === 'account') return panel('我的账号', accountForm(session))
  if (go === 'logout') {
    await api('logout', {})
    if (session.demo) localStorage.setItem('demoLoggedOut', 'yes')
    return logoutScreen()
  }
  if (go === 'sync') return refresh()
  if (go === 'close') return drawer.close()
  if (go === 'nav') return navigate(id, button.dataset.scope ? {scope:button.dataset.scope} : undefined)
  if (go === 'clear') {
    filter = { ...defaults(), scope: filter.scope, view: filter.view, matStatus: '', memoScope: filter.memoScope }
    return render()
  }
  if (go === 'scope') {
    filter = { ...filter, scope: id }
    return render()
  }
  if (go === 'view') {
    filter = { ...filter, view: id }
    return render()
  }
  if (go === 'mat-status') {
    filter = { ...filter, matStatus: id }
    return drawRows()
  }
  if (go === 'memo-scope') {
    filter = { ...filter, memoScope: id }
    return drawRows()
  }
  if (go === 'metric') {
    const nextMetric = filter.metric === id ? '' : id
    if (page === 'overview') {
      return navigate('board', { scope: 'open', metric: nextMetric })
    }
    filter = { ...defaults(), view: filter.view, scope: 'open', metric: nextMetric }
    return render()
  }
  if (go === 'detail' || go === 'back') {
    if (go === 'back') return drawer.close()
    return openInspectorOrder(id || order?.id)
  }
  if (go === 'detail-tab') {
    detailTab = id
    return drawInspector()
  }
  if (go === 'customer') {
    customer = pick(data.customers, id)
    return panel(customer ? '客户档案' : '添加客户', customerForm(customer, data, session))
  }
  if (go === 'vendor') {
    vendor = pick(data.vendors || [], id)
    return panel(vendor ? '编辑外协工艺' : '添加外协工艺', vendorForm(vendor, session))
  }
  if (go === 'draft' || go === 'convert') {
    source = go === 'convert' ? order : undefined
    order = pick(data.orders, id)
    panel(source ? '样品转大货草稿' : order ? '修改订单草稿' : '添加订单', draftForm(order, data, source))
    return wireDraft($('#draft'), order)
  }
  if (go === 'plan') {
    panel('拆料与排期', '<form id="plan">' + planForm(order, data.people, data.vendors || []) + '</form>')
    return wirePlan($('#plan'))
  }
  if (go === 'remind') {
    order = pick(data.orders, id || order?.id)
    panel('核对并生成提醒', reminder(order, taskId))
    const form = $('#remind')
    updateReminder(form, order)
    form.elements.taskId.onchange = () => updateReminder(form, order)
    return
  }
  if (go === 'copy') {
    const text = order.reminders[Number(button.dataset.n)].message
    try {
      await navigator.clipboard.writeText(text)
      toast('已复制文案 · 尚未自动发送')
    } catch {
      panel('请手动复制 · 未发送', `<textarea readonly rows="6">${h(text)}</textarea>`)
      drawer.querySelector('textarea')?.select()
    }
    return
  }
  if (go === 'copy-brief-text') {
    const text = buildBriefText(data, filter.briefScope)
    try {
      await navigator.clipboard.writeText(text)
      toast('已复制飞书群文本简报（未自动发送）')
    } catch {
      panel('请手动复制文本简报', `<textarea readonly rows="12">${h(text)}</textarea>`)
      drawer.querySelector('textarea')?.select()
    }
    return
  }
  if (go === 'copy-memos') {
    const openMemos = (data.memos || []).filter((m) => !m.done)
    const text = openMemos.length
      ? `【我的待办备忘汇总｜${data.today}】\n` +
        openMemos
          .map((m, i) => `${i + 1}. [${m.dueDate || '未设日期'}${m.dueTime ? ' ' + m.dueTime : ''}] ${m.title}${m.orderNo ? '（' + m.orderNo + '）' : ''}`)
          .join('\n')
      : '当前暂无未完成备忘。'
    try {
      await navigator.clipboard.writeText(text)
      toast('已复制个人待办汇总')
    } catch {
      panel('待办备忘汇总', `<textarea readonly rows="10">${h(text)}</textarea>`)
    }
    return
  }
  if (go === 'print-order' || go === 'print-materials') {
    const target = id ? pick(data.orders, id) : order
    if (target) printOrderSheet(target, go === 'print-materials' ? 'materials' : 'order')
    return
  }
  if (go === 'export-orders-csv') {
    downloadCsv(`序单-订单清单-${data.today}.csv`, orderCsvRows(filterOrders(data, 'board', filter), data.today))
    return toast('已导出订单 CSV')
  }
  if (go === 'export-materials-csv') {
    downloadCsv(`序单-物料采购表-${data.today}.csv`, materialCsvRows(filteredMaterials(data, filter), data.today))
    return toast('已导出物料采购表 CSV')
  }
  if (go === 'export-order-csv') {
    const target = id ? pick(data.orders, id) : order
    if (!target) return
    const rows = materialCsvRows(target.tasks.filter(t => t.specs).map(task => ({order:target,task})), data.today)
    downloadCsv(`料单-${target.no}.csv`, rows)
    return toast('已导出本单拆料表 CSV')
  }
  if (go === 'daily-log') {
    order = pick(data.orders, id) || order
    return panel('登记生产日报', dailyLogForm(order, data.today))
  }
  if (go === 'revise') {
    order = pick(data.orders, id) || order
    return panel('发起新一轮改样', reviseForm(order, data.today))
  }
  if (go === 'inspect-fail') {
    task = pick(order.tasks, taskId)
    return panel('验货不合格 · 登记返工', inspectFailForm(order, task))
  }
  if (go === 'quick-advance') {
    order = pick(data.orders, id)
    task = pick(order.tasks, taskId)
    action = 'advance'
    return panel('登记进度', confirmPanel(order, 'advance', task))
  }
  if (go === 'memo-toggle') {
    const m = pick(data.memos || [], id)
    if (m) return save('memo_toggle', { done: !m.done }, m)
  }
  if (go === 'memo-delete') {
    const m = pick(data.memos || [], id)
    if (m) return save('memo_delete', {}, m)
  }
  if (go === 'suggest') {
    return panel(
      '提交流程改进建议',
      `<form id="suggest">
        <label>建议分类<select name="category" required>
          <option value="拆单卡片">拆单卡片</option>
          <option value="提醒规则">提醒规则</option>
          <option value="看板展示">看板展示</option>
          <option value="权限与交接">权限与交接</option>
          <option value="流程与卡片">流程与卡片</option>
        </select></label>
        <label>具体问题与建议<textarea name="content" rows="4" required maxlength="240" placeholder="说明哪个环节漏项、提醒频率或显示需要优化，提交后由负责人审核确认"></textarea></label>
        ${submit('提交建议')}
      </form>`,
    )
  }
  if (go === 'suggest-decide') {
    suggestion = pick(data.suggestions || [], id)
    if (suggestion) return panel('审核流程建议', suggestDecideForm(suggestion))
  }
  if (go === 'return') return save('return')
  if (['review', 'publish', 'advance', 'issue'].includes(go)) {
    action = go
    task = pick(order.tasks, taskId)
    if (go === 'issue') {
      return panel(
        '更新异常',
        `<form id="issue"><label>${h(task.label)} · 留空保存可解除异常<textarea maxlength="120" name="message" rows="4">${h(task.problem)}</textarea></label>${submit('保存异常状态')}</form>`,
      )
    }
    return panel(
      { review: '人工复核', publish: '正式发布', advance: '登记进度' }[go],
      confirmPanel(order, go, task),
    )
  }
}

async function handleSubmit(form) {
  const v = Object.fromEntries(new FormData(form))
  switch (form.getAttribute('id')) {
    case 'copy-follow-form':
      if (failed) throw new Error('同步失败，请先刷新')
      return copyValue(form.querySelector('textarea').value,'已复制催办文案 · 未发送')
    case 'change-password': {
      if (v.password !== v.repeat) throw new Error('两次新口令不一致')
      await api('password', {currentPassword:v.currentPassword, password:v.password})
      logoutScreen()
      return toast('已修改口令，请重新登录')
    }
    case 'manage-user': {
      const type = form.dataset.type
      const result = await api('users',{...v,type})
      return showDirectory(result, labels[type] + '成功 · ' + v.id)
    }
    case 'login':
    case 'switch':
      return login({ ...v, remember: !!v.remember })
    case 'draft':
      return save('draft', readDraft(form, order, source), order)
    case 'customer':
      return save('customer', v, customer || null)
    case 'vendor':
      return save('vendor', v, vendor || null)
    case 'plan':
      return save('plan', readPlan(form))
    case 'issue':
      return save('issue', { taskId: task.id, message: v.message })
    case 'daily-log':
      return save('daily_log', { date: v.date, qty: Number(v.qty), note: v.note })
    case 'revise':
      return save('revise', { reason: v.reason, delivery: v.delivery, splitDue: v.splitDue })
    case 'inspect-fail':
      return save('inspect_fail', { message: v.message })
    case 'quick-memo': {
      await save('memo', { title: v.title, dueDate: v.dueDate, dueTime: v.dueTime, orderId: v.orderId, note: '' }, null)
      return
    }
    case 'suggest':
      return save('suggest', { category: v.category, content: v.content }, null)
    case 'suggest-decide':
      return save('suggest_decide', { status: v.status, decisionNote: v.decisionNote }, suggestion)
    case 'confirm': {
      const step = task?.specs ? (!task.boughtAt ? 'buy' : !task.arrivedAt ? 'arrive' : 'finish') : 'finish'
      return save(action, { taskId: task?.id, step, passed: task?.id === 'inspect', confirm: true })
    }
    case 'remind': {
      const t = pick(order.tasks, v.taskId)
      return save('remind', { ...v, ownerId: t.ownerId, due: t.due })
    }
  }
}

async function run(fn) {
  if (busy) return
  busy = true
  try {
    await fn()
  } catch (err) {
    error(err)
  } finally {
    busy = false
  }
}

document.addEventListener('click', (e) => {
  for (const menu of document.querySelectorAll('details[open]')) {
    if (!menu.contains(e.target) || e.target.closest('button')) menu.open = false
  }
  const cmdkBtn = e.target.closest('[data-cmdk-idx]')
  if (cmdkBtn) {
    const item = cmdkItems[Number(cmdkBtn.dataset.cmdkIdx)]
    cmdk.close()
    if (item) run(() => item.run())
    return
  }
  const b = e.target.closest('[data-go]') || e.target.closest('.order')
  if (!b) return
  if (b.tagName === 'INPUT' && b.type === 'checkbox') return
  if (!b.dataset.go) return openInspectorOrder(b.dataset.id)
  run(() => handleClick(b))
})

drawer.addEventListener('input', (e) => {
  if (e.target.id === 'show-issued') drawer.querySelector('input[name=password]').type = e.target.checked ? 'text' : 'password'
  if (e.target.id !== 'user-search') return
  const q = e.target.value.trim().toLowerCase()
  const entries = Array.from(drawer.querySelectorAll('.access-user'))
  for (const el of entries) el.hidden = !el.textContent.toLowerCase().includes(q)
  $('#no-users').hidden = entries.some(el => !el.hidden)
})

document.addEventListener('change', (e) => {
  const target = e.target
  if (target.dataset?.go === 'memo-toggle') {
    run(() => handleClick(target))
    return
  }
  if (target.dataset?.briefCtrl) {
    if (target.dataset.briefCtrl === 'scope') filter.briefScope = target.value
    if (target.dataset.briefCtrl === 'theme') filter.briefTheme = target.value
    drawBriefStudio()
  }
})

document.addEventListener('submit', (e) => {
  e.preventDefault()
  run(() => handleSubmit(e.target))
})

app.addEventListener('input', (e) => {
  if (!e.target.closest('.filters')) return
  const name = e.target.name
  filter[name === 'query' ? 'q' : name] = e.target.value
  drawRows()
})

cmdk.addEventListener('input', (e) => {
  if (e.target.id === 'cmdk-input') {
    cmdkIndex = 0
    renderCmdkList(e.target.value)
  }
})

cmdk.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault()
    cmdk.close()
    return
  }
  if (!cmdkItems.length) return
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    cmdkIndex = (cmdkIndex + 1) % cmdkItems.length
    renderCmdkList($('#cmdk-input')?.value || '')
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    cmdkIndex = (cmdkIndex - 1 + cmdkItems.length) % cmdkItems.length
    renderCmdkList($('#cmdk-input')?.value || '')
  } else if (e.key === 'Enter') {
    e.preventDefault()
    const item = cmdkItems[cmdkIndex]
    cmdk.close()
    if (item) run(() => item.run())
  }
})

// Paperclip Keyboard-First Global Shortcuts
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    if (cmdk.open) cmdk.close()
    else openCmdk()
    return
  }
  if (!session?.user || session.user.mustChangePassword || !data || drawer.open || cmdk.open) return
  const tag = document.activeElement?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return

  if (e.key === '[') {
    uiState.sidebarCollapsed = !uiState.sidebarCollapsed
    return render()
  }
  if (e.key === ']') {
    uiState.inspectorOpen = !uiState.inspectorOpen
    return render()
  }
  if (e.key === 'Escape') {
    const menu = document.querySelector('details[open]')
    if (menu) {
      menu.open = false
      return
    }
    if (uiState.mobileNavOpen) {
      uiState.mobileNavOpen = false
      return render()
    }
    if (uiState.inspectorMaximized) {
      uiState.inspectorMaximized = false
      return drawInspector()
    }
    if (uiState.inspectorOpen) {
      order = undefined
      uiState.inspectorOpen = false
      uiState.selectedOrderId = ''
      return render()
    }
  }
  if (e.key.toLowerCase() === 'n' && !session.readOnly && canEdit(session.user.role)) {
    e.preventDefault()
    return run(() => handleClick({ dataset: { go: 'draft' } }))
  }
  const now = Date.now()
  if (e.key.toLowerCase() === 'g') {
    lastGTime = now
    return
  }
  if (now - lastGTime < 800) {
    const map = { o: 'overview', b: 'board', t: 'tasks', m: 'materials', p: 'memos', c: 'customers', r: 'brief' }
    const dest = map[e.key.toLowerCase()]
    if (dest && (dest !== 'customers' || canEdit(session.user.role))) {
      lastGTime = 0
      navigate(dest)
    }
  }
})

drawer.addEventListener('close', () => {
  if (!drawer.open) {
    drawer.replaceChildren()
    order = data && pick(data.orders, uiState.selectedOrderId)
  }
})
cmdk.addEventListener('close', () => {
  if (!cmdk.open) cmdk.replaceChildren()
})
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload()
})

setInterval(() => {
  if (
    session?.user && !session.user.mustChangePassword &&
    !document.hidden &&
    !drawer.open &&
    !cmdk.open &&
    !busy &&
    !document.activeElement?.closest('.filters') &&
    !document.activeElement?.closest('#quick-memo')
  ) {
    run(refresh)
  }
}, 60000)

init()
