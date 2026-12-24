import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { demoUsers } from '../src/demo.js'
import { validateSnapshot, view } from '../src/domain.js'
import { day } from '../src/rules.js'
import { validateRecords, recordsView, publishedView } from '../src/records.js'

const example = (name = 'records') => JSON.parse(readFileSync(new URL('../examples/' + name + '.json', import.meta.url)))
const actor = (id) => demoUsers.find((p) => p.id === id)
const read = (file, id = 'director') => recordsView(file, actor(id), demoUsers)
const current = (fields = {}) => ({
  version: 2,
  orders: [{ id: 'one', status: 'published', publicationRef: 'approved-1', kind: 'bulk', ...fields }],
})

test('当前记录按岗位、业务归属和采购分派裁剪，发布凭据、外协与尾款各有边界', () => {
  const file = example()
  const original = structuredClone(file)
  const expected = {
    director: [1, 2, 3, 4, 5], planner: [1, 2, 3, 4, 5], admin: [1, 2, 3, 4, 5],
    buyer: [1], buyer2: [2, 4], sales: [1, 3, 5], sales2: [2, 4], workshop: [1, 3, 4], sample: [2, 5],
  }
  for (const [id, indexes] of Object.entries(expected)) {
    const data = read(file, id)
    assert.deepEqual(data.orders.map((o) => o.id), indexes.map((i) => file.orders[i - 1].id))
    assert.equal(data.syncedAt, file.syncedAt)
    assert.equal(data.currentRecords, true)
    assert.doesNotMatch(JSON.stringify(data), /publicationRef|confirmed-00|sourceReaders/)
    if (['director', 'planner', 'admin'].includes(id)) {
      assert.equal(data.pendingCount, 2)
      assert.match(JSON.stringify(data), /示例绣坊/)
    } else {
      assert.equal('pendingCount' in data, false)
      assert.doesNotMatch(JSON.stringify(data), /示例绣坊/)
    }
  }
  const b = read(file, 'buyer').orders[0]
  assert.equal(b.customer, 'DEMO-SHOP')
  assert.deepEqual(b.batchPlans.map((x) => x.qty), [null, null])
  assert.deepEqual(read(file, 'sales').orders[0].batchPlans.map((x) => x.qty), [200, 300])
  assert.doesNotMatch(JSON.stringify(b), /待收款|尾款|水杉商社|payment|producedQty/)
  assert.equal(read(file, 'sales').orders[0].batchDetails[0].paymentStatus, '待收款')
  assert.equal(read(file, 'workshop').orders.at(-1).producedQty, 230)
  assert.deepEqual(file, original)
})

test('只有已发布且有依据的单据可见。待核对只读来源合计，缺失不推算为零', () => {
  const file = current()
  file.orders.push(
    { id: 'draft', no: 'HIDDEN-A', status: 'draft', publicationRef: 'x' },
    { id: 'unknown', no: 'HIDDEN-B', status: 'published', publishedDay: day(), salesId: 'sales' },
    { id: 'missing', no: 'HIDDEN-C', publicationRef: 'x' },
  )
  const data = read(file)
  assert.deepEqual(data.orders.map((o) => o.id), ['one'])
  assert.doesNotMatch(JSON.stringify(data), /HIDDEN/)
  assert.equal(data.pendingCount, null)
  assert.equal(data.syncedAt, null)
  assert.equal(read({ ...file, pendingCount: 6 }).pendingCount, 6)
  assert.equal(read({ ...current(), pendingCount: 0 }).pendingCount, 0)
  assert.equal(read(file, 'sales').orders.length, 0)
})

test('并行物料按当前经办人分配，到料和接收分开，打版与车间分别接样品和大货', () => {
  const file = example()
  const mine = (id) => read(file, id).orders.flatMap((o) => o.tasks.filter((t) => t.mine).map((t) => [o.no, t.id]))
  assert.deepEqual(mine('buyer'), [['B-26001', 'm0']])
  assert.deepEqual(mine('planner'), [['B-26003', 'split']])
  assert.deepEqual(mine('workshop'), [['B-26001', 'm1'], ['B-26004', 'line']])
  assert.deepEqual(mine('sample'), [['S-26002', 'm0']])
  const [bulk] = read(file).orders
  assert.deepEqual(bulk.missing, ['帆布'])
  const handover = bulk.tasks.find((t) => t.id === 'm1')
  assert.equal(handover.stage, '到料交接')
  assert.equal(handover.procuredName, actor('planner').name)
  assert.equal(handover.doneAt, null)
})

test('缺少负责人、时间、产量和节点时显示未知，不虚构待办、延期、发布日或发货事实', () => {
  const file = current({ salesId: 'missing-person', buyerId: 'planner', tasks: [{ id: 'line', active: true, ownerId: 'sample' }] })
  const [o] = read(file).orders
  assert.equal(o.owner, '未匹配')
  assert.equal(o.mine, false)
  assert.equal(o.publishedDay, '')
  assert.equal(o.producedQty, null)
  assert.equal(o.qty, null)
  assert.equal(o.due, '')
  assert.equal(o.issue, '')
  assert.equal(o.follow, '')
  assert.deepEqual(o.history, [])
  assert.equal(read(file, 'buyer').orders.length, 0)
  assert.doesNotMatch(JSON.stringify(o), /missing-person|已发货/)
  const [unknown] = read(current()).orders
  assert.equal(unknown.stage, '进度待核对')
  assert.equal(unknown.completed, false)
  const [done] = read(current({ tasks: [{ id: 'ship', doneAt: '2026-03-01T04:30:00.000Z' }] })).orders
  assert.equal(done.completed, true)
  assert.equal(done.stage, '已发货')
})

test('分批只提示计划日期与数量风险，同日两批独立，缺量不推算，不能推断实发', () => {
  const file = current({
    delivery: '2022-01-03', qty: 100, split: true,
    batchDetails: [{ id: 'a', date: '2022-01-01', qty: 30 }, { id: 'b', date: '2022-01-01' }],
    tasks: [{ id: 'pack', due: '2022-01-02' }],
  })
  const [o] = read(file).orders
  assert.equal(o.batchPlans.length, 2)
  assert.equal(o.batchPlans[1].qty, null)
  assert.match(o.batchRisk, /第 1 批计划日已过.*早于上线或包装.*第 2 批.*末批与客户交期不符/)
  assert.doesNotMatch(o.batchRisk, /未发货|已逾期|合计/)
  assert.equal(o.follow, '分批计划提醒')
  file.orders[0].batchDetails[1].qty = 20
  assert.match(read(file).orders[0].batchRisk, /合计与订单数量不符/)
  assert.doesNotMatch(read(file, 'workshop').orders[0].batchRisk, /合计与订单数量不符/)
  file.orders[0].tasks.push({ id: 'ship', doneAt: '2022-01-03T02:00:00.000Z' })
  assert.equal(read(file).orders[0].batchRisk, '')
})

test('原单仅向授权读者返回允许的 HTTPS 文档或单记录链接，整表、无效或多余参数不显示', () => {
  const url = 'https://example.feishu.cn/base/AbCd?table=tbl01&view=v01&record=rec01'
  const file = current({ sourceUrl: url, sourceReaders: ['planner'] })
  assert.equal(read(file, 'planner').orders[0].sourceUrl, url)
  assert.equal('sourceUrl' in read(file).orders[0], false)
  for (const value of ['http://example.feishu.cn/docx/a', 'https://example.invalid/docx/a',
    'https://example.feishu.cn/base/AbCd', url + '&extra=x', url + '#other', '不可用']) {
    file.orders[0].sourceUrl = value
    assert.equal('sourceUrl' in read(file, 'planner').orders[0], false)
  }
  file.orders[0].sourceUrl = 'https://example.feishu.cn/docx/AbCd'
  assert.equal(read(file, 'planner').orders[0].sourceUrl, file.orders[0].sourceUrl)
})

test('无效版本、重复主键、非法时间或数量及相互冲突的任务状态拒绝整份快照', () => {
  const file = example()
  assert.equal(validateRecords(file, demoUsers), file)
  for (const bad of [
    { ...file, version: 1 }, { ...file, orders: null }, { ...file, pendingCount: -1 },
    { ...file, syncedAt: 'yesterday' }, { ...file, orders: [file.orders[0], file.orders[0]] },
    current({ delivery: '2027-02-29' }), current({ qty: -1 }),
    current({ tasks: [{ id: 'ship', active: true, doneAt: '2026-12-24T00:00:00.000Z' }] }),
    current({ tasks: [{ id: 'split' }, { id: 'split' }] }),
    current({ split: true, batchDetails: [{ id: 'a' }, { id: 'a' }] }),
  ]) assert.throws(() => validateRecords(bad, demoUsers), { status: 400 })
})

test('旧事件快照只读视图隐藏草稿、关联客户与私有集合，独立版仍保留原始视图', () => {
  const file = example('snapshot')
  const customer = structuredClone(file.events[0])
  customer.eventId = 'extra-client'
  Object.assign(customer.action, { name: 'HIDDEN-CUSTOMER', code: 'HIDDEN-CODE' })
  const draft = structuredClone(file.events[1])
  draft.eventId = 'extra-draft'
  Object.assign(draft.action, { customerId: customer.eventId, no: 'HIDDEN-ORDER' })
  file.events.push(...[customer, draft].map((e) => ({ ...e, at: file.syncedAt })))
  const state = validateSnapshot(file, demoUsers)
  state.memos.push({ ownerId: 'director', orderId: draft.eventId, title: 'HIDDEN-MEMO' })
  state.suggestions.push({ authorId: 'sales', content: 'HIDDEN-NOTE' })
  const data = publishedView(state, actor('director'), demoUsers)
  assert.equal('currentRecords' in data, false)
  assert.equal(data.orders.length, 1)
  assert.equal(data.customers.length, 1)
  assert.equal(data.pendingCount, 1)
  assert.equal('pendingCount' in publishedView(state, actor('sales'), demoUsers), false)
  assert.doesNotMatch(JSON.stringify(data), /HIDDEN|extra-draft|extra-client/)
  const full = view(state, actor('director'), demoUsers)
  assert.equal(full.orders.length, 2)
  assert.match(JSON.stringify(full), /HIDDEN-MEMO/)
})

test('旧事件分批计划保留岗位隔离，车间只看批次日期和进度风险', () => {
  const file = example('snapshot')
  Object.assign(file.events[1].action, {
    kind: 'bulk', qty: 100, color: '白', material: '棉', size: '中', logoRequest: '无',
    payment: '先付后发', split: true, batches: ['2026-03-08', '2026-03-22'],
    batchDetails: [{ qty: 30, paymentStatus: '待收款' }, { qty: 40 }],
  })
  file.events[4].action.producerId = 'workshop'
  const state = validateSnapshot(file, demoUsers)
  const readBulk = (id) => publishedView(state, actor(id), demoUsers).orders[0]
  assert.deepEqual(readBulk('sales').batchPlans.map((b) => b.qty), [30, 40])
  assert.match(readBulk('admin').batchRisk, /合计与订单数量不符/)
  const restricted = readBulk('workshop')
  assert.deepEqual(restricted.batchPlans.map((b) => b.qty), [null, null])
  assert.equal(restricted.batchPlans[0].date, '2026-03-08')
  assert.match(restricted.batchRisk, /早于上线或包装/)
  assert.doesNotMatch(JSON.stringify(restricted), /合计与订单数量不符|待收款|先付后发/)
})
