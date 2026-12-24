import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyState, mutate, validateSnapshot, view } from '../src/domain.js'
import { current } from '../src/rules.js'
import { layoutBrief } from '../public/brief.js'

// Historical data makes the overdue checks independent of the machine's time zone.
const at = '2020-06-01T04:00:00.000Z'
const users = [
  ['sales', '业务甲'],
  ['sales2', '业务乙'],
  ['planner', '排期甲'],
  ['planner2', '排期乙'],
  ['buyer', '采购甲'],
  ['buyer2', '采购乙'],
  ['workshop', '车间甲'],
  ['sample', '打版甲'],
  ['director', '主管甲'],
  ['admin', '管理员甲'],
].map(([id, name]) => ({ id, name, role: id.replace(/2$/, '') }))
const user = (id) => users.find((u) => u.id === id)
const customer = { type: 'customer', name: '虚构商社甲', code: 'C-A', note: '客户备注' }
const draft = {
  type: 'draft',
  no: 'B-10',
  kind: 'bulk',
  title: '双肩包',
  qty: 100,
  note: '业务备注',
  color: '蓝、白',
  material: '棉',
  size: '30 × 40 cm',
  logoRequest: '刺绣',
  payment: '先付后发',
  split: false,
  batches: [],
  customerId: 'c1',
  plannerId: 'planner',
  splitDue: '2020-06-02',
  delivery: '2020-06-20',
}
const plan = {
  type: 'plan',
  buyerId: 'buyer',
  producerId: 'workshop',
  materials: [
    { name: '面料', specs: ['蓝', '白'], due: '2020-06-04', self: true },
    { name: '拉链', specs: ['8 cm'], due: '2020-06-05', self: false },
  ],
  logo: '刺绣',
  vendor: '虚构绣坊甲',
  logoDue: '2020-06-07',
  lineDue: '2020-06-08',
  packDue: '2020-06-11',
  shipDue: '2020-06-15',
}

function fixture() {
  const state = emptyState()
  const act = (who, action, id) => mutate(state, user(who), users, action, at, id)
  const read = (who) => view(state, user(who), users)
  const change = (who, o, action, time = at) =>
    mutate(state, user(who), users, { id: o.id, version: o.version, ...action }, time)
  const advance = (who, o, taskId, step = 'finish', extra) =>
    change(who, o, { type: 'advance', taskId, step, ...extra })
  const publish = (overrides = {}) => {
    act('sales', { ...draft, ...overrides })
    const o = state.orders[0]
    change('sales', o, { type: 'review', confirm: true })
    change('sales', o, { type: 'publish', confirm: true })
    return o
  }
  act('sales', customer, 'c1')
  return { state, act, read, change, advance, publish }
}

test('草稿和已复核订单不计入单量，退回后须重新复核，重复发布不再派单', () => {
  const { state, act, read, change } = fixture()
  act('sales', draft)
  const o = state.orders[0]
  const counts = () => layoutBrief(read('director'), (text) => text.length).groups.map((g) => g.count)
  assert.deepEqual(counts(), [0, 0])
  assert.throws(() => change('sales', o, { type: 'publish', confirm: true }), { status: 409 })
  assert.throws(() => change('sales', o, { type: 'review' }), { status: 400 })
  change('sales', o, { type: 'review', confirm: true })
  assert.deepEqual(counts(), [0, 0])
  assert.equal(read('workshop').orders.length, 0)
  change('sales', o, { type: 'return' })
  assert.equal(o.status, 'draft')
  change('sales', o, { type: 'review', confirm: true })
  assert.throws(() => change('sales', o, { type: 'publish' }), { status: 400 })
  const publish = { type: 'publish', confirm: true, version: o.version }
  change('sales', o, publish)
  assert.throws(() => change('sales', o, publish), { status: 409 })
  assert.throws(() => change('sales', o, { type: 'publish', confirm: true }), { status: 409 })
  assert.throws(() => act('sales', { ...draft, no: 'ｂ-10' }), { status: 409 })
  assert.deepEqual(counts(), [0, 1])
  assert.deepEqual(
    read('planner').orders[0].tasks.map((t) => [t.id, t.mine]),
    [['split', true]],
  )
  assert.equal(read('planner2').orders[0].mine, false)
})

test('大货允许暂缺明细，复核须补齐规格、尾款安排和分批选择，样品不强制', () => {
  const partial = { color: '', material: '', size: '', logoRequest: '', payment: '', split: null }
  const { act, state, change, publish } = fixture()
  act('sales', { ...draft, ...partial })
  const o = state.orders[0]
  const review = () => change('sales', o, { type: 'review', confirm: true })
  assert.throws(review, { status: 400 })
  for (const [name, value] of Object.entries({ ...partial, payment: '其他' })) {
    change('sales', o, { ...draft, [name]: value })
    assert.throws(review, { status: 400 })
    assert.equal(o.status, 'draft')
  }
  assert.throws(() => change('sales', o, { ...draft, color: '蓝'.repeat(81) }), { status: 400 })
  assert.throws(() => change('sales', o, { ...draft, split: 'false' }), { status: 400 })
  change('sales', o, { ...draft, payment: '待定', logoRequest: '无' })
  review()
  assert.equal(o.status, 'reviewed')
  const sample = publish({ ...partial, kind: 'sample', no: 'S-11' })
  assert.equal(sample.status, 'published')
})

test('分批日期检查批数、先后、最终交期与跨日发布，允许同日多批', () => {
  const { act, state, change } = fixture()
  const split = { ...draft, split: true }
  act('sales', split)
  const o = state.orders[0]
  const review = () => change('sales', o, { type: 'review', confirm: true })
  for (const batches of [
    [],
    [draft.delivery],
    ['', draft.delivery],
    ['2020-05-31', draft.delivery],
    ['2020-06-17', '2020-06-15', draft.delivery],
    ['2020-06-06', '2020-06-19'],
  ]) {
    change('sales', o, { ...split, batches })
    assert.throws(review, { status: 400 })
  }
  for (const invalid of [
    { split: false, batches: [draft.delivery] },
    { batches: Array(31).fill(draft.delivery) },
    { batches: ['2020-06-31', draft.delivery] },
    { batches: draft.delivery },
  ]) {
    assert.throws(() => change('sales', o, { ...split, ...invalid }), { status: 400 })
  }
  change('sales', o, { ...split, batches: ['2020-06-01', ...Array(29).fill(draft.delivery)] })
  review()
  const publish = { type: 'publish', confirm: true }
  assert.throws(() => change('sales', o, publish, '2020-06-02T00:00:00.000Z'), { status: 400 })
  assert.equal(o.status, 'reviewed')
  change('sales', o, publish)
  assert.equal(o.status, 'published')
})

test('生产可见规格与各批交期，尾款安排仅管理及本单业务可见', () => {
  const { publish, change, read } = fixture()
  const batches = ['2020-06-17', draft.delivery]
  const o = publish({ split: true, batches, payment: '先发后付' })
  change('planner', o, plan)
  for (const role of ['sales', 'director', 'planner', 'admin', 'buyer', 'workshop']) {
    const [order] = read(role).orders
    for (const key of ['color', 'material', 'size', 'logoRequest']) assert.equal(order[key], draft[key])
    assert.equal(order.split, true)
    assert.deepEqual(order.batches, batches)
    if (['buyer', 'workshop'].includes(role)) {
      assert.ok(!Object.hasOwn(order, 'payment'))
      assert.doesNotMatch(JSON.stringify(order), /先发后付/)
    } else assert.equal(order.payment, '先发后付')
  }
})

test('同一来源业务事件只执行一次，同键改内容或改操作者报冲突', () => {
  const event = (eventId, action) => ({ eventId, actorId: 'sales', at, action })
  const publish = event('publish', { type: 'publish', id: 'o1', version: 2, confirm: true })
  const events = [
    event('c1', customer),
    event('o1', draft),
    event('review', { type: 'review', id: 'o1', version: 1, confirm: true }),
    publish,
    structuredClone(publish),
  ]
  const replay = (items) => validateSnapshot({ version: 1, syncedAt: at, events: items }, users)
  const state = replay(events)
  assert.equal(state.syncedAt, at)
  assert.equal(state.orders.length, 1)
  assert.equal(state.orders[0].version, 3)
  assert.equal(state.orders[0].tasks.length, 1)
  assert.throws(() => replay([...events, { ...publish, actorId: 'admin' }]), { status: 409 })
  assert.throws(() => replay([...events, event('o1', { ...draft, qty: 50 })]), { status: 409 })
  assert.throws(() => replay([{ ...events[0], actorId: 'buyer' }]), { status: 403 })
  assert.throws(() => replay([{ ...events[0], at: '2020-06-02T00:00:00.000Z' }]), { status: 400 })
})

test('多岗位共享订单时按类型、分派和业务归属隔离，限制敏感字段和操作', () => {
  const { act, read, change, publish } = fixture()
  const bulk = publish()
  const sample = publish({ no: 'S-10', kind: 'sample' })
  const numbers = (who) => read(who).orders.map((o) => o.no)
  assert.deepEqual(numbers('buyer'), [])
  assert.throws(() => change('planner2', bulk, plan), { status: 403 })
  assert.throws(() => change('workshop', bulk, plan), { status: 403 })
  assert.throws(() => change('planner', sample, plan), { status: 400 })
  change('planner', bulk, plan)
  assert.deepEqual(numbers('workshop'), ['B-10'])
  assert.deepEqual(numbers('sample'), ['S-10'])
  assert.deepEqual(numbers('buyer'), ['B-10'])
  assert.deepEqual(numbers('buyer2'), [])
  assert.deepEqual(numbers('sales2'), [])
  for (const who of ['admin', 'director', 'planner', 'sales']) {
    assert.deepEqual(numbers(who), ['S-10', 'B-10'])
  }
  for (const who of ['buyer', 'workshop', 'sample']) {
    const data = read(who)
    assert.equal(data.orders[0].customer, 'C-A')
    assert.deepEqual(data.customers, [])
    assert.doesNotMatch(JSON.stringify(data), /虚构商社甲|虚构绣坊甲|业务备注|客户备注/)
    assert.throws(() => act(who, draft), { status: 403 })
  }
  assert.equal(read('admin').orders[1].tasks.find((t) => t.id === 'logo').vendor, plan.vendor)
  assert.throws(() => change('sample', bulk, { type: 'issue', taskId: 'm0' }), { status: 403 })
  assert.throws(() => change('buyer2', bulk, { type: 'advance', taskId: 'm1', step: 'buy' }), { status: 403 })
})

test('同一种料保留多规格和单一日期，排期冲突或重复材料不能派发', () => {
  const { publish, change } = fixture()
  const o = publish()
  const [fabric] = plan.materials
  for (const invalid of [
    { materials: [fabric, { ...fabric, name: ' 面 料 ' }] },
    { materials: [{ ...fabric, due: '2020-06-10' }] },
    { logoDue: '2020-06-04' },
    { inspectDue: '2020-06-09' },
    { shipDue: '2020-06-22' },
    { buyerId: 'planner' },
  ]) {
    assert.throws(() => change('planner', o, { ...plan, ...invalid }), { status: 400 })
    assert.deepEqual(
      current(o).map((t) => t.id),
      ['split'],
    )
  }
  change('planner', o, plan)
  assert.deepEqual(
    current(o).map((t) => [t.specs, t.due, t.ownerId]),
    [
      [['蓝', '白'], '2020-06-04', 'planner'],
      [['8 cm'], '2020-06-05', 'buyer'],
    ],
  )
  assert.throws(() => change('planner', o, plan), { status: 409 })
})

test('单项自办与整单采购并行，到料后责任人转给车间，全部接收后才做工艺', () => {
  const { read, change, advance, publish } = fixture()
  const o = publish()
  change('planner', o, plan)
  assert.deepEqual(read('director').orders[0].missing, ['面料', '拉链'])
  assert.throws(() => advance('buyer', o, 'm0', 'buy'), { status: 403 })
  assert.throws(() => advance('planner', o, 'm0', 'arrive'), { status: 400 })
  advance('planner', o, 'm0', 'buy')
  advance('planner', o, 'm0', 'arrive')
  const handover = read('workshop').orders[0]
  assert.equal(handover.stage, '到料交接')
  assert.equal(handover.mine, true)
  assert.equal(handover.owner, '车间甲')
  assert.match(handover.issue, /面料 · 车间甲 · 已延期/)
  assert.equal(handover.tasks.find((t) => t.id === 'm0').procuredName, '排期甲')
  assert.deepEqual(handover.missing, ['拉链'])
  assert.throws(() => advance('planner', o, 'm0'), { status: 403 })
  advance('workshop', o, 'm0')
  change('buyer', o, { type: 'issue', taskId: 'm1', message: '待补发' })
  assert.match(read('director').orders[0].issue, /拉链 · 采购甲 · 已延期，待补发/)
  assert.throws(() => advance('planner', o, 'logo'), { status: 409 })
  advance('buyer', o, 'm1', 'buy')
  advance('buyer', o, 'm1', 'arrive')
  assert.throws(() => advance('planner', o, 'logo'), { status: 409 })
  advance('workshop', o, 'm1')
  assert.equal(read('planner').orders[0].stage, 'Logo 工艺')
  advance('planner', o, 'logo')
  assert.equal(read('workshop').orders[0].stage, '生产上线')
})

function produce(f, o, producerId, inspectDue) {
  f.change('planner', o, { ...plan, producerId, inspectDue, logo: '', materials: [plan.materials[1]] })
  f.advance('buyer', o, 'm0', 'buy')
  f.advance('buyer', o, 'm0', 'arrive')
  f.advance(producerId, o, 'm0')
  f.advance(producerId, o, 'line')
  if (o.kind === 'sample') f.advance(producerId, o, 'photo')
  f.advance(producerId, o, 'pack')
}

test('大货有验货时须合格才能发货，无验货时包装后直接待发货', () => {
  for (const inspectDue of ['2020-06-12', '']) {
    const f = fixture()
    const o = f.publish()
    produce(f, o, 'workshop', inspectDue)
    if (inspectDue) {
      assert.throws(() => f.advance('sales', o, 'ship'), { status: 409 })
      assert.throws(() => f.advance('sales', o, 'inspect', 'finish', { passed: false }), { status: 400 })
      f.advance('sales', o, 'inspect', 'finish', { passed: true })
    } else assert.ok(!o.tasks.some((t) => t.id === 'inspect'))
    assert.deepEqual(
      current(o).map((t) => t.id),
      ['ship'],
    )
    f.advance('sales', o, 'ship')
    assert.equal(f.read('director').orders[0].stage, '已发货')
    assert.deepEqual(current(o), [])
  }
})

test('样品须已寄、客户认可且下单，才能关联一张新的大货草稿', () => {
  const f = fixture()
  const sample = f.publish({ no: 'S-10', kind: 'sample' })
  const bulk = { ...draft, sampleId: sample.id, approved: true, ordered: true }
  produce(f, sample, 'sample')
  assert.throws(() => f.act('sales', bulk), { status: 400 })
  f.advance('sales', sample, 'ship')
  assert.equal(f.read('sales').orders[0].stage, '已寄样')
  for (const flag of ['approved', 'ordered']) {
    assert.throws(() => f.act('sales', { ...bulk, [flag]: false }), { status: 400 })
  }
  f.act('sales', bulk)
  const o = f.state.orders[0]
  assert.equal(o.sampleId, sample.id)
  assert.equal(o.status, 'draft')
  const record = { sampleId: sample.id, approved: true, ordered: true, actor: 'sales', at }
  assert.deepEqual(f.read('director').orders[0].sampleConfirmation, record)
  assert.match(o.history[0].text, /认可样品并下单/)
  f.change('admin', o, { ...draft, sampleId: sample.id, qty: 120 })
  assert.deepEqual(o.sampleConfirmation, record)
  assert.equal(o.history.filter((h) => h.text.includes('认可样品')).length, 1)
  assert.equal(f.read('workshop').orders.length, 0)
  assert.throws(() => f.act('sales', { ...bulk, no: 'B-11' }), { status: 409 })
})

test('提醒核对节点、对象和期限，未接通时记录未发送，按业务日去重', () => {
  const { publish, change, read } = fixture()
  const o = publish()
  const action = {
    type: 'remind',
    taskId: 'split',
    ownerId: 'planner',
    due: draft.splitDue,
    message: '请确认排期',
  }
  assert.throws(() => change('sales', o, action), { status: 403 })
  for (const invalid of [{ taskId: 'pack' }, { ownerId: 'planner2' }, { due: draft.delivery }]) {
    assert.throws(() => change('director', o, { ...action, ...invalid }), { status: 409 })
  }
  change('director', o, action)
  const [record] = read('admin').orders[0].reminders
  assert.equal(record.at, at)
  assert.equal(record.by, '主管甲')
  assert.equal(record.to, '排期甲')
  assert.equal(record.message, action.message)
  assert.match(record.result, /未发送/)
  assert.equal(read('sales').orders[0].reminders, undefined)
  assert.throws(() => change('admin', o, action, '2020-06-01T15:59:59.000Z'), { status: 409 })
  change('admin', o, action, '2020-06-01T16:00:00.000Z')
  assert.equal(o.reminders.length, 2)
})

test('客户查重、归属限制和版本冲突，改名后原有订单仍按客户标识关联', () => {
  const { publish, act, read } = fixture()
  const o = publish()
  const update = { type: 'customer', id: o.customerId, version: 1, name: '虚构商社新名' }
  assert.throws(() => act('sales2', update), { status: 403 })
  assert.throws(() => act('sales2', { ...draft, no: 'B-20' }), { status: 403 })
  assert.throws(() => act('sales', { ...customer, name: '另一个名称', code: 'ｃ-a' }), { status: 409 })
  assert.throws(() => act('sales', { ...customer, name: '虚构 商社甲', code: 'C-B' }), { status: 409 })
  act('sales', update)
  assert.throws(() => act('sales', update), { status: 409 })
  const { orders, customers } = read('director')
  assert.equal(customers.length, 1)
  assert.equal(orders[0].customerId, customers[0].id)
  assert.equal(orders[0].customer, update.name)
  assert.equal(read('workshop').orders[0].customer, customer.code)
})

test('大货生产日报仅车间经办人可登记并累计产出，样品不可登记', () => {
  const f = fixture()
  const bulk = f.publish()
  f.change('planner', bulk, plan)
  assert.throws(() => f.change('sales', bulk, { type: 'daily_log', date: '2020-06-08', qty: 30 }), {
    status: 403,
  })
  assert.throws(() => f.change('director', bulk, { type: 'daily_log', date: '2020-06-08', qty: 30 }), {
    status: 403,
  })
  f.change('workshop', bulk, { type: 'daily_log', date: '2020-06-08', qty: 40, note: '前片完工' })
  f.change('workshop', bulk, { type: 'daily_log', date: '2020-06-09', qty: 60, note: '整单下线' })
  const viewDirector = f.read('director').orders[0]
  assert.equal(viewDirector.producedQty, 100)
  assert.equal(viewDirector.productionLogs.length, 2)
  assert.equal(f.read('workshop').orders[0].producedQty, 100)
  const sample = f.publish({ no: 'S-21', kind: 'sample' })
  assert.throws(() => f.change('sample', sample, { type: 'daily_log', date: '2020-06-08', qty: 1 }), {
    status: 400,
  })
})

test('样品寄出后可发起多轮改样并保留历史，改样进行中不可转大货', () => {
  const f = fixture()
  const sample = f.publish({ no: 'S-30', kind: 'sample' })
  assert.throws(
    () => f.change('sales', sample, { type: 'revise', reason: '未寄出', delivery: '2020-06-25', splitDue: '2020-06-05' }),
    { status: 400 },
  )
  produce(f, sample, 'sample')
  f.advance('sales', sample, 'ship')
  f.change('sales', sample, {
    type: 'revise',
    reason: '底部改为 7.5 cm，内里白改黄',
    delivery: '2020-06-28',
    splitDue: '2020-06-06',
  })
  const revised = f.read('director').orders[0]
  assert.equal(revised.round, 2)
  assert.equal(revised.revisions.length, 1)
  assert.equal(revised.stage, '拆料排期')
  assert.throws(
    () => f.act('sales', { ...draft, no: 'B-30', sampleId: sample.id, approved: true, ordered: true }),
    { status: 400 },
  )
})

test('第三方验货不合格登记返工不顺延最晚发货日，且须重新合格才能发货', () => {
  const f = fixture()
  const o = f.publish()
  produce(f, o, 'workshop', '2020-06-12')
  const originalShipDue = f.read('director').orders[0].shipDue
  assert.throws(() => f.change('workshop', o, { type: 'inspect_fail', message: '缝线歪斜' }), { status: 403 })
  f.change('sales', o, { type: 'inspect_fail', message: '拉链头划痕' })
  const afterFail = f.read('director').orders[0]
  assert.equal(afterFail.shipDue, originalShipDue)
  assert.match(afterFail.issue, /验货不合格返工：拉链头划痕/)
  assert.equal(afterFail.tasks.find((t) => t.id === 'inspect').reworkCount, 1)
  assert.throws(() => f.advance('sales', o, 'ship'), { status: 409 })
  f.advance('sales', o, 'inspect', 'finish', { passed: true })
  f.advance('sales', o, 'ship')
  assert.equal(f.read('director').orders[0].stage, '已发货')
})

test('Logo外协名录仅管理可见，个人备忘严格按人隔离，流程建议仅负责人审批', () => {
  const f = fixture()
  const bulk = f.publish()
  f.act('planner', { type: 'vendor', craft: '丝网印', name: '精印工坊', contact: '外部群', leadDays: 2 }, 'v1')
  assert.throws(() => f.act('buyer', { type: 'vendor', craft: '烫印', name: '某厂' }), { status: 403 })
  assert.equal(f.read('director').vendors.length, 1)
  assert.equal(f.read('buyer').vendors.length, 0)
  assert.equal(f.read('sales').vendors.length, 0)
  assert.doesNotMatch(JSON.stringify(f.read('buyer')), /精印工坊/)

  f.act('director', { type: 'memo', title: '核对寄样清单', dueDate: '2020-06-02', orderId: bulk.id }, 'm1')
  assert.equal(f.read('director').memos.length, 1)
  assert.equal(f.read('sales').memos.length, 0)
  assert.throws(() => f.act('sales', { type: 'memo_toggle', id: 'm1', done: true }), { status: 403 })
  assert.throws(() => f.act('sample', { type: 'memo', title: '偷看大货', orderId: bulk.id }), { status: 403 })
  f.act('director', { type: 'memo_toggle', id: 'm1', done: true })
  assert.equal(f.read('director').memos[0].done, true)
  f.act('director', { type: 'memo_delete', id: 'm1' })
  assert.equal(f.read('director').memos.length, 0)

  f.act('buyer', { type: 'suggest', category: '提醒规则', content: '希望临期三天前提醒' }, 's1')
  assert.equal(f.read('buyer').suggestions.length, 1)
  assert.equal(f.read('sales').suggestions.length, 0)
  assert.equal(f.read('director').suggestions.length, 1)
  assert.throws(() => f.act('planner', { type: 'suggest_decide', id: 's1', status: 'approved' }), { status: 403 })
  assert.throws(() => f.act('admin', { type: 'suggest_decide', id: 's1', status: 'approved' }), { status: 403 })
  f.act('director', { type: 'suggest_decide', id: 's1', status: 'approved', decisionNote: '下周试行' })
  assert.equal(f.read('buyer').suggestions[0].status, 'approved')
  assert.equal(f.read('buyer').suggestions[0].decisionNote, '下周试行')
})
