import { view } from './domain.js'
import { check, date, day, field, manager } from './rules.js'

const record = (value) => value && typeof value === 'object' && !Array.isArray(value)
const validKey = (id) => typeof id === 'string' && /^[\w.:-]{1,100}$/.test(id)
const text = (value, max = 80) => field(value, max, false)
const dateOrEmpty = (value) => value == null || value === '' ? '' : date(value)

function number(value, min = 1) {
  if (value == null || value === '') return null
  check(Number.isSafeInteger(value) && value >= min)
  return value
}

function instant(value, cutoff) {
  if (value == null || value === '') return null
  check(typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value)
  check(!cutoff || value <= cutoff)
  return value
}

function uniqueRows(rows = []) {
  check(Array.isArray(rows))
  const ids = new Set()
  for (const row of rows) {
    check(record(row) && validKey(row.id) && !ids.has(row.id))
    ids.add(row.id)
  }
  return rows
}

// A private adapter must also grant this specific viewer access. Local URLs,
// whole tables, arbitrary query parameters and shared links are not forwarded.
function originalLink(value) {
  if (typeof value !== 'string' || value.length > 1024 || !URL.canParse(value)) return
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash) return
  if (!/^[a-z0-9][a-z0-9-]*\.feishu\.cn$/.test(url.hostname)) return
  if (/^\/(?:docx|wiki|file)\/[a-zA-Z0-9_-]+$/.test(url.pathname) && !url.search) return url.href
  if (!/^\/base\/[a-zA-Z0-9_-]+$/.test(url.pathname)) return
  const params = url.searchParams
  if (!params.has('table') || !params.has('record')) return
  for (const [k, v] of params) {
    if (!['table', 'view', 'record'].includes(k) || !validKey(v) || params.getAll(k).length !== 1) return
  }
  return url.href
}

function taskTypes(sample) {
  const maker = sample ? 'sample' : 'workshop'
  const steps = new Map([
    ['split', ['拆料排期', 'planner']],
    ['logo', ['Logo 工艺', 'planner']],
    ['line', [sample ? '打版' : '生产上线', maker]],
    ['pack', ['包装', maker]],
    ['inspect', ['第三方验货', 'sales']],
    ['ship', [sample ? '寄样' : '发货', 'sales']],
  ])
  if (sample) steps.set('photo', ['样品拍照', 'sample'])
  return steps
}
const taskTypesByKind = { sample: taskTypes(true), bulk: taskTypes(false) }

function taskFrom(row, order, staff, syncedAt) {
  const { id } = row
  const steps = taskTypesByKind[order.kind]
  const task = {
    id,
    due: dateOrEmpty(row.due),
    active: row.active === true,
    doneAt: instant(row.doneAt, syncedAt),
    problem: text(row.problem, 180),
  }
  check(row.active == null || typeof row.active === 'boolean')
  check(!(task.active && task.doneAt))
  let role
  if (Array.isArray(row.specs)) {
    check(/^m[\w.:-]+$/.test(id) && row.specs.length <= 50)
    check(typeof row.self === 'boolean')
    task.label = field(row.label)
    task.specs = row.specs.map((s) => field(s, 100))
    task.self = row.self
    task.boughtAt = instant(row.boughtAt, syncedAt)
    task.arrivedAt = instant(row.arrivedAt, syncedAt)
    check(!task.arrivedAt || !task.boughtAt || task.arrivedAt >= task.boughtAt)
    check(!task.doneAt || !task.arrivedAt || task.doneAt >= task.arrivedAt)
    task.stage = task.arrivedAt || task.doneAt ? '到料交接' : '采购到料'
    const buyerRole = task.self ? 'planner' : 'buyer'
    task.procuredBy = staff(row.procuredBy, buyerRole)
    role = task.arrivedAt || task.doneAt ? steps.get('line')[1] : buyerRole
  } else {
    check(steps.has(id))
    const [stage, ownerRole] = steps.get(id)
    role = ownerRole
    task.stage = stage
    task.label = id === 'logo' && order.logoRequest ? stage + ' · ' + order.logoRequest : stage
    if (id === 'logo') task.vendor = text(row.vendor)
  }
  const ownerId = staff(row.ownerId, role)
  const assigned = { buyer: order.buyerId, sales: order.salesId, planner: order.plannerId }
  task.ownerId = role in assigned && assigned[role] !== ownerId ? '' : ownerId
  return task
}

function normalize(snapshot, users) {
  check(snapshot?.version === 2 && Array.isArray(snapshot.orders))
  const syncedAt = instant(snapshot.syncedAt)
  const syncedDay = syncedAt && day(syncedAt)
  const pendingCount = number(snapshot.pendingCount, 0)
  const roster = new Map(users.map((u) => [u.id, u.role]))
  const staff = (id, role) => roster.get(id) === role ? id : ''
  const orders = []
  for (const row of uniqueRows(snapshot.orders)) {
    // A row, number, assignment or publication date alone is not proof of publication.
    if (row.status !== 'published' || !validKey(row.publicationRef)) continue
    check(['sample', 'bulk'].includes(row.kind))
    const bulk = row.kind === 'bulk'
    const publishedDay = dateOrEmpty(row.publishedDay)
    check(!syncedDay || !publishedDay || publishedDay <= syncedDay)
    const batchDetails = uniqueRows(row.batchDetails).map((b) => ({
      id: b.id,
      date: dateOrEmpty(b.date),
      qty: number(b.qty),
      paymentStatus: text(b.paymentStatus, 16),
    }))
    check(!batchDetails.length || (bulk && row.split === true))
    check(row.split == null || (bulk && typeof row.split === 'boolean'))
    const order = {
      id: row.id,
      no: text(row.no, 40),
      kind: row.kind,
      status: 'published',
      publishedDay,
      title: text(row.title),
      style: text(row.style),
      category: text(row.category, 24),
      customerName: text(row.customerName),
      customerCode: text(row.customerCode),
      qty: number(row.qty),
      round: bulk ? null : number(row.round),
      color: text(row.color),
      material: text(row.material),
      size: text(row.size),
      logoRequest: text(row.logoRequest),
      delivery: dateOrEmpty(row.delivery),
      splitDue: dateOrEmpty(row.splitDue),
      split: row.split ?? null,
      batches: batchDetails.map((b) => b.date),
      batchDetails,
      salesId: staff(row.salesId, 'sales'),
      buyerId: staff(row.buyerId, 'buyer'),
      plannerId: staff(row.plannerId, 'planner'),
      payment: bulk ? text(row.payment, 16) : '',
      note: text(row.note, 180),
      producedQty: bulk ? number(row.producedQty, 0) : null,
      sourceUrl: originalLink(row.sourceUrl),
      sourceReaders: Array.isArray(row.sourceReaders) ? row.sourceReaders : [],
      history: [],
      reminders: [],
    }
    order.tasks = uniqueRows(row.tasks).map((t) => taskFrom(t, order, staff, syncedAt))
    order.completed = order.tasks.some((t) => t.id === 'ship' && t.doneAt)
    check(!order.completed || !order.tasks.some((t) => t.active))
    orders.push(order)
  }
  // The aggregate, if supplied, already includes any unconfirmed records in the file.
  check(pendingCount === null || pendingCount >= snapshot.orders.length - orders.length)
  return { version: 2, syncedAt, pendingCount, customers: [], orders }
}

export function validateRecords(snapshot, users) {
  normalize(snapshot, users)
  return snapshot
}

// A schedule is not dispatch evidence. Keep same-day batches separate.
function plans(order, today, completed) {
  const details = order.batchDetails || []
  const dates = order.batches || []
  const starts = order.tasks.filter((t) => t.id === 'line' || t.id === 'pack')
  const rows = dates.map((date, i) => {
    const risks = []
    if (date && !completed) {
      if (date < today) risks.push('计划日已过，请核对')
      if (date === today) risks.push('计划今日交货')
      if (starts.some((t) => t.due && date < t.due)) risks.push('计划交期早于上线或包装')
    }
    return { date, qty: details[i]?.qty ?? null, risk: risks.join('，') }
  })
  const risks = rows.flatMap((b, i) => b.risk ? ['第 ' + (i + 1) + ' 批' + b.risk] : [])
  if (rows.length && !completed) {
    const last = rows.at(-1)
    if (last.date && order.delivery && last.date !== order.delivery) risks.push('末批与客户交期不符')
    if (order.qty && rows.every((b) => b.qty != null) && rows.reduce((n, b) => n + b.qty, 0) !== order.qty) {
      risks.push('分批计划合计与订单数量不符')
    }
  }
  return { batchPlans: rows, batchRisk: risks.join('；') }
}

function project(state, user, users, pendingCount) {
  const data = view(state, user, users)
  if (state.version === 2) data.currentRecords = true
  const byId = new Map(state.orders.map((o) => [o.id, o]))
  const visible = new Set(data.orders.map((o) => o.id))
  for (const order of data.orders) {
    order.completed = order.tasks.some((t) => t.id === 'ship' && t.doneAt)
    // Calculate alerts only from fields this viewer may see. A quantity mismatch
    // is private too, even if the message would omit the precise total.
    Object.assign(order, plans(order, data.today, order.completed))
    if (order.batchRisk && !order.follow) order.follow = '分批计划提醒'
    if (order.sampleId && !visible.has(order.sampleId)) {
      delete order.sampleId
      delete order.sampleConfirmation
    }
    const source = byId.get(order.id)
    if (state.version === 2 && source.sourceUrl && source.sourceReaders.includes(user.id)) {
      order.sourceUrl = source.sourceUrl
    }
  }
  if (manager(user)) data.pendingCount = pendingCount
  data.syncedAt = state.syncedAt || null
  return data
}

export function recordsView(snapshot, user, users) {
  const state = normalize(snapshot, users)
  return project(state, user, users, state.pendingCount)
}

export function publishedView(state, user, users) {
  const orders = state.orders.filter((o) => o.status === 'published')
  const linked = new Set(orders.map((o) => o.customerId))
  const pending = new Set(state.orders.filter((o) => o.status !== 'published').map((o) => o.customerId))
  const customers = state.customers.filter((c) => !pending.has(c.id) || linked.has(c.id))
  const published = { orders, customers, syncedAt: state.syncedAt }
  return project(published, user, users, state.orders.length - orders.length)
}
