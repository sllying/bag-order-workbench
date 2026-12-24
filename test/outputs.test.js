import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { demoUsers } from '../src/demo.js'
import { recordsView } from '../src/records.js'
import { defaults, filterOrders, filteredMaterials } from '../public/board.js'
import { csvCell, orderCsvRows, materialCsvRows, followText } from '../public/outputs.js'
import { buildBriefText, buildPrintSheet, detail } from '../public/panels.js'
import { layoutBrief } from '../public/brief.js'

const sample = () => JSON.parse(readFileSync(new URL('../examples/records.json', import.meta.url)))
const actor = id => demoUsers.find(u => u.id === id)
const session = id => ({ user: actor(id), readOnly: true, source: 'snapshot' })
const read = (file, id = 'director') => ({ ...recordsView(file, actor(id), demoUsers), today: '2026-12-24' })

test('按车间筛选后，订单导出、物料导出和催办文案均指向本单的接收节点', () => {
  const data = read(sample())
  const items = filterOrders(data, 'board', { ...defaults(), q: 'B-26001', role: 'workshop' })
  const rows = orderCsvRows(items, data.today)
  assert.equal(rows.length, 2)
  assert.deepEqual(rows[1].slice(6, 9), ['到料交接', actor('workshop').name, data.today])
  assert.match(rows[1].at(-1), /提手织带 · 已到待接收/)
  assert.doesNotMatch(rows[1].at(-1), /待补发|帆布|已延期/)
  const text = followText(items[0].order, items[0].tasks[0])
  for (const value of ['B-26001', actor('workshop').name, '提手织带', data.today, '在飞书更新']) assert.ok(text.includes(value))
  assert.doesNotMatch(text, /采购到料|待补发/)
  const materials = filteredMaterials(data, { ...defaults(), q: '米白', matStatus: 'handover' })
  const csv = materialCsvRows(materials, data.today)
  assert.equal(csv.length, 2)
  assert.deepEqual(csv[1].slice(5), [actor('workshop').name, actor('planner').name, data.today, '已到待接收', ''])
  const late = filterOrders(data, 'board', { ...defaults(), q: 'B-26001', issue: 'late' })
  assert.match(orderCsvRows(late, data.today)[1].at(-1), /帆布 · 已采购未到，已延期，第二种规格待补发/)
  assert.match(materialCsvRows(filteredMaterials(data, { ...defaults(), q: '帆布' }), data.today)[1].at(-1), /已延期/)
})

test('打印区分拆料单与生产单，沿用服务端裁剪后的客户、外协和人员字段', () => {
  const file = sample()
  const order = read(file).orders[0]
  const production = buildPrintSheet(order)
  const materials = buildPrintSheet(order, 'materials')
  assert.match(production, /关键排期节点/)
  assert.match(production, /示例绣坊/)
  assert.doesNotMatch(materials, /关键排期节点|示例绣坊/)
  for (const sheet of [production, materials]) {
    assert.match(sheet, /米白 25 mm/)
    assert.ok(sheet.includes(actor('workshop').name + '<br>采购经办 ' + actor('planner').name))
  }
  const buyer = read(file, 'buyer')
  const visible = buildPrintSheet(buyer.orders[0]) + JSON.stringify(orderCsvRows(filterOrders(buyer, 'board', defaults()), buyer.today))
  assert.match(visible, /DEMO-SHOP/)
  assert.doesNotMatch(visible, /示例绣坊|水杉商社|待收款|S-26002/)
})

test('只读详情在授权与同步正常时显示原单，失联时暂停复制和导出，批次只作计划展示', () => {
  const file = sample()
  Object.assign(file.orders[0], { sourceUrl: 'https://example.feishu.cn/docx/sample', sourceReaders: ['director'] })
  const d = read(file)
  const show = (data, id, tab = 'progress', failed = false) => detail(data.orders[0], data, session(id), tab, failed)
  const html = show(d, 'director')
  assert.match(html, /在飞书查看原单/)
  assert.match(html, /分批交货计划/)
  assert.match(html, /200 件/)
  assert.doesNotMatch(show(d, 'director', 'spec'), /分批出货与尾款明细|待收款/)
  const stale = show(d, 'director', 'progress', true)
  assert.doesNotMatch(stale, /在飞书查看原单/)
  for (const action of ['copy-no', 'copy-follow', 'print-order', 'print-materials', 'export-order-csv']) {
    assert.match(stale, new RegExp('data-go="' + action + '"[^>]*disabled'))
  }
  assert.doesNotMatch(show(read(file, 'buyer'), 'buyer'), /在飞书查看原单|复制催办|200 件|待收款/)
})

test('文本和图片简报统计无发布日期的正式单，省略未知增量，排除待核对订单', () => {
  const file = sample()
  file.orders = [file.orders[0], file.orders[1], { id: 'hidden', no: 'HIDDEN', status: 'draft' }]
  delete file.orders[0].publishedDay
  const d = read(file)
  const report = layoutBrief(d, s => s.length * 10)
  const text = buildBriefText(d)
  const bulk = report.groups.find(g => g.kind === 'bulk')
  assert.equal(bulk.count, 1)
  assert.equal(bulk.added, null)
  assert.equal(report.abnormal, d.orders.filter(o => o.issue || o.batchRisk).length)
  assert.ok(text.includes(report.caption))
  assert.match(text, /大货 1 单｜需关注/)
  assert.doesNotMatch(text + JSON.stringify(report), /HIDDEN|待核对订单/)
  assert.doesNotMatch(buildBriefText(d, 'sample'), /B-26001/)
  assert.doesNotMatch(buildBriefText(d, 'bulk'), /S-26002/)
})

test('CSV 保留换行和引号，公式样式的文本仅按字符串导出', () => {
  assert.equal(csvCell('A "B"\nC'), '"A ""B""\nC"')
  assert.equal(csvCell(null), '""')
  assert.equal(csvCell(-1), '"-1"')
  for (const mark of ['=', '+', '@', '-']) assert.ok(csvCell(' ' + mark + '1').startsWith('"\' '))
})
