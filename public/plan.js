const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char],
  )

const PRESET_MATERIALS = ['主面料', '里布', '手提织带', '金属拉链', '五金扣件', '包边带', '填充棉']
const DEFAULT_CRAFTS = [
  ['刺绣', '绣艺工坊'],
  ['丝网印', '印迹丝印'],
  ['压印', '精工压花'],
  ['数码印', '彩印工坊'],
  ['热转印', ''],
]

function personSelect(people, role, name, label) {
  const list = people.filter((p) => p.role === role)
  const options = list
    .map((p, idx) => `<option value="${escape(p.id)}" ${list.length === 1 && idx === 0 ? 'selected' : ''}>${escape(p.name)}</option>`)
    .join('')
  return `<label class="plan-field">${label}
    <select name="${name}" required>
      <option value="">${options ? '请选择' : '暂无对应岗位人员'}</option>${options}
    </select></label>`
}

function dateInput(name, label, delivery, disabled = false) {
  return `<label class="plan-field">${label}
    <input name="${name}" type="date" max="${escape(delivery)}" required ${disabled ? 'disabled' : ''}>
  </label>`
}

function material(delivery, name = '', specs = '') {
  return `<div class="plan-material">
    <div class="plan-row">
      <b class="plan-index"></b>
      <label class="plan-check"><input name="self" type="checkbox">排期人自办</label>
      <button type="button" class="plan-remove">删除</button>
    </div>
    <div class="plan-grid">
      <label class="plan-field">材料名称
        <input name="materialName" required maxlength="40" value="${escape(name)}" placeholder="如 手提织带">
      </label>
      ${dateInput('materialDue', '到料截止', delivery)}
    </div>
    <label class="plan-field">规格明细
      <textarea name="specs" rows="2" required placeholder="每行一种规格，如 黑色 25 mm&#10;米白色 30 mm">${escape(specs)}</textarea>
    </label>
  </div>`
}

export function planForm(order, people, vendors = []) {
  const sample = order.kind === 'sample'
  const delivery = order.delivery
  const craftPairs = vendors.length
    ? vendors.map((v) => [v.craft, v.name])
    : DEFAULT_CRAFTS
  return `<div class="plan-editor" data-delivery="${escape(delivery)}" data-kind="${sample ? 'sample' : 'bulk'}">
    <div class="plan-summary">
      <div><small>${sample ? '样品' : '大货'} · ${escape(order.no)}${order.round > 1 ? ' · 第 ' + order.round + ' 轮' : ''}</small><b>${escape(order.title)}</b></div>
      <div><small>客户交货日</small><b class="mono">${escape(delivery)}</b></div>
    </div>
    <section class="plan-section">
      <h3 class="plan-heading"><span>01</span>分派负责人</h3>
      <div class="plan-grid">
        ${personSelect(people, 'buyer', 'buyerId', '整单采购兼跟单')}
        ${personSelect(people, sample ? 'sample' : 'workshop', 'producerId', sample ? '打版师傅' : '车间负责人')}
      </div>
    </section>
    <section class="plan-section">
      <h3 class="plan-heading"><span>02</span>从交货日倒排节点</h3>
      <p class="plan-note">按本单实际情况直接点选截止日期，不自动套用固定周期。</p>
      <div class="plan-grid">
        ${dateInput('shipDue', '最晚发货', delivery)}
        <div class="plan-inspection">
          <label class="plan-check"><input name="inspection" type="checkbox">需要第三方验货</label>
          <div class="plan-skip">无需验货，包装后直接发货</div>
          <div class="plan-inspect-date" hidden>${dateInput('inspectDue', '<span>最晚验货</span>', delivery, true)}</div>
        </div>
        ${dateInput('packDue', '最晚包装', delivery)}
        ${dateInput('lineDue', sample ? '最晚打版' : '最晚上线', delivery)}
      </div>
    </section>
    <section class="plan-section">
      <h3 class="plan-heading"><span>03</span>实际用料单</h3>
      <p class="plan-note">同一种料的多个规格共用一个截止日，默认交给整单采购，单项可切为排期人自办。</p>
      <div class="plan-quick-chips" aria-label="快捷添加常用材料">
        ${PRESET_MATERIALS.map((m) => `<button type="button" class="plan-chip" data-quick-mat="${escape(m)}">+ ${escape(m)}</button>`).join('')}
      </div>
      <div class="plan-materials">${material(delivery, order.material || '')}</div>
      <button type="button" class="plan-add">＋ 添加材料行</button>
    </section>
    <section class="plan-section">
      <h3 class="plan-heading"><span>04</span>Logo 工艺与外协<small>选填</small></h3>
      <div class="plan-quick-chips" aria-label="快捷选择工艺与外协">
        ${craftPairs
          .map(
            ([craft, vendor]) =>
              `<button type="button" class="plan-chip" data-quick-craft="${escape(craft)}" data-quick-vendor="${escape(vendor)}">${escape(craft)}${vendor ? ' · ' + escape(vendor) : ''}</button>`,
          )
          .join('')}
      </div>
      <label class="plan-field">工艺名称
        <input name="logo" maxlength="40" value="${escape(order.logoRequest && order.logoRequest !== '无' ? '' : '')}" placeholder="如 刺绣、丝印，无需加工可留空">
      </label>
      <div class="plan-grid plan-logo" hidden>
        <label class="plan-field">外协负责人
          <input name="vendor" required maxlength="80" placeholder="填写外协工坊或负责人" disabled>
        </label>
        ${dateInput('logoDue', 'Logo 截止', delivery, true)}
      </div>
    </section>
    <button class="btn accent plan-submit" type="submit">确认排期并派工</button>
  </div>`
}

const field = (root, name) => root.querySelector(`[name="${name}"]`)
const materials = (root) => [...root.querySelectorAll('.plan-material')]

export function wirePlan(form) {
  const root = form.querySelector('.plan-editor')
  const list = root.querySelector('.plan-materials')
  const add = root.querySelector('.plan-add')
  const get = (name) => field(root, name)
  const refresh = () => {
    const inspection = get('inspection').checked
    root.querySelector('.plan-skip').hidden = inspection
    root.querySelector('.plan-inspect-date').hidden = get('inspectDue').disabled = !inspection
    root.querySelector('.plan-logo').hidden =
      get('vendor').disabled =
      get('logoDue').disabled =
        !get('logo').value.trim()

    let latest = root.dataset.delivery
    for (const name of ['shipDue', 'inspectDue', 'packDue', 'lineDue']) {
      const input = get(name)
      input.max = latest
      if (!input.disabled && input.value && input.value < latest) latest = input.value
    }
    get('logoDue').max = latest
    if (!get('logoDue').disabled && get('logoDue').value && get('logoDue').value < latest)
      latest = get('logoDue').value
    const rows = materials(list)
    rows.forEach((row, i) => {
      field(row, 'materialDue').max = latest
      row.querySelector('.plan-index').textContent = '材料 ' + String(i + 1).padStart(2, '0')
      const remove = row.querySelector('.plan-remove')
      remove.hidden = rows.length === 1
      remove.setAttribute('aria-label', '删除材料 ' + (i + 1))
    })
    add.disabled = rows.length >= 60
    add.textContent = add.disabled ? '已添加 60 种材料' : '＋ 添加材料行'
  }
  root.addEventListener('input', (event) => {
    if (event.target.type === 'date' || ['logo', 'inspection'].includes(event.target.name)) refresh()
  })
  root.addEventListener('click', (event) => {
    const matBtn = event.target.closest('[data-quick-mat]')
    if (matBtn) {
      const name = matBtn.dataset.quickMat
      const rows = materials(list)
      const emptyRow = rows.find((r) => !field(r, 'materialName').value.trim())
      if (emptyRow) {
        field(emptyRow, 'materialName').value = name
        field(emptyRow, 'specs').focus()
      } else if (rows.length < 60) {
        list.insertAdjacentHTML('beforeend', material(root.dataset.delivery, name))
        refresh()
        field(list.lastElementChild, 'specs').focus()
      }
      return
    }
    const craftBtn = event.target.closest('[data-quick-craft]')
    if (craftBtn) {
      get('logo').value = craftBtn.dataset.quickCraft
      refresh()
      if (craftBtn.dataset.quickVendor) get('vendor').value = craftBtn.dataset.quickVendor
      get('logoDue').focus()
    }
  })
  add.addEventListener('click', () => {
    list.insertAdjacentHTML('beforeend', material(root.dataset.delivery))
    refresh()
    field(list.lastElementChild, 'materialName').focus()
  })
  list.addEventListener('click', (event) => {
    const button = event.target.closest('.plan-remove')
    if (!button || list.childElementCount < 2) return
    button.closest('.plan-material').remove()
    refresh()
  })
  refresh()
}

function invalid(input, message) {
  input.focus()
  throw new Error(message)
}

function readText(input, label, max, required = true) {
  const value = input.value.normalize('NFKC').trim()
  if (!value && required) invalid(input, '请填写' + label)
  if (value.length > max) invalid(input, label + '不能超过 ' + max + ' 字')
  return value
}

function readDate(input, label, latest, limit) {
  const value = input.value
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    !new Date(value).toISOString().startsWith(value)
  )
    invalid(input, '请选择有效的' + label + '日期')
  if (value > latest) invalid(input, label + '日期不能晚于' + limit + '（' + latest + '）')
  return value
}

export function readPlan(form) {
  const root = form.querySelector('.plan-editor')
  const get = (name) => field(root, name)
  const maker = root.dataset.kind === 'sample' ? '打版' : '上线'
  const buyerId = get('buyerId').value
  const producerId = get('producerId').value
  if (!buyerId) invalid(get('buyerId'), '请选择整单采购')
  if (!producerId) invalid(get('producerId'), '请选择' + (maker === '打版' ? '打版师傅' : '车间负责人'))
  const shipDue = readDate(get('shipDue'), '发货', root.dataset.delivery, '交货日')
  const inspectDue = get('inspection').checked ? readDate(get('inspectDue'), '验货', shipDue, '发货日') : ''
  const packDue = readDate(get('packDue'), '包装', inspectDue || shipDue, inspectDue ? '验货日' : '发货日')
  const lineDue = readDate(get('lineDue'), maker, packDue, '包装日')
  const byName = new Map()
  for (const row of materials(root)) {
    const input = field(row, 'materialName')
    const name = readText(input, '材料名称', 40)
    const key = name.replace(/\s+/gu, '').toLowerCase()
    const due = readDate(field(row, 'materialDue'), name + '到料', lineDue, maker + '日')
    const self = field(row, 'self').checked
    const lines = field(row, 'specs')
    const specs = lines.value
      .split(/\r?\n/)
      .map((s) => s.normalize('NFKC').trim())
      .filter(Boolean)
    if (!specs.length) invalid(lines, '请填写' + name + '的规格')
    if (specs.some((s) => s.length > 100)) invalid(lines, '每行规格不能超过 100 字')
    const existing = byName.get(key)
    if (existing && (existing.due !== due || existing.self !== self)) {
      invalid(input, name + '已存在，请统一到料日期和经办人，或合并至同一项')
    }
    if (existing) existing.specs.push(...specs)
    else byName.set(key, { name, specs, due, self })
    if (byName.get(key).specs.length > 50) invalid(lines, name + '最多可填 50 行规格')
  }
  if (!byName.size || byName.size > 60) throw new Error('请填写 1 至 60 种实际用料')
  const logo = readText(get('logo'), 'Logo 工艺', 40, false)
  const vendor = logo ? readText(get('vendor'), '外协负责人', 80) : ''
  const logoDue = logo ? readDate(get('logoDue'), 'Logo 截止', lineDue, maker + '日') : ''
  return {
    buyerId,
    producerId,
    materials: [...byName.values()],
    logo,
    vendor,
    logoDue,
    lineDue,
    packDue,
    inspectDue,
    shipDue,
  }
}
