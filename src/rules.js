export function check(value, message = '请检查填写内容', status = 400) {
  if (!value) throw Object.assign(new Error(message), { status })
}
export function allow(value) {
  check(value, '当前账号没有此操作权限', 403)
}
export function field(value, max = 80, required = true) {
  const clean = typeof value === 'string' ? value.normalize('NFKC').trim() : ''
  check(
    (!required || clean) && clean.length <= max && !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/u.test(clean),
    '请检查必填项、特殊字符及长度（最多 ' + max + ' 字）',
  )
  return clean
}
export const key = (value) => value.normalize('NFKC').replace(/\s+/gu, '').toLowerCase()
export function date(value, before = '9999-12-31') {
  check(
    typeof value === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().startsWith(value),
    '请选择有效日期',
  )
  check(value <= before, '请按交货日核对各节点先后顺序')
  return value
}
export const day = (time = Date.now()) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(time))
export const manager = (u) => ['director', 'admin', 'planner'].includes(u.role)
export const business = (u) => manager(u) || u.role === 'sales'
export const canSee = (o, u) =>
  manager(u) ||
  (u.role === 'sales' && o.salesId === u.id) ||
  (o.status === 'published' &&
    ((u.role === 'buyer' && o.buyerId === u.id) ||
      (u.role === 'sample' && o.kind === 'sample') ||
      (u.role === 'workshop' && o.kind === 'bulk')))
export const canSeeCustomer = (c, u) => manager(u) || (u.role === 'sales' && c.salesId === u.id)
export function person(users, id, role) {
  const u = users.find((p) => p.id === id && p.role === role)
  check(u, '请选择相应岗位的负责人')
  return u.id
}

// Partial requirements can be saved, but a bulk order must pass the full
// checklist at review and again if it is published on a later day.
export function requirements(a) {
  const split = a.kind === 'sample' ? null : (a.split ?? null)
  const batches = a.kind === 'sample' ? [] : (a.batches ?? [])
  const batchDetails = a.kind === 'sample' ? [] : (a.batchDetails ?? [])
  check(split === null || typeof split === 'boolean', '请选择是否分批')
  check(Array.isArray(batches) && batches.length <= 30, '最多支持 30 批交货')
  check(split === true || !batches.length, '非分批交货请清空分批日期')
  check(Array.isArray(batchDetails) && batchDetails.length <= 30, '批次明细最多支持 30 批')
  const normalizedBatches = batches.map((value) => (value === '' ? '' : date(value)))
  const normalizedDetails =
    split === true && batchDetails.length
      ? batchDetails.map((item, idx) => {
          check(item && typeof item === 'object', '请检查批次明细')
          const qty = item.qty === '' || item.qty == null ? null : Number(item.qty)
          if (qty !== null) check(Number.isSafeInteger(qty) && qty > 0 && qty <= 1e9, '请填写有效的批次数量')
          const paymentStatus = field(item.paymentStatus || '', 16, false)
          if (paymentStatus) {
            check(['待收款', '已放行', '先发后付', '待定'].includes(paymentStatus), '批次尾款状态无效')
          }
          return {
            date: normalizedBatches[idx] || (item.date ? date(item.date) : ''),
            qty,
            paymentStatus,
          }
        })
      : []
  return {
    category: field(a.category || '', 24, false),
    color: field(a.color, 80, false),
    material: field(a.material, 80, false),
    size: field(a.size, 80, false),
    logoRequest: field(a.logoRequest, 80, false),
    payment: a.kind === 'sample' ? '' : field(a.payment, 12, false),
    split,
    batches: normalizedBatches,
    batchDetails: normalizedDetails,
  }
}

export function inferCategory(title, explicit = '') {
  if (explicit) return explicit
  const text = String(title || '')
  if (/双肩|背包/.test(text)) return '双肩包'
  if (/化妆/.test(text)) return '化妆包'
  if (/托特|通勤/.test(text)) return '托特包'
  if (/旅行|健身/.test(text)) return '旅行袋'
  if (/斜挎|半月|挎包|信使|邮差|腰包/.test(text)) return '斜挎包'
  if (/手提|云朵|帆布|购物/.test(text)) return '手提袋'
  if (/水桶/.test(text)) return '水桶包'
  if (/收纳|抽绳/.test(text)) return '收纳袋'
  return '其他包袋'
}

export function verifyBulk(o, today) {
  const fields = { color: '颜色', material: '材料', size: '尺寸', logoRequest: 'Logo 要求' }
  for (const [name, label] of Object.entries(fields)) {
    check(field(o[name], 80, false), '请补充大货' + label)
  }
  check(['先付后发', '先发后付', '待定'].includes(o.payment), '请选择尾款安排')
  check(typeof o.split === 'boolean', '请选择是否分批交货')
  check(Array.isArray(o.batches), '请检查分批日期')
  if (!o.split) return check(!o.batches.length, '非分批交货请清空分批日期')
  check(o.batches.length >= 2 && o.batches.length <= 30, '请填写 2 至 30 批交货日期')
  let previous = today
  for (const batch of o.batches) {
    check(date(batch) >= previous, '分批日期不能早于今天或上一批')
    previous = batch
  }
  check(previous === o.delivery, '最后一批日期必须与客户交期相同')
}

export function setPlan(o, a, users) {
  const buyer = person(users, a.buyerId, 'buyer')
  const maker = person(users, a.producerId, o.kind === 'sample' ? 'sample' : 'workshop')
  const ship = date(a.shipDue, o.delivery)
  const inspect = a.inspectDue ? date(a.inspectDue, ship) : ''
  const pack = date(a.packDue, inspect || ship)
  const line = date(a.lineDue, pack)
  const logo = field(a.logo, 40, false)
  const materialDeadline = logo ? date(a.logoDue, line) : line
  check(
    Array.isArray(a.materials) && a.materials.length && a.materials.length <= 60,
    '请填写 1 至 60 种实际用料',
  )
  const names = new Set()
  const tasks = a.materials.map((m, i) => {
    check(m && typeof m === 'object')
    const name = field(m.name, 40)
    check(!names.has(key(name)), '同种材料请合并规格，共用一个截止日')
    names.add(key(name))
    check(Array.isArray(m.specs) && m.specs.length && m.specs.length <= 50, '每种料需要填写规格')
    check(typeof m.self === 'boolean')
    return {
      id: 'm' + i,
      label: name,
      specs: m.specs.map((s) => field(s, 100)),
      due: date(m.due, materialDeadline),
      ownerId: m.self ? o.plannerId : buyer,
      self: m.self,
      stage: '采购到料',
    }
  })
  if (logo)
    tasks.push({
      id: 'logo',
      label: 'Logo · ' + logo,
      stage: 'Logo 工艺',
      vendor: field(a.vendor),
      ownerId: o.plannerId,
      due: materialDeadline,
    })
  const add = (id, label, ownerId, due) => tasks.push({ id, label, stage: label, ownerId, due })
  add('line', o.kind === 'sample' ? '打版' : '生产上线', maker, line)
  if (o.kind === 'sample') add('photo', '样品拍照', maker, pack)
  add('pack', '包装', maker, pack)
  if (inspect) add('inspect', '第三方验货', o.salesId, inspect)
  add('ship', o.kind === 'sample' ? '寄样' : '发货', o.salesId, ship)
  o.tasks.push(...tasks)
  o.buyerId = buyer
}

// Arrival tasks for different materials run in parallel. Later stages are serial.
export function current(o) {
  const tasks = o.tasks.filter((t) => !t.doneAt)
  if (!tasks[0]?.specs) return tasks.slice(0, 1)
  return tasks.filter((t) => t.specs).sort((a, b) => a.due.localeCompare(b.due))
}

// Follow-up dates are hints for people. They never dispatch a message.
export function followUp(o, active, today) {
  if (!active.length) return ''
  if (active.some((t) => t.problem || (t.due && t.due < today))) return '异常跟进'
  if (active.some((t) => t.due === today)) return '今日截止'
  const start = o.tasks.find((t) => t.id === 'split' || !t.id)?.doneAt
  if (!start) return ''
  const age = (Date.parse(today) - Date.parse(day(start))) / 86400000
  if (age < 0) return ''
  if (o.kind === 'sample') return '样品日跟进'
  return age % 2 === 0 ? '大货隔日跟进' : ''
}
