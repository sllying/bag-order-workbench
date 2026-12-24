import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaults, filterOrders, filteredMaterials, mainPage, navPages, results } from '../public/board.js'

const sessionFor = (role) => ({ readOnly: true, user: { role, id: role, name: '查看人' } })
const manager = sessionFor('director')
const filters = (values = {}) => ({ ...defaults(), ...values })
const tasks = [
  {
    id: 'm1', active: true, role: 'workshop', ownerId: 'w1', owner: '车间甲', stage: '到料交接',
    due: '2026-03-15', label: '内衬', specs: ['蓝色'], arrivedAt: '2026-03-14T01:00:00.000Z',
  },
  {
    id: 'm2', active: true, role: 'buyer', ownerId: 'b1', owner: '采购乙', stage: '采购到料',
    due: '2026-03-17', label: '拉链', specs: ['银色'], problem: '规格待核实', mine: true,
  },
]
const order = {
  id: 'o1', status: 'published', completed: false, no: 'B-10', kind: 'bulk', title: '背包',
  stage: '采购到料', customer: '代号 02', qty: 100, follow: '异常跟进', issue: '规格待核实',
  owner: '采购乙', tasks, mine: true,
}
const sample = { today: '2026-03-15', syncedAt: null, orders: [order] }

test('只读工作台以各岗位首页为首项，只开放对应导航和只读动作', () => {
  const expected = {
    director: ['overview', 'board', 'materials'],
    admin: ['overview', 'board', 'materials'],
    planner: ['tasks', 'overview', 'board', 'materials'],
    sales: ['board', 'tasks'],
    buyer: ['tasks', 'board', 'materials'],
    sample: ['tasks', 'board'],
    workshop: ['tasks', 'board'],
  }
  for (const [role, pages] of Object.entries(expected)) {
    const session = sessionFor(role)
    const page = pages[0]
    assert.deepEqual(navPages(role), pages)
    const html = mainPage(sample, session, page, defaults(), false)
    const nav = html.match(/<nav[^>]*>([\s\S]*?)<\/nav>/)[1]
    assert.deepEqual(Array.from(nav.matchAll(/data-id="([^"]+)"/g), (m) => m[1]), pages)
    const body = results(sample, session, page, defaults())
    assert.doesNotMatch(html + body, /直接推进|草稿箱|个人备忘|团队与规则|外协工艺|添加订单|data-go="(remind|quick-advance)"/)
    if (!pages.includes('overview')) {
      assert.doesNotMatch(html + body, /每日简报|复制催办|待核对订单/)
      assert.equal(results(sample, session, 'brief', defaults()), '')
    }
  }
})

test('今日跟进区分可见的正式订单和待核对总数，缺少同步时间或汇总时不伪造', () => {
  const html = mainPage(sample, manager, 'overview', defaults(), false)
  assert.match(html, /最近同步 时间未知/)
  assert.doesNotMatch(html, /今日新增/)
  const queue = (pendingCount) => results({ ...sample, pendingCount }, manager, 'overview', defaults())
  assert.match(queue(null), /暂无法统计/)
  assert.match(queue(0), /待核对订单 · 0 单/)
  assert.match(queue(3), /待核对订单 · 3 单/)
  assert.match(queue(3), /data-id="board" data-scope="all"/)
  assert.match(queue(3), /data-id="board" data-scope="follow"/)
  assert.match(queue(3), /data-go="copy-follow".*data-task="m2"/)
})

test('筛选并行工序时，三视图、导出数据和催办指向同一匹配节点', () => {
  const f = filters({ role: 'workshop' })
  assert.equal(filterOrders(sample, 'board', f)[0].tasks[0].id, 'm1')
  assert.equal(filterOrders(sample, 'board', defaults())[0].tasks[0].id, 'm2')
  for (const view of ['list', 'kanban', 'timeline']) {
    const html = results(sample, manager, 'board', { ...f, view })
    assert.match(html, /车间甲/)
    assert.match(html, /03\/15/)
    assert.match(html, /已到待接收/)
    assert.doesNotMatch(html, /采购乙|规格待核实|03\/17/)
    if (view === 'list') assert.match(html, /data-go="copy-follow".*data-task="m1"/)
  }
  const mine = results(sample, sessionFor('buyer'), 'tasks', defaults())
  assert.match(mine, /采购乙/)
  assert.doesNotMatch(mine, /车间甲|复制催办|处理/)
})

test('无交付证据的正式订单仍可见，分批提醒不冒充逾期或出货事实', () => {
  const data = { ...sample, orders: [{
    ...order, no: '', issue: '', stage: '进度待核对', qty: null, owner: '未匹配',
    tasks: [], mine: false, batchRisk: '第 1 批计划今日交货', follow: '分批计划提醒',
  }] }
  assert.equal(filterOrders(data, 'board', filters({ scope: 'closed' })).length, 0)
  assert.equal(filterOrders(data, 'board', filters({ issue: 'late' })).length, 0)
  assert.equal(filterOrders(data, 'board', filters({ issue: 'batch' })).length, 1)
  for (const view of ['list', 'kanban', 'timeline']) {
    const html = results(data, manager, 'board', filters({ view, metric: 'risk' }))
    assert.match(html, /进度待核对/)
    assert.match(html, /第 1 批计划今日交货/)
    assert.doesNotMatch(html, /已发货|复制催办|逾期|null 件|undefined/)
  }
})

test('物料搜索在结果区外，台账与导出筛选共用数据，失联时禁导出', () => {
  const f = filters({ q: '蓝色', matStatus: 'handover' })
  assert.deepEqual(filteredMaterials(sample, f).map(({ task }) => task.id), ['m1'])
  const html = results(sample, manager, 'materials', f)
  assert.match(html, /内衬/)
  assert.doesNotMatch(html, /拉链|name="query"|quick-advance/)
  for (const page of ['board', 'materials']) {
    const shell = mainPage(sample, manager, page, f, true)
    assert.match(shell, /name="query"/)
    assert.match(shell, /data-go="export-\w+-csv"[^>]*disabled/)
  }
})

test('缺少节点日期不算逾期，同时可查看同单已到待接收物料', () => {
  const data = { ...sample, orders: [{
    ...order, issue: '', no: '', tasks: [{ ...tasks[1], due: '', problem: '' }],
  }] }
  assert.equal(filterOrders(data, 'board', filters({ issue: 'late' })).length, 0)
  const html = results(data, manager, 'board', defaults())
  assert.doesNotMatch(html, /逾期|复制催办/)
  assert.match(html, /单号待核对/)
  const follow = results(sample, manager, 'overview', defaults())
  assert.match(follow, /内衬 · 已到待接收/)
  assert.match(follow, /规格待核实/)
  assert.doesNotMatch(results(sample, manager, 'board', filters({ role: 'buyer' })), /内衬/)
})
