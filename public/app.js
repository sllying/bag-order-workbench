import { h, icon, btn, pick } from './ui.js'
import { mainPage, results, defaults } from './board.js'
import {
  loginForm,
  accountForm,
  customerForm,
  draftForm,
  wireDraft,
  readDraft,
  detail,
  reminder,
  updateReminder,
  confirmPanel,
  submit,
} from './panels.js'
import { planForm, wirePlan, readPlan } from './plan.js'
import { makeBrief } from './brief.js'

const $ = (selector) => document.querySelector(selector)
const app = $('#app'),
  drawer = $('#drawer')
let data,
  session,
  page = 'board',
  filter = defaults(),
  failed = false,
  busy = false,
  timer
let order, customer, source, task, action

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
    if (res.status === 401 && path !== 'login') logoutScreen()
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
function logoutScreen() {
  data = undefined
  session.user = null
  drawer.close()
  app.innerHTML = loginForm(session)
  page = 'board'
  filter = defaults()
  $('#toast').hidden = true
}
function drawRows() {
  $('#results').innerHTML = results(data, session, page, filter)
}
function render() {
  app.innerHTML = mainPage(data, session, page, filter, failed)
  drawRows()
}
async function refresh() {
  try {
    data = await api('state')
    failed = false
    render()
  } catch (err) {
    failed = true
    if (data) render()
    else if (session?.user || !session)
      app.innerHTML = `<div class="blank">读取失败 · ${h(err.message)}<p>${btn('retry', '重试')} ${session ? btn('logout', '退出登录') : ''}</p></div>`
  }
}
async function login(payload) {
  session = await api('login', payload)
  if (session.demo) localStorage.removeItem('demoLoggedOut')
  data = null
  page = ['sample', 'buyer', 'workshop', 'planner'].includes(session.user.role) ? 'tasks' : 'board'
  filter = defaults()
  drawer.close()
  await refresh()
}
async function init() {
  try {
    session = await api('session')
    if (!session.user && session.demo && !localStorage.getItem('demoLoggedOut'))
      return await login({ id: 'director' })
    if (!session.user) return logoutScreen()
    if (['sample', 'buyer', 'workshop', 'planner'].includes(session.user.role)) page = 'tasks'
    await refresh()
  } catch (err) {
    app.innerHTML = '<div class="blank">无法读取工作台，请检查服务状态。' + btn('retry', '重试') + '</div>'
  }
}

function panel(title, body, back = false) {
  drawer.innerHTML = `<div class="drawer-header">${back ? btn('back', icon('back'), 'square', 'aria-label="返回订单"') : ''}<h2 id="panel-title">${h(title)}</h2>${btn('close', icon('close', 22), 'square', 'aria-label="关闭"')}</div>
    <div class="drawer-body">${body}<div role="alert"></div></div>`
  if (!drawer.open) drawer.showModal()
  drawer.scrollTop = 0
}
function showOrder(id) {
  order = pick(data.orders, id)
  if (!order) return drawer.close()
  panel('订单详情', detail(order, data, session))
}
function showBrief() {
  if (failed) return toast('同步失败，请刷新后再导出简报')
  const pages = makeBrief({ today: data.today, orders: data.orders.filter((o) => o.status === 'published') })
  panel(
    '每日图片简报',
    '<div class="notice">当前账号可见的全部正式订单。增量按今日新发布统计，不受页面筛选影响。仅用于预览和导出，未发送。</div><div id="brief"></div>',
  )
  pages.forEach((canvas, i) => {
    const a = document.createElement('a')
    a.download = `订单简报-${data.today}-${i + 1}.png`
    a.href = canvas.toDataURL('image/png')
    a.className = 'btn primary'
    a.innerHTML = icon('download') + '导出 PNG · ' + (i + 1) + ' / ' + pages.length
    $('#brief').append(a, canvas)
  })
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
  if (type === 'draft' || type === 'publish' || type === 'customer') {
    page = type === 'customer' ? 'customers' : type === 'draft' ? 'drafts' : 'board'
    filter = defaults()
  }
  render()
  if (type === 'customer') {
    drawer.close()
    return toast('客户已保存')
  }
  const target = id || data.orders.find((o) => o.no === values.no?.normalize('NFKC').trim())?.id
  showOrder(target)
  if (type === 'remind') {
    panel(
      '提醒已生成 · 未发送',
      `<div class="stack"><div class="notice">渠道未接通，请复制后自行转达。</div>
      <textarea rows="5" readonly>${h(values.message)}</textarea>${btn('copy', icon('copy') + '复制文案', 'btn primary', 'data-n="0"')}</div>`,
      true,
    )
  }
}
async function handleClick(button) {
  const { go, id, task: taskId } = button.dataset
  if (go === 'retry') return init()
  if (go === 'account') return panel('我的账号', accountForm(session))
  if (go === 'logout') {
    await api('logout', {})
    if (session.demo) localStorage.setItem('demoLoggedOut', 'yes')
    return logoutScreen()
  }
  if (go === 'sync') return refresh()
  if (go === 'close') return drawer.close()
  if (go === 'nav' || go === 'clear' || go === 'scope' || go === 'metric') {
    if (go === 'nav') page = id
    const old = filter
    filter = defaults()
    if (go === 'scope') filter.scope = id
    if (go === 'metric') filter.metric = old.metric === id ? '' : id
    render()
    return
  }
  if (go === 'brief') return showBrief()
  if (go === 'detail' || go === 'back') return showOrder(id || order.id)
  if (go === 'customer') {
    customer = pick(data.customers, id)
    return panel(customer ? '客户档案' : '添加客户', customerForm(customer, data, session))
  }
  if (go === 'draft' || go === 'convert') {
    source = go === 'convert' ? order : undefined
    order = pick(data.orders, id)
    panel(source ? '样品转大货' : order ? '修改草稿' : '添加订单', draftForm(order, data, source))
    return wireDraft($('#draft'), order)
  }
  if (go === 'plan') {
    panel('拆料与排期', '<form id="plan">' + planForm(order, data.people) + '</form>', true)
    return wirePlan($('#plan'))
  }
  if (go === 'remind') {
    order = pick(data.orders, id)
    panel('核对提醒', reminder(order, taskId), true)
    const form = $('#remind')
    updateReminder(form, order)
    form.elements.taskId.onchange = () => updateReminder(form, order)
    return
  }
  if (go === 'copy') {
    const text = order.reminders[Number(button.dataset.n)].message
    try {
      await navigator.clipboard.writeText(text)
      button.textContent = '已复制 · 未发送'
    } catch {
      panel('请长按复制 · 未发送', `<textarea readonly rows="6">${h(text)}</textarea>`, true)
      drawer.querySelector('textarea').select()
    }
    return
  }
  if (go === 'return') return save('return')
  if (['review', 'publish', 'advance', 'issue'].includes(go)) {
    action = go
    task = pick(order.tasks, taskId)
    if (go === 'issue')
      return panel(
        '更新异常',
        `<form id="issue"><label>${h(task.label)} · 留空保存可解除异常<textarea maxlength="120" name="message" rows="4">${h(task.problem)}</textarea></label>${submit('保存')}</form>`,
        true,
      )
    return panel(
      { review: '人工复核', publish: '正式发布', advance: '登记进度' }[go],
      confirmPanel(order, go, task),
      true,
    )
  }
}
async function handleSubmit(form) {
  const v = Object.fromEntries(new FormData(form))
  // The account form has a control named "id", which shadows form.id.
  switch (form.getAttribute('id')) {
    case 'login':
    case 'switch':
      return login({ ...v, remember: !!v.remember })
    case 'draft':
      return save('draft', readDraft(form, order, source), order)
    case 'customer':
      return save('customer', v, customer || null)
    case 'plan':
      return save('plan', readPlan(form))
    case 'issue':
      return save('issue', { taskId: task.id, message: v.message })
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
  if (e.target === drawer && e.clientX < drawer.getBoundingClientRect().left) return drawer.close()
  const b = e.target.closest('[data-go]') || e.target.closest('.order')
  if (!b) return
  if (!b.dataset.go) return showOrder(b.dataset.id)
  run(() => handleClick(b))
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
drawer.addEventListener('close', () => {
  if (!drawer.open) drawer.replaceChildren()
})
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload()
})
setInterval(() => {
  if (
    session?.user &&
    !document.hidden &&
    !drawer.open &&
    !busy &&
    !document.activeElement?.closest('.filters')
  )
    run(refresh)
}, 60000)
init()
