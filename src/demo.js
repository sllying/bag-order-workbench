import { emptyState, mutate } from './domain.js'
import { current, day } from './rules.js'

export const demoUsers = [
  ['director', '林澄'],
  ['planner', '周岚'],
  ['sales', '陆安'],
  ['sales2', '闻初', 'sales'],
  ['buyer', '苏宁宁'],
  ['buyer2', '秦晓', 'buyer'],
  ['sample', '姜禾'],
  ['workshop', '江川'],
  ['admin', '管理员'],
].map(([id, name, role]) => ({ id, name, role: role || id }))

// Synthetic records exercise the same workflow as manual input. Dates move with the initial seed.
export function demoState() {
  const state = emptyState()
  const date = (n) => day(Date.now() + n * 86400000)
  const time = (n) => new Date(Date.now() + n * 86400000).toISOString()
  const run = (actor, a, n = 0) =>
    mutate(
      state,
      demoUsers.find((u) => u.id === actor),
      demoUsers,
      a,
      time(n),
    )
  const customers = ['蓝屿商行', '山谷出行', '北岸研究所', '木野生活', '白帆百货', '晴空设计社']
  customers.forEach((name, i) =>
    run(i % 2 ? 'sales2' : 'sales', { type: 'customer', name, code: 'CX-10' + i }, -30),
  )
  const vendors = [
    ['刺绣', '绣艺工坊', '李师傅 · 外协群', 3, '擅长精细文字与多色刺绣'],
    ['丝网印', '印迹丝印', '赵厂长 · 外协群', 2, '棉帆布与尼龙丝印'],
    ['压印', '精工压花', '陈师傅 · 外协群', 3, '皮标热压与五金刻字'],
    ['数码印', '彩印工坊', '周工 · 外协群', 4, '满版彩色数码直喷'],
  ]
  vendors.forEach(([craft, name, contact, leadDays, note]) =>
    run('planner', { type: 'vendor', craft, name, contact, leadDays, note }, -25),
  )
  const rows = [
    // kind, design, customer index, current task, deadline, published, issue
    ['bulk', '轻旅双肩包', 0, 'm0', -2, -7, '主料补货延期'],
    ['sample', '云朵手提包', 1, 'line', 0, -4, ''],
    ['bulk', '城市通勤托特包', 2, 'logo', 0, -8, '绣线色号待确认'],
    ['bulk', '周末旅行袋', 3, 'pack', 1, -12, ''],
    ['sample', '半月斜挎包', 4, 'split', 0, 0, ''],
    ['sample', '迷你水桶包', 5, 'm0', 1, -2, ''],
    ['bulk', '户外机能背包', 4, 'line', 2, -9, ''],
    ['sample', '折叠购物袋', 2, 'ship', 2, -6, ''],
    ['bulk', '复古信使包', 5, 'inspect', 3, -10, ''],
    ['bulk', '轻量运动挎包', 3, 'split', 2, 0, ''],
    ['sample', '抽绳收纳袋', 0, 'pack', 4, -4, ''],
    ['bulk', '帆布手提袋', 1, 'ship', 5, -14, ''],
  ]
  rows.forEach(([kind, title, ci, target, n, pub, problem], i) => {
    const c = state.customers.find((x) => x.name === customers[ci])
    const shift = { split: 0, m0: 0, logo: 1, line: 2, pack: 4, inspect: 5, ship: 6 }[target]
    const base = n - shift
    const material = i % 2 ? '棉帆布' : '防水尼龙'
    const split = kind === 'bulk' && i % 4 === 0
    const a = {
      type: 'draft',
      no: (kind === 'bulk' ? 'B' : 'S') + '-26' + (1086 - i),
      kind,
      title,
      qty: kind === 'sample' ? 2 : 300 + i * 100,
      color: '墨蓝、灰绿',
      material,
      size: ['30 × 42 × 15 cm', '32 × 30 × 9 cm', '36 × 28 × 12 cm'][i % 3],
      logoRequest: '正面刺绣',
      payment: kind === 'bulk' ? ['先付后发', '先发后付', '待定'][i % 3] : '',
      split,
      batches: split ? [date(base + 8), date(base + 10)] : [],
      customerId: c.id,
      style: 'CT-' + (701 + i),
      delivery: date(base + 10),
      plannerId: 'planner',
      splitDue: date(target === 'split' ? n : pub),
    }
    run(c.salesId, a, pub)
    const o = state.orders[0]
    const doIt = (actor, type, data = {}, when = pub) =>
      run(actor, { ...data, type, id: o.id, version: o.version }, when)
    doIt(c.salesId, 'review', { confirm: true })
    doIt(c.salesId, 'publish', { confirm: true })
    if (target === 'split') return
    doIt('planner', 'plan', {
      buyerId: i % 3 ? 'buyer2' : 'buyer',
      producerId: kind === 'sample' ? 'sample' : 'workshop',
      materials: [
        { name: material, specs: ['墨蓝 · 150 cm', '灰绿 · 150 cm'], due: date(base), self: i === 5 },
        { name: '金属拉链', specs: ['黑镍 · 5 号'], due: date(base + 1), self: i === 0 },
      ],
      logo: '刺绣',
      vendor: '绣艺工坊',
      logoDue: date(base + 1),
      lineDue: date(base + 2),
      packDue: date(base + 4),
      inspectDue: i === 8 ? date(base + 5) : '',
      shipDue: date(base + 6),
    })
    for (let j = 0; j < 20; j++) {
      const t = current(o)[0]
      if (!t || t.id === target) break
      const step = t.specs && !t.boughtAt ? 'buy' : t.specs && !t.arrivedAt ? 'arrive' : 'finish'
      doIt(t.ownerId, 'advance', { taskId: t.id, step, passed: true }, Math.min(n, 0))
    }
    const t = current(o)[0]
    if (problem) doIt(t.ownerId, 'issue', { taskId: t.id, message: problem }, 0)
    if (kind === 'bulk' && ['line', 'pack', 'inspect', 'ship'].includes(target)) {
      const doneQty = target === 'line' ? Math.round(o.qty * 0.45) : o.qty
      doIt('workshop', 'daily_log', { date: date(-1), qty: Math.round(doneQty * 0.6), note: '裁剪与前片车缝完成' }, -1)
      doIt('workshop', 'daily_log', { date: date(0), qty: doneQty - Math.round(doneQty * 0.6), note: target === 'line' ? '主袋装配中' : '整单完工入库待包装' }, 0)
    }
  })
  state.orders.reverse()
  const firstOrder = state.orders[0]
  run('director', { type: 'memo', title: '核对轻旅双肩包主料补货新交期', dueDate: date(0), dueTime: '10:00', orderId: firstOrder?.id, note: '确认供应商发货单号' }, 0)
  run('director', { type: 'memo', title: '确认本周新样包色卡寄出清单', dueDate: date(0), dueTime: '14:30', note: '核对收件地址与快递单' }, 0)
  run('director', { type: 'memo', title: '安排次日早会跟进大货包装与验货节奏', dueDate: date(1), dueTime: '09:00', note: '' }, 0)
  run('buyer', { type: 'suggest', category: '提醒规则', content: '临期前三天如果材料还没下单，希望每天上午集中提示一次，避免漏看。' }, -1)
  run('planner', { type: 'suggest', category: '拆单卡片', content: '同一种织带有多尺寸时，排期只填一个截止日，但打印料单保留全部明细。' }, -2)
  return state
}
