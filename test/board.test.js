import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { demoUsers, demoState } from '../src/demo.js'
import { view, validateSnapshot } from '../src/domain.js'
import { followUp } from '../src/rules.js'
import { mainPage, results, defaults } from '../public/board.js'
import { detail, loginForm, accountForm, buildPrintSheet, buildBriefText } from '../public/panels.js'
import { layoutBrief } from '../public/brief.js'

const state = demoState()
const session = { user: demoUsers[0], source: 'preview', demo: false, readOnly: false }
const data = view(state, session.user, demoUsers)

test('样品日跟进和大货隔日跟进以拆料完成的本地日期起算，截止或异常优先', () => {
  const tasks = [{ doneAt: '2025-11-02T18:00:00.000Z' }]
  const open = [{ due: '2025-11-06' }]
  const bulk = { kind: 'bulk', tasks }
  assert.equal(followUp(bulk, open, '2025-11-03'), '大货隔日跟进')
  assert.equal(followUp(bulk, open, '2025-11-04'), '')
  assert.equal(followUp(bulk, open, '2025-11-05'), '大货隔日跟进')
  assert.equal(followUp(bulk, open, '2025-11-06'), '今日截止')
  assert.equal(followUp(bulk, open, '2025-11-07'), '异常跟进')
  assert.equal(followUp({ ...bulk, kind: 'sample' }, open, '2025-11-04'), '样品日跟进')
  assert.equal(followUp(bulk, [], '2025-11-04'), '')
  assert.equal(followUp({ tasks: [{}] }, open, '2025-11-04'), '')
})

test('快照示例重放到已采购，同一来源动作重放不增加任务', () => {
  const example = JSON.parse(readFileSync(new URL('../examples/snapshot.json', import.meta.url)))
  example.events.push(example.events.at(-1))
  const state = validateSnapshot(example, demoUsers)
  const [o] = view(state, demoUsers[0], demoUsers).orders
  assert.ok(o.tasks.find((t) => t.active && t.boughtAt))
  assert.equal(o.version, 5)
  assert.equal(o.buyer, demoUsers.find((u) => u.role === 'buyer').name)
})

test('组合筛选、个人入口与简报只使用授权视图', () => {
  const rows = (s, f) => results(view(state, s.user, demoUsers), s, 'board', { ...defaults(), ...f })
  const [o] = data.orders
  assert.match(
    rows(session, { role: 'buyer', stage: '采购到料', issue: 'late', q: o.customer }),
    new RegExp(o.no),
  )
  assert.doesNotMatch(rows(session, { issue: 'fine' }), new RegExp(o.no))
  const sampleSession = { ...session, user: demoUsers.find((u) => u.role === 'sample') }
  assert.doesNotMatch(rows(sampleSession, { q: o.no }), new RegExp(o.no))
  const sampleView = view(state, sampleSession.user, demoUsers)
  assert.equal(layoutBrief(sampleView, (s) => s.length).groups[1].count, 0)
  assert.doesNotMatch(
    mainPage(sampleView, sampleSession, 'tasks', defaults(), false),
    /添加订单|客户档案|草稿箱/,
  )
  assert.match(mainPage(data, session, 'board', defaults(), true), /同步失败/)
})

test('受限预览需要口令，无角色切换，快照只读不展示提交动作', () => {
  for (const s of [session, { ...session, demo: true, source: 'demo', users: demoUsers }]) {
    const ui = loginForm(s) + accountForm(s) + mainPage(data, s, 'board', defaults(), false)
    assert.doesNotMatch(ui, /受限预览|虚构|演示|独立库/)
    assert.match(ui, /最近同步/)
  }
  assert.match(loginForm(session), /type="password"/)
  assert.doesNotMatch(accountForm(session), /切换角色/)
  assert.doesNotMatch(detail(data.orders[0], data, { ...session, readOnly: true }), /data-go="remind"/)
  const o = { ...data.orders[0], title: '<b>款式</b>' }
  assert.doesNotMatch(detail(o, data, session), /<b>款式/)
})

test('并行节点组合筛选使用同一个责任人、日期和提醒目标', () => {
  const o = structuredClone(data.orders[0])
  const [buyer, planner] = o.tasks.filter((t) => t.active)
  buyer.due = data.today
  buyer.problem = ''
  const list = (f) => results({ ...data, orders: [o] }, session, 'board', { ...defaults(), ...f })
  assert.doesNotMatch(list({ role: 'buyer', issue: 'late' }), new RegExp(o.no))
  assert.match(list({ role: 'planner', issue: 'late' }), new RegExp('data-task="' + planner.id + '"'))
  assert.match(list({ metric: 'today' }), new RegExp('data-task="' + buyer.id + '"'))
  assert.doesNotMatch(list({ metric: 'today' }), /逾期/)
})

test('多视图渲染（总览、看板、排期、物料、备忘、外协、团队）与打印表格安全转义', () => {
  const f = defaults()
  assert.match(results(data, session, 'overview', f), /各环节订单分布/)
  assert.match(results(data, session, 'board', { ...f, view: 'kanban' }), /kanban-board/)
  assert.match(results(data, session, 'board', { ...f, view: 'timeline' }), /timeline-table/)
  assert.match(results(data, session, 'materials', f), /data-table/)
  assert.match(results(data, session, 'memos', f), /建立任务/)
  assert.match(results(data, session, 'vendors', f), /Logo 工艺与外协名录/)
  assert.match(results(data, session, 'team', f), /流程改进建议箱/)
  const xssOrder = { ...data.orders[0], title: '<script>alert(1)</script>' }
  assert.doesNotMatch(buildPrintSheet(xssOrder, 'materials'), /<script>/)
  assert.match(buildBriefText(data, 'all'), /未自动推送/)
})
