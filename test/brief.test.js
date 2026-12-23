import { test } from 'node:test'
import assert from 'node:assert/strict'
import { layoutBrief } from '../public/brief.js'

const today = '2026-03-19'
const base = { no: 'S-100', kind: 'sample', stage: '打样', owner: '一组', publishedDay: today }
const layout = (orders) => layoutBrief({ today, orders }, (text, size) => Array.from(text).length * size)
const rows = (report) => report.pages.flatMap((p) => p.sections.flatMap((s) => s.rows))

test('简报按已发布订单分组，增量取当天新发布，异常订单优先', () => {
  const report = layout([
    base,
    { ...base, no: 'S-101', publishedDay: '2026-03-18', issue: '面料延期' },
    { ...base, no: 'B-900', kind: 'bulk', issue: '   ' },
    { ...base, no: 'D-001', publishedDay: null },
  ])
  assert.deepEqual(
    report.groups.map((g) => [g.kind, g.count, g.added]),
    [
      ['sample', 2, 1],
      ['bulk', 1, 1],
    ],
  )
  assert.equal(report.abnormal, 1)
  assert.deepEqual(
    rows(report).map((r) => r.no.join('')),
    ['S-101', 'S-100', 'B-900'],
  )
})

test('空简报仍生成一张图的排版，两个类型均显示零单', () => {
  const report = layout([])
  assert.equal(report.pages.length, 1)
  assert.deepEqual(
    report.pages[0].sections.map((s) => [s.kind, s.count, s.added]),
    [
      ['sample', 0, 0],
      ['bulk', 0, 0],
    ],
  )
  assert.equal(report.abnormal, 0)
})

test('长单号换行后分页，无缺失、重复或超高页面', () => {
  const orders = Array.from({ length: 111 }, (_, i) => ({
    ...base,
    kind: i % 2 ? 'sample' : 'bulk',
    no: String(i).padStart(32, '单'),
    issue: '待确认'.repeat(i % 40),
  }))
  const report = layout(orders)
  assert.ok(report.pages.length > 1)
  assert.ok(report.pages.every((p) => p.height <= 730 && p.sections.every((s) => s.rows.length)))
  assert.deepEqual(
    rows(report)
      .map((r) => r.no.join(''))
      .sort(),
    orders.map((o) => o.no).sort(),
  )
  assert.deepEqual(
    report.groups.map((g) => g.added),
    [55, 56],
  )
})

test('简报只保留展示字段，清理控制符，限制异常和标题长度', () => {
  const report = layout([
    {
      ...base,
      no: 'S\u202e\n100',
      title: '长'.repeat(500),
      issue: '请检查'.repeat(300),
      owner: '小组\tA',
      contact: 'never-render-this',
      due: 'invalid',
    },
  ])
  const [row] = rows(report)
  assert.deepEqual(row.no, ['S 100'])
  assert.equal(row.owner, '小组 A')
  assert.equal(row.due, '')
  assert.ok(row.title.endsWith('…'))
  assert.equal(row.issue.length, 2)
  assert.ok(row.issue[1].endsWith('…'))
  assert.ok(!JSON.stringify(report).includes('never-render-this'))
})
