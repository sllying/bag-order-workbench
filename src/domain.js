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
} from './rules.js'

export const emptyState = () => ({ customers: [], orders: [] })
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
  else state.orders.unshift({ id, status: 'draft', tasks: [], reminders: [], history: [], ...value })
  const d = old || state.orders[0]
  d.history.unshift({ at, actor: u.id, text: confirmed ? '保存草稿 · 已确认客户认可样品并下单' : '保存草稿' })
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
  const today = day(at)
  if (a.type === 'customer') return saveCustomer(state, u, users, a, id)
  if (a.type === 'draft') return saveDraft(state, u, users, a, id, today, at)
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
  const orders = state.orders
    .filter((o) => canSee(o, u))
    .map((o) => {
      const c = match(state.customers, o.customerId)
      const active = current(o)
      const urgent = (t) => Boolean(t.problem || t.due < today)
      const first = active.find(urgent) || active[0]
      const issues = active
        .filter(urgent)
        .map(
          (t) =>
            `${t.label} · ${label(t.ownerId)} · ${[t.due < today ? '已延期' : '', t.problem].filter(Boolean).join('，')}`,
        )
      const stage =
        first?.stage ||
        { draft: '草稿', reviewed: '待发布' }[o.status] ||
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
      return {
        id: o.id,
        no: o.no,
        kind: o.kind,
        status: o.status,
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
        owner: first ? label(first.ownerId) : o.status === 'published' ? '' : label(o.salesId),
        issue: issues.join('；'),
        missing: active.filter((t) => t.specs && !t.arrivedAt).map((t) => t.label),
        mine: tasks.some((t) => t.mine),
        sales: label(o.salesId),
        planner: label(o.plannerId),
        buyer: o.buyerId ? label(o.buyerId) : '',
        ...(details && {
          customerId: c.id,
          plannerId: o.plannerId,
          sampleId: o.sampleId,
          note: o.note,
          payment: o.payment || '',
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
  return {
    today,
    syncedAt: state.syncedAt || nowISO(),
    people,
    orders,
    customers: state.customers
      .filter((c) => canSeeCustomer(c, u))
      .map((c) => ({ ...c, sales: label(c.salesId) })),
  }
}
