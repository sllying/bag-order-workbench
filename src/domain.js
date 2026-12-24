import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import {
  check,
  allow,
  date,
  day,
  field,
  key,
  manager,
  business,
  canSeeCustomer,
  canSee,
  person,
  current,
  setPlan,
  requirements,
  verifyBulk,
  followUp,
  inferCategory,
} from './rules.js'

export const emptyState = () => ({ customers: [], orders: [], vendors: [], memos: [], suggestions: [] })
const ensureCollections = (state) => {
  state.vendors ||= []
  state.memos ||= []
  state.suggestions ||= []
}
const conflict = (ok, msg = '内容已更新，请刷新后再试') => check(ok, msg, 409)
const match = (list, id) => list.find((x) => x.id === id)
const nowISO = () => new Date().toISOString()

function saveCustomer(state, u, users, a, id) {
  allow(business(u))
  const old = match(state.customers, a.id)
  if (a.id) {
    allow(old && canSeeCustomer(old, u))
    conflict(old.version === a.version)
  }
  const name = field(a.name)
  const code = field(a.code, 32, false) || old?.code || 'C-' + id.slice(0, 8).toUpperCase()
  conflict(
    !state.customers.some((c) => c !== old && (key(c.name) === key(name) || key(c.code) === key(code))),
    '名称或代号已占用，请核对后重试',
  )
  const salesId = old?.salesId || (u.role === 'sales' ? u.id : person(users, a.salesId, 'sales'))
  const value = { name, code, salesId, note: field(a.note, 180, false), version: (old?.version || 0) + 1 }
  if (old) Object.assign(old, value)
  else state.customers.unshift({ id, ...value })
}

function saveDraft(state, u, users, a, id, today, at) {
  allow(business(u))
  const old = match(state.orders, a.id)
  if (a.id) {
    allow(old && canSee(old, u))
    conflict(old.status === 'draft' && old.version === a.version)
  }
  const c = match(state.customers, a.customerId)
  allow(c && canSeeCustomer(c, u))
  check(['sample', 'bulk'].includes(a.kind), '请选择订单类型')
  const no = field(a.no, 32)
  conflict(!state.orders.some((o) => o !== old && key(o.no) === key(no)), '单号已占用，请核对后重试')
  check(Number.isSafeInteger(a.qty) && a.qty > 0 && a.qty <= 1e9, '请输入有效的订单数量')
  check(date(a.delivery) >= today, '客户交期不能早于今天')
  let sampleConfirmation = null
  if (a.sampleId) {
    const sample = match(state.orders, a.sampleId)
    allow(sample && canSee(sample, u) && sample.customerId === c.id)
    const saved = old?.sampleConfirmation?.sampleId === sample.id ? old.sampleConfirmation : null
    const approved = a.approved === true && a.ordered === true
    const unchanged = saved && a.approved === undefined && a.ordered === undefined
    check(
      a.kind === 'bulk' &&
        sample.kind === 'sample' &&
        sample.status === 'published' &&
        sample.tasks.length &&
        !current(sample).length &&
        (approved || unchanged),
      '关联大货前必须完成寄样，并确认客户认可且已下单',
    )
    conflict(!state.orders.some((o) => o !== old && o.sampleId === sample.id), '此样品已有对应大货单')
    sampleConfirmation = saved || { sampleId: sample.id, approved: true, ordered: true, actor: u.id, at }
  }
  const value = {
    no,
    kind: a.kind,
    title: field(a.title),
    style: field(a.style, 40, false),
    qty: a.qty,
    customerId: c.id,
    salesId: c.salesId,
    delivery: a.delivery,
    plannerId: person(users, a.plannerId, 'planner'),
    splitDue: date(a.splitDue, a.delivery),
    sampleId: a.sampleId || '',
    note: field(a.note, 180, false),
    ...requirements(a),
    sampleConfirmation,
    version: (old?.version || 0) + 1,
  }
  const confirmed = sampleConfirmation && sampleConfirmation !== old?.sampleConfirmation
  if (old) Object.assign(old, value)
  else
    state.orders.unshift({
      id,
      status: 'draft',
      round: 1,
      revisions: [],
      productionLogs: [],
      tasks: [],
      reminders: [],
      history: [],
      ...value,
    })
  const d = old || state.orders[0]
  d.history.unshift({ at, actor: u.id, text: confirmed ? '保存草稿 · 已确认客户认可样品并下单' : '保存草稿' })
}

function saveVendor(state, u, a, id) {
  allow(manager(u))
  ensureCollections(state)
  const old = match(state.vendors, a.id)
  if (a.id) {
    allow(Boolean(old))
    conflict(old.version === a.version)
  }
  const craft = field(a.craft, 40)
  const name = field(a.name, 80)
  conflict(
    !state.vendors.some((v) => v !== old && key(v.craft) === key(craft) && key(v.name) === key(name)),
    '同工艺下已存在该外协名称',
  )
  const contact = field(a.contact || '', 80, false)
  const leadDaysRaw = a.leadDays === '' || a.leadDays == null ? null : Number(a.leadDays)
  if (leadDaysRaw !== null) check(Number.isSafeInteger(leadDaysRaw) && leadDaysRaw >= 1 && leadDaysRaw <= 90, '参考周期请填写 1 至 90 天')
  const note = field(a.note || '', 160, false)
  const value = { craft, name, contact, leadDays: leadDaysRaw, note, version: (old?.version || 0) + 1 }
  if (old) Object.assign(old, value)
  else state.vendors.unshift({ id, ...value })
}

function saveMemo(state, u, a, id, at) {
  ensureCollections(state)
  const old = match(state.memos, a.id)
  if (old) allow(old.ownerId === u.id)
  const title = field(a.title, 140)
  const dueDate = a.dueDate ? date(a.dueDate) : ''
  const dueTime = field(a.dueTime || '', 16, false)
  if (dueTime) check(/^\d{2}:\d{2}$/.test(dueTime), '时间格式请使用 HH:MM')
  let orderId = ''
  if (a.orderId) {
    const linked = match(state.orders, a.orderId)
    allow(linked && canSee(linked, u))
    orderId = linked.id
  }
  const note = field(a.note || '', 200, false)
  if (old) {
    Object.assign(old, { title, dueDate, dueTime, orderId, note })
  } else {
    state.memos.unshift({
      id,
      ownerId: u.id,
      title,
      dueDate,
      dueTime,
      orderId,
      note,
      done: false,
      createdAt: at,
      doneAt: '',
    })
  }
}

function toggleMemo(state, u, a, at) {
  ensureCollections(state)
  const m = match(state.memos, a.id)
  allow(m && m.ownerId === u.id)
  m.done = typeof a.done === 'boolean' ? a.done : !m.done
  m.doneAt = m.done ? at : ''
}

function deleteMemo(state, u, a) {
  ensureCollections(state)
  const idx = state.memos.findIndex((m) => m.id === a.id)
  allow(idx >= 0 && state.memos[idx].ownerId === u.id)
  state.memos.splice(idx, 1)
}

function addSuggestion(state, u, a, id, at) {
  ensureCollections(state)
  const category = field(a.category || '流程与卡片', 24)
  check(['拆单卡片', '提醒规则', '看板展示', '权限与交接', '流程与卡片'].includes(category), '请选择有效建议分类')
  const content = field(a.content, 240)
  state.suggestions.unshift({
    id,
    authorId: u.id,
    category,
    content,
    status: 'pending',
    decisionNote: '',
    decidedBy: '',
    decidedAt: '',
    createdAt: at,
  })
}

function decideSuggestion(state, u, a, at) {
  allow(u.role === 'director')
  ensureCollections(state)
  const item = match(state.suggestions, a.id)
  check(item, '未找到该条建议', 404)
  check(['approved', 'rejected'].includes(a.status), '请选择审核结论')
  item.status = a.status
  item.decisionNote = field(a.decisionNote || '', 200, false)
  item.decidedBy = u.id
  item.decidedAt = at
}

function logProduction(o, u, a, today, at) {
  check(o.kind === 'bulk', '仅大货订单可登记生产日报')
  const line = match(o.tasks, 'line')
  check(line, '订单尚未拆料排期')
  allow(line.ownerId === u.id)
  const logDate = a.date ? date(a.date) : today
  const qty = Number(a.qty)
  check(Number.isSafeInteger(qty) && qty > 0 && qty <= 1e9, '请输入有效的当日产量')
  const note = field(a.note || '', 160, false)
  o.productionLogs ||= []
  o.productionLogs.unshift({ at, date: logDate, qty, note, actor: u.id })
  const total = o.productionLogs.reduce((sum, item) => sum + item.qty, 0)
  return `生产日报 · ${logDate} 产出 ${qty} 件（累计 ${total} / ${o.qty} 件）${note ? ' · ' + note : ''}`
}

function reviseSample(o, u, a, today, at) {
  allow(business(u))
  check(o.kind === 'sample', '仅样品单支持发起改样轮次')
  check(o.tasks.length && !current(o).length, '样品寄出完成后方可发起新一轮改样')
  const reason = field(a.reason, 200)
  const delivery = date(a.delivery)
  check(delivery >= today, '新交期不能早于今天')
  const splitDue = date(a.splitDue, delivery)
  const prevRound = o.round || 1
  o.revisions ||= []
  o.revisions.unshift({
    round: prevRound,
    finishedAt: o.tasks.at(-1)?.doneAt || at,
    delivery: o.delivery,
    reason,
    actor: u.id,
    at,
  })
  o.round = prevRound + 1
  o.delivery = delivery
  o.splitDue = splitDue
  o.buyerId = ''
  o.tasks = [
    {
      id: 'split',
      label: '拆料排期',
      stage: '拆料排期',
      ownerId: o.plannerId,
      due: splitDue,
    },
  ]
  return `发起第 ${o.round} 轮改样 · ${reason}`
}

function inspectFail(o, u, a) {
  const task = match(current(o), 'inspect')
  conflict(task, '当前不在第三方验货节点')
  allow(task.ownerId === u.id)
  const reason = field(a.message, 120)
  task.problem = '验货不合格返工：' + reason
  task.reworkCount = (task.reworkCount || 0) + 1
  return `第三方验货不合格（第 ${task.reworkCount} 次返工，最晚发货不变）· ${reason}`
}

function progress(o, u, a, at) {
  const task = match(current(o), a.taskId)
  conflict(task, '该节点尚未开始或已经完成')
  allow(task.ownerId === u.id)
  if (a.type === 'issue') {
    task.problem = field(a.message, 120, false)
    return task.label + (task.problem ? ' · ' + task.problem : ' · 已解除异常')
  }
  if (task.specs && !task.arrivedAt) {
    if (!task.boughtAt) {
      check(a.step === 'buy', '请先登记采购')
      task.boughtAt = at
      return task.label + ' · 已采购'
    }
    check(a.step === 'arrive', '请确认到料')
    task.arrivedAt = at
    task.procuredBy = task.ownerId
    task.ownerId = match(o.tasks, 'line').ownerId
    task.stage = '到料交接'
    task.problem = ''
    return task.label + ' · 已到，待接收'
  }
  check(a.step === 'finish', '请确认当前节点')
  if (task.id === 'inspect') check(a.passed === true, '需确认验货合格')
  task.doneAt = at
  task.problem = ''
  return task.label + (task.specs ? ' · 已交接' : ' · 已完成')
}

function remind(o, u, a, at) {
  allow(manager(u))
  const t = match(current(o), a.taskId)
  conflict(t && a.ownerId === t.ownerId && a.due === t.due, '负责人或截止日期有变，请重新核对')
  const message = field(a.message, 300)
  conflict(
    !o.reminders.some((r) => r.taskId === t.id && r.ownerId === t.ownerId && day(r.at) === day(at)),
    '今天已生成该节点的提醒，请复制已有文案',
  )
  o.reminders.unshift({
    at,
    taskId: t.id,
    due: t.due,
    ownerId: t.ownerId,
    actor: u.id,
    message,
    result: '未发送 · 未接通通知渠道',
  })
  return t.label + ' · 已生成提醒，未发送'
}

export function mutate(state, u, users, a, at = nowISO(), id = randomUUID()) {
  ensureCollections(state)
  const today = day(at)
  if (a.type === 'customer') return saveCustomer(state, u, users, a, id)
  if (a.type === 'draft') return saveDraft(state, u, users, a, id, today, at)
  if (a.type === 'vendor') return saveVendor(state, u, a, id)
  if (a.type === 'memo') return saveMemo(state, u, a, id, at)
  if (a.type === 'memo_toggle') return toggleMemo(state, u, a, at)
  if (a.type === 'memo_delete') return deleteMemo(state, u, a)
  if (a.type === 'suggest') return addSuggestion(state, u, a, id, at)
  if (a.type === 'suggest_decide') return decideSuggestion(state, u, a, at)
  const o = match(state.orders, a.id)
  allow(o && canSee(o, u))
  conflict(o.version === a.version)
  let text
  if (['review', 'publish', 'return'].includes(a.type)) {
    allow(business(u))
    conflict(o.status === (a.type === 'review' ? 'draft' : 'reviewed'))
    if (a.type === 'return') {
      o.status = 'draft'
      text = '退回修改'
    } else {
      check(a.confirm === true && o.delivery >= today, '请核对订单内容及交期')
      if (o.kind === 'bulk') verifyBulk(o, today)
      if (a.type === 'review') {
        o.status = 'reviewed'
        text = '人工复核通过'
      } else {
        o.status = 'published'
        o.publishedDay = today
        o.tasks.push({
          id: 'split',
          label: '拆料排期',
          stage: '拆料排期',
          ownerId: o.plannerId,
          due: o.splitDue,
        })
        text = '正式发布'
      }
    }
  } else {
    conflict(o.status === 'published')
    if (a.type === 'plan') {
      allow(o.plannerId === u.id && u.role === 'planner')
      conflict(o.tasks.length === 1)
      setPlan(o, a, users)
      o.tasks[0].doneAt = at
      o.tasks[0].problem = ''
      text = '已拆料并派发'
    } else if (a.type === 'remind') text = remind(o, u, a, at)
    else if (a.type === 'daily_log') text = logProduction(o, u, a, today, at)
    else if (a.type === 'revise') text = reviseSample(o, u, a, today, at)
    else if (a.type === 'inspect_fail') text = inspectFail(o, u, a)
    else {
      check(['issue', 'advance'].includes(a.type), '未知动作')
      check(a.taskId !== 'split' || a.type === 'issue', '请先完成拆料排期')
      text = progress(o, u, a, at)
    }
  }
  o.version++
  o.history.unshift({ at, actor: u.id, text })
}

// The private adapter normalizes confirmed source events. No source-specific keys reach the browser.
export function validateSnapshot(snapshot, users) {
  check(snapshot?.version === 1 && Array.isArray(snapshot.events))
  const state = emptyState()
  const seen = new Map()
  const validTime = (t) => typeof t === 'string' && !isNaN(Date.parse(t)) && new Date(t).toISOString() === t
  check(validTime(snapshot.syncedAt))
  let previous = ''
  for (const e of snapshot.events) {
    const { eventId, actorId, action, at } = e
    check(typeof eventId === 'string' && /^[a-zA-Z0-9._:-]{1,100}$/.test(eventId))
    if (seen.has(eventId)) {
      conflict(isDeepStrictEqual(seen.get(eventId), { actorId, action }), '来源事件内容冲突')
      continue
    }
    check(validTime(at) && previous <= at && at <= snapshot.syncedAt)
    previous = at
    const u = match(users, actorId)
    check(u && action)
    mutate(state, u, users, action, at, eventId)
    seen.set(eventId, { actorId, action })
  }
  state.syncedAt = snapshot.syncedAt
  return state
}

export function view(state, u, users) {
  const today = day()
  const label = (id) => match(users, id)?.name || '未匹配'
  const details = business(u)
  // Current records carry explicit activity and completion facts. They need no
  // synthetic customer, event history or inferred sequence of finished steps.
  const records = state.version === 2
  const orders = state.orders
    .filter((o) => canSee(o, u))
    .map((o) => {
      const c = records
        ? { code: o.customerCode, name: o.customerName || o.customerCode }
        : match(state.customers, o.customerId)
      const active = records
        ? o.tasks.filter((t) => t.active).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'))
        : current(o)
      const late = (t) => t.due && t.due < today
      const urgent = (t) => Boolean(t.problem || late(t))
      const first = active.find(urgent) || active[0]
      const fallbackOwner = records && !o.completed ? '未匹配' : o.status === 'published' ? '' : label(o.salesId)
      const issues = active
        .filter(urgent)
        .map(
          (t) =>
            `${t.label} · ${label(t.ownerId)} · ${[late(t) ? '已延期' : '', t.problem].filter(Boolean).join('，')}`,
        )
      const stage =
        first?.stage ||
        { draft: '草稿', reviewed: '待发布' }[o.status] ||
        (records && !o.completed && '进度待核对') ||
        (o.kind === 'sample' ? '已寄样' : '已发货')
      const tasks = o.tasks.map((t) => {
        const { vendor, ...safe } = t
        return {
          ...safe,
          owner: label(t.ownerId),
          role: match(users, t.ownerId)?.role,
          active: active.includes(t),
          mine: active.includes(t) && t.ownerId === u.id,
          vendor: manager(u) ? vendor : undefined,
          procuredName: t.procuredBy ? label(t.procuredBy) : undefined,
        }
      })
      const logs = o.productionLogs || []
      const producedQty = records ? o.producedQty : logs.reduce((sum, item) => sum + item.qty, 0)
      const canSeeProduction = details || u.role === 'workshop'
      const canSeeRevisions = details || u.role === 'sample'
      return {
        id: o.id,
        no: o.no,
        kind: o.kind,
        status: o.status,
        round: records ? o.round : o.round || 1,
        category: inferCategory(o.title, o.category),
        title: o.title,
        style: o.style,
        qty: o.qty,
        color: o.color || '',
        material: o.material || '',
        size: o.size || '',
        logoRequest: o.logoRequest || '',
        split: o.split ?? null,
        batches: o.batches || [],
        delivery: o.delivery,
        splitDue: o.splitDue,
        version: o.version,
        publishedDay: o.publishedDay,
        customer: details ? c.name : c.code,
        shipDue: match(o.tasks, 'ship')?.due,
        tasks,
        stage,
        follow: followUp(o, active, today),
        due: first?.due || '',
        owner: first ? label(first.ownerId) : fallbackOwner,
        issue: issues.join('；'),
        missing: active.filter((t) => t.specs && !t.arrivedAt).map((t) => t.label),
        mine: tasks.some((t) => t.mine),
        sales: label(o.salesId),
        planner: label(o.plannerId),
        buyer: o.buyerId ? label(o.buyerId) : '',
        ...(canSeeProduction && o.kind === 'bulk' && {
          producedQty,
          productionLogs: logs.map((entry) => ({ ...entry, by: label(entry.actor) })),
        }),
        ...(canSeeRevisions && o.kind === 'sample' && {
          revisions: (o.revisions || []).map((rev) => ({ ...rev, by: label(rev.actor) })),
        }),
        ...(details && {
          customerId: c.id,
          plannerId: o.plannerId,
          sampleId: o.sampleId,
          note: o.note,
          payment: o.payment || '',
          batchDetails: o.batchDetails || [],
          sampleConfirmation: o.sampleConfirmation || null,
          history: o.history.map((h) => ({ ...h, by: label(h.actor) })),
        }),
        ...(manager(u) && {
          reminders: o.reminders.map((r) => ({ ...r, by: label(r.actor), to: label(r.ownerId) })),
        }),
      }
    })
  const people = users
    .filter((p) => manager(u) || p.id === u.id || (u.role === 'sales' && p.role === 'planner'))
    .map(({ id, name, role }) => ({ id, name, role }))
  const vendors = manager(u) ? (state.vendors || []).map((v) => ({ ...v })) : []
  const memos = (state.memos || [])
    .filter((m) => m.ownerId === u.id)
    .map((m) => {
      const linked = m.orderId ? match(orders, m.orderId) : null
      return { ...m, orderNo: linked?.no || '', orderTitle: linked?.title || '' }
    })
  const suggestions = (state.suggestions || [])
    .filter((s) => manager(u) || s.authorId === u.id)
    .map((s) => ({
      ...s,
      by: label(s.authorId),
      authorRole: match(users, s.authorId)?.role || '',
      decidedByName: s.decidedBy ? label(s.decidedBy) : '',
    }))
  return {
    today,
    syncedAt: state.syncedAt || nowISO(),
    people,
    orders,
    customers: state.customers
      .filter((c) => canSeeCustomer(c, u))
      .map((c) => ({ ...c, sales: label(c.salesId) })),
    vendors,
    memos,
    suggestions,
  }
}
