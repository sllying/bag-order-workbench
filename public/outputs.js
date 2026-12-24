import { clock } from './ui.js'

export const scopeNames = { all: '全部正式订单', sample: '样品', bulk: '大货', risk: '异常' }
export function scopeLine(data, scope) {
  return (scopeNames[scope] || scopeNames.all) + ' · ' + (data.syncedAt ? '截至 ' + clock(data.syncedAt) : '同步时间待核对')
}

export function followText(order, task) {
  const who = task.ownerId && task.owner ? task.owner : '经办人待核对'
  const state = task.specs
    ? task.arrivedAt ? '已到料，待确认接收' : task.boughtAt ? '已采购，待到料' : '待采购'
    : task.stage
  return [
    '【订单跟进】' + [order.no, order.title].filter(Boolean).join(' · '),
    who + ' · ' + task.label + (state && task.label !== state ? '（' + state + '）' : ''),
    '截止日期 ' + (task.due || '待核对'),
    task.problem ? '异常情况 ' + task.problem : '',
    '请核实最新进度并在飞书更新，谢谢。',
  ].filter(Boolean).join('\n')
}

export function csvCell(value) {
  const text = String(value ?? '')
  const safe = typeof value === 'string' && /^[\s\uFEFF]*[=+@-]/.test(text) ? "'" + text : text
  return '"' + safe.replaceAll('"', '""') + '"'
}

export function materialLabel(t) {
  return t.doneAt ? '已交接' : t.arrivedAt ? '已到待接收' : t.boughtAt ? '已采购未到' : '待采购'
}

function alerts(t, today) {
  return [t.due && t.due < today && !t.doneAt ? '已延期' : '', t.problem].filter(Boolean).join('，')
}

export function orderCsvRows(items, today) {
  return [
    ['订单号', '类型', '品类', '款式名称', '客户', '数量', '当前阶段', '当前负责人', '节点截止', '客户交期', '最晚发货', '异常与卡点'],
    ...items.map(({ order: o, tasks }) => {
      const first = tasks[0]
      const issues = tasks.flatMap(t => {
        const status = [t.specs && materialLabel(t), alerts(t, today)].filter(Boolean).join('，')
        return status ? [t.label + ' · ' + status] : []
      })
      return [
        o.no, o.kind === 'bulk' ? '大货' : '样品', o.category, o.title, o.customer, o.qty,
        first?.stage || o.stage, first ? first.owner || '未匹配' : o.owner, first ? first.due : o.due,
        o.delivery, o.shipDue, [...issues, !first && o.issue, o.batchRisk].filter(Boolean).join('；'),
      ]
    }),
  ]
}

export function materialCsvRows(items, today) {
  return [
    ['订单号', '款式', '材料名称', '规格明细', '经办方式', '当前经办人', '采购经办', '到料截止', '状态', '异常'],
    ...items.map(({order, task: t}) => [
      order.no, order.title, t.label, t.specs.join(' / '), t.self ? '排期人自办' : '整单采购',
      t.owner, t.procuredName, t.due, materialLabel(t), alerts(t, today),
    ]),
  ]
}
