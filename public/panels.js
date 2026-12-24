import {
  h,
  roles,
  categories,
  options,
  roleOptions,
  pick,
  badge,
  clock,
  btn,
  icon,
  brand,
  empty,
  canManage,
  canEdit,
  status,
} from './ui.js'
import { bag } from './bags.js'
import { hasAccounts } from './accounts.js'
import { materialLabel, scopeLine } from './outputs.js'

export const submit = (text) => `<button class="btn accent" type="submit">${text}</button>`
const note = (text, cls = 'notice') => `<div class="${cls}">${text}</div>`

export function loginForm(s) {
  return `<div class="login-shell"><div class="login-card">${brand}<h1>登录订单工作台</h1>${s.source === 'local' ? note('本机验收环境 · 虚构订单', 'notice info') : ''}
   <form id="login">${
     s.demo
       ? `<label>选择角色<select name="id">${options(roleOptions(s.users))}</select></label>`
       : '<label>账号<input name="id" required autocomplete="username"></label><label>口令<input type="password" name="password" autocomplete="current-password" required></label>'
   }
   <label class="inline"><input name="remember" type="checkbox">保持登录 7 天</label>
   ${submit('登录')}<div role="alert"></div></form></div></div>`
}

export function accountForm(s) {
  const currentTheme = typeof window !== 'undefined' && window.__xudanTheme ? window.__xudanTheme.get() : 'system'
  const resolved = typeof window !== 'undefined' && window.__xudanTheme ? window.__xudanTheme.resolved() : 'light'
  const sysLabel = `跟随系统（当前${resolved === 'dark' ? '深色' : '浅色'}）`
  return `<div class="stack">
    <div class="inspector-title-row">
      <div><h2>${h(s.user.name)}</h2><p>${h(roles[s.user.role])}</p></div>
    </div>
    ${
      s.demo
        ? `<form id="switch"><label>选择角色<select name="id">${options(roleOptions(s.users), s.user.id)}</select></label>${submit('切换角色')}</form>`
        : s.readOnly
          ? note('业务数据只读，请在飞书更新进度。', 'notice info')
          : ''
    }
    <div class="inspector-section">
      <div class="card-title">${icon('sun', 15)}外观主题</div>
      <div class="segmented" role="group" aria-label="选择主题外观">
        ${[
          ['system', sysLabel],
          ['light', '浅色'],
          ['dark', '深色'],
        ]
          .map(
            ([val, label]) =>
              btn('theme-set', label, currentTheme === val ? 'active' : '', `data-id="${val}" aria-pressed="${currentTheme === val}"`),
          )
          .join('')}
      </div>
    </div>
    <div class="inspector-section">
      <div class="access-buttons">
        ${hasAccounts(s) && s.user.role === 'admin' ? btn('users',icon('team',15)+'用户管理','btn accent') : ''}
        ${hasAccounts(s) ? btn('password','修改口令','btn') : ''}
        ${btn('logout', icon('out', 15) + '退出登录', 'btn danger-btn')}
      </div>
    </div>
  </div>`
}

const input = (label, name, value, extra = '', type = 'text') =>
  `<label>${label}<input type="${type}" name="${name}" value="${h(value)}" ${extra}></label>`
const select = (label, name, pairs, value, extra = '') =>
  `<label>${label}<select name="${name}" ${extra}>${options(pairs, value)}</select></label>`
const personOptions = (data, role) => data.people.filter((p) => p.role === role).map((p) => [p.id, p.name])
const attr = (id) => 'data-id="' + h(id) + '"'

export function customerForm(c, data, s) {
  const links = c ? data.orders.filter((o) => o.customerId === c.id) : []
  return `<form id="customer">
    <fieldset ${s.readOnly ? 'disabled' : ''}>
    ${input('客户名称', 'name', c?.name, 'maxlength="80" required')}
    ${input('客户代号', 'code', c?.code, 'maxlength="32" placeholder="留空自动生成"')}
    ${!c && canManage(s.user.role) ? select('所属业务员', 'salesId', personOptions(data, 'sales'), '', 'required') : ''}
    ${input('备注', 'note', c?.note, 'maxlength="180" placeholder="国家、沟通偏好、付款习惯等"')}
    </fieldset>
    ${!s.readOnly ? submit(c ? '保存修改' : '保存客户') : ''}
    ${
      c
        ? `<div class="inspector-section">
            <div class="card-title">${h(c.sales)} · 关联订单 ${links.length}</div>
            <div>${
              links.length
                ? links
                    .map((o) =>
                      btn(
                        'detail',
                        `<span class="mono">${h(o.no)}</span><span>${h(o.title)}</span><small class="muted" style="margin-left:auto">${h(o.stage)}</small>`,
                        'entity-row',
                        attr(o.id),
                      ),
                    )
                    .join('')
                : '<p class="muted">暂无关联订单</p>'
            }</div>
          </div>`
        : ''
    }
  </form>`
}

export function vendorForm(v, s) {
  return `<form id="vendor">
    <fieldset ${s.readOnly ? 'disabled' : ''}>
      ${input('Logo 工艺名称', 'craft', v?.craft, 'maxlength="40" required placeholder="如 刺绣、丝网印、压印、数码印"')}
      ${input('外协名称 / 工坊', 'name', v?.name, 'maxlength="80" required placeholder="固定合作外协名称"')}
      <div class="pair">
        ${input('联系路径', 'contact', v?.contact, 'maxlength="80" placeholder="如 外部群 / 负责人"')}
        ${input('参考周期（天）', 'leadDays', v?.leadDays ?? '', 'min="1" max="90" placeholder="选填"', 'number')}
      </div>
      ${input('工艺备注', 'note', v?.note, 'maxlength="160" placeholder="擅长材质、起订量、注意事项"')}
    </fieldset>
    ${!s.readOnly ? submit(v ? '保存外协修改' : '添加外协工艺') : ''}
  </form>`
}

export function draftForm(o, data, source) {
  const copy = source || o || {}
  if (!data.customers.length)
    return empty('请先添加可关联的客户') + btn('customer', icon('plus', 15) + '添加客户', 'btn accent')
  const customers = data.customers
    .filter((c) => !(source || o?.sampleId) || copy.customerId === c.id)
    .map((c) => [c.id, c.name + ' · ' + c.code])
  const text = (label, name, example = '') =>
    input(label, name, copy[name], 'maxlength="80" placeholder="' + example + '"')
  return `<form id="draft">
    ${source ? note('来源样品 ' + h(source.no) + '，客户认可并下单后可另建大货草稿。', 'notice info') : ''}
    <div class="pair">
      ${select(
        '单据类型',
        'kind',
        source || o?.sampleId
          ? [['bulk', '大货']]
          : [
              ['sample', '样品'],
              ['bulk', '大货'],
            ],
        source ? 'bulk' : copy.kind,
      )}
      ${input('订单号', 'no', o?.no, 'maxlength="32" required placeholder="输入唯一单号"')}
    </div>
    <div class="pair">
      ${select('关联客户', 'customerId', [['', '选择客户'], ...customers], copy.customerId, 'required')}
      ${select('包袋品类', 'category', [['', '自动归类'], ...categories.map((c) => [c, c])], copy.category || '')}
    </div>
    <div class="pair">
      ${input('自编名', 'title', copy.title, 'maxlength="80" required placeholder="款式名称"')}
      ${input('客户款号', 'style', copy.style, 'maxlength="40" placeholder="选填"')}
      ${input('订单数量', 'qty', o?.qty, 'required min="1" max="1000000000"', 'number')}
      ${input('客户交期', 'delivery', o?.delivery, `min="${data.today}" required`, 'date')}
      ${select('拆料负责人', 'plannerId', personOptions(data, 'planner'), copy.plannerId, 'required')}
      ${input('拆料截止', 'splitDue', o?.splitDue, 'required', 'date')}
    </div>
    <div class="pair">
      ${text('颜色', 'color', '如 墨蓝、米白')}${text('材料要求', 'material', '如 16安棉帆布 / 防水尼龙')}
      ${text('尺寸', 'size', '如 30 × 42 × 15 cm')}${text('Logo 工艺', 'logoRequest', '不需要请填“无”')}
    </div>
    <div id="bulk-section" class="stack">
      ${note('大货复核前须填齐颜色、材料、尺寸、Logo、尾款方式和分批信息。')}
      <div class="pair">
        ${select('尾款方式', 'payment', [['', '请选择'], ...['先付后发', '先发后付', '待定'].map((v) => [v, v])], o?.payment)}
        ${select(
          '是否分批交货',
          'split',
          [
            ['', '请选择'],
            ['no', '不分批'],
            ['yes', '分批交货'],
          ],
          o?.split == null ? '' : o.split ? 'yes' : 'no',
        )}
      </div>
      <div id="batches">
        <p class="muted" style="font-size:12px;margin-bottom:8px">按顺序填写各批日期（可选填每批计划数量及尾款状态），最后一批须与客户交期一致。</p>
        <div class="batch-list"></div>
        ${btn('add-batch', icon('plus', 14) + '添加交货批次', 'btn sm')}
      </div>
    </div>
    ${input('订单要求与备注', 'note', copy.note, 'maxlength="180" placeholder="包装、空运/海运、特殊改动要求等"')}
    ${source ? '<label class="inline"><input type="checkbox" name="approved" required>客户已认可样品</label><label class="inline"><input type="checkbox" name="ordered" required>客户已正式下单</label>' : ''}
    ${submit('保存草稿')}
  </form>`
}

export function wireDraft(form, o) {
  if (!form) return
  const list = form.querySelector('.batch-list')
  const payOpts = ['', '待收款', '已放行', '先发后付', '待定']
  const add = (dateVal = '', qtyVal = '', payVal = '') => {
    if (list.children.length >= 30) return
    list.insertAdjacentHTML(
      'beforeend',
      `<div class="batch-row">
        <input type="date" name="batch" aria-label="批次交期" value="${h(dateVal)}">
        <input type="number" name="batchQty" aria-label="计划数量" min="1" placeholder="数量(选填)" value="${h(qtyVal)}">
        <select name="batchPay" aria-label="尾款状态">${options(payOpts.map((v) => [v, v || '尾款状态']), payVal)}</select>
        ${btn('remove-batch', '移除', 'link-btn')}
      </div>`,
    )
  }
  const initialDetails = o?.batchDetails || []
  const initialDates = o?.batches?.length ? o.batches : ['', '']
  initialDates.forEach((d, i) => add(d, initialDetails[i]?.qty ?? '', initialDetails[i]?.paymentStatus ?? ''))
  const update = () => {
    const bulk = form.elements.kind.value === 'bulk'
    form.querySelector('#bulk-section').hidden = !bulk
    form.querySelector('#batches').hidden = !bulk || form.elements.split.value !== 'yes'
  }
  form.addEventListener('change', update)
  form.addEventListener('click', (e) => {
    const target = e.target.closest('[data-go]')
    if (!target) return
    if (target.dataset.go === 'add-batch') add()
    if (target.dataset.go === 'remove-batch') target.closest('.batch-row')?.remove()
  })
  update()
}

export function readDraft(form, o, source) {
  const values = new FormData(form)
  const a = Object.fromEntries(values)
  a.qty = Number(a.qty)
  a.split = a.split === '' ? null : a.split === 'yes'
  const dates = a.split ? values.getAll('batch') : []
  const qtys = a.split ? values.getAll('batchQty') : []
  const pays = a.split ? values.getAll('batchPay') : []
  a.batches = dates
  a.batchDetails = a.split
    ? dates.map((d, i) => ({
        date: d,
        qty: qtys[i] ? Number(qtys[i]) : null,
        paymentStatus: pays[i] || '',
      }))
    : []
  if (a.kind === 'sample') Object.assign(a, { payment: '', split: null, batches: [], batchDetails: [] })
  delete a.batch
  delete a.batchQty
  delete a.batchPay
  return {
    ...a,
    approved: source ? !!a.approved : undefined,
    ordered: source ? !!a.ordered : undefined,
    sampleId: source?.id || o?.sampleId || '',
  }
}

const kv = (label, value) => `<div class="kv-item"><dt>${label}</dt><dd>${h(value || '未定')}</dd></div>`
const orderHeader = (o) =>
  `<div class="inspector-title-row">${bag(o.title)}<div style="min-width:0">
    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
      <h2>${h(o.title)}</h2>${badge(o.kind)}${o.round > 1 ? '<span class="round-tag">第 ' + o.round + ' 轮</span>' : ''}
    </div>
    <p><span class="mono">${h(o.no)}</span> · ${h(o.customer)} · <span class="num">${o.qty == null ? '数量待补' : h(o.qty) + ' 件'}</span> · ${h(o.category || '包袋')}</p>
  </div></div>`
const tid = (t) => 'data-task="' + h(t.id) + '"'

function taskCard(t, o, s, today, failed) {
  const own = t.mine && !s.readOnly
  const primaryAct =
    t.id === 'split'
      ? btn('plan', '拆料排期', 'btn accent sm')
      : btn(
          'advance',
          t.specs
            ? !t.boughtAt
              ? '登记已采购'
              : !t.arrivedAt
                ? '登记到料'
                : '确认接收'
            : t.id === 'inspect'
              ? '验货合格'
              : '确认完成',
          'btn accent sm',
          tid(t),
        )
  const matState = t.specs
    ? t.doneAt
      ? '已交接'
      : t.arrivedAt
        ? '已到待接收'
        : t.boughtAt
          ? '已采购待到料'
          : '待采购'
    : ''
  const late = t.due && t.due < today && !t.doneAt
  const st = status(t, today)
  return `<div class="task-card ${t.active ? 'current' : ''} ${t.doneAt ? 'finished' : ''}">
    <div class="task-head">
      <span class="task-label">${icon(t.doneAt ? 'ok' : 'dot', 15)}${h(t.label)}</span>
      <span class="chip ${t.doneAt ? 'done' : late ? 'danger' : t.due === today ? 'warn' : 'neutral'}">${st}</span>
    </div>
    <div class="task-meta">
      ${h(t.owner)} · <span class="mono">${t.due ? h(t.due) + ' 截止' : '截止待核对'}</span>${t.self ? ' · 排期人自办' : ''}${t.vendor ? ' · 外协 ' + h(t.vendor) : ''}
    </div>
    ${
      t.specs
        ? `<div class="task-meta">${matState}${t.arrivedAt ? ' · ' + clock(t.arrivedAt) + ' 到料' : ''}${t.procuredName ? ' · 采购经办 ' + h(t.procuredName) : ''}</div>
           <div class="spec-chips">${t.specs.map((r) => '<span class="spec-chip">' + h(r) + '</span>').join('')}</div>`
        : ''
    }
    ${t.active && s.readOnly && canManage(s.user.role) && o.no && t.ownerId && t.due ? '<div class="task-actions">' + btn('copy-follow', '复制催办', 'btn sm', attr(o.id) + ' ' + tid(t) + (failed ? ' disabled' : '')) + '</div>' : ''}
    ${t.problem ? '<div class="danger-text" style="font-size:12.5px">' + h(t.problem) + '</div>' : ''}
    ${
      t.active && !s.readOnly
        ? `<div class="task-actions">
            ${own ? primaryAct : ''}
            ${own && t.id === 'inspect' ? btn('inspect-fail', '不合格返工', 'btn danger-btn sm', tid(t)) : ''}
            ${own ? btn('issue', t.problem ? '更新异常' : '上报异常', 'btn sm', tid(t)) : ''}
            ${canManage(s.user.role) ? btn('remind', icon('bell', 14) + '提醒', 'btn sm', attr(o.id) + ' ' + tid(t)) : ''}
          </div>`
        : ''
    }
  </div>`
}

function batchSummary(o, today) {
  if (!o.batchPlans?.length) return ''
  return `<section class="task-card">
    <div class="card-title">分批交货计划</div>
    ${o.batchPlans.map((b, i) => {
      const days = b.date ? (Date.parse(b.date) - Date.parse(today)) / 86400000 : null
      const hint = b.risk || (days > 0 && !o.completed ? '距交期 ' + days + ' 天' : '')
      return `<div class="batch-row"><span>第 ${i+1} 批 · ${h(b.date || '交期待核对')}</span>
        ${o.batchDetails !== undefined ? '<strong>' + (b.qty == null ? '数量待补' : h(b.qty) + ' 件') + '</strong>' : ''}
        ${hint ? '<small>' + h(hint) + '</small>' : ''}</div>`
    }).join('')}
    ${o.batchRisk?.split('；').filter(r => r && !r.startsWith('第 ')).map(r => '<p class="danger-text">' + h(r) + '</p>').join('') || ''}
  </section>`
}

export function detail(o, data, s, activeTab = 'progress', failed = false) {
  const edit = canEdit(s.user.role) && !s.readOnly
  const active = o.tasks.filter((t) => t.active)
  const next = o.tasks.find((t) => !t.doneAt && !t.active)
  const materials = o.tasks.filter((t) => t.specs)
  const sample = pick(data.orders, o.sampleId)
  const bulk = data.orders.find((b) => b.sampleId === o.id)
  const lineTask = o.tasks.find((t) => t.id === 'line')
  const canLogProd = !s.readOnly && o.kind === 'bulk' && o.status === 'published' && lineTask?.ownerId === s.user.id
  const converted = bulk
    ? btn('detail', '查看关联大货 ' + h(bulk.no), 'btn sm', attr(bulk.id))
    : btn('convert', '客户认可并下单 · 转大货', 'btn accent sm')
  const now = active.map((t) => t.label + ' · ' + t.owner).join('、')
  const prodPct = o.kind === 'bulk' && o.qty > 0 && o.producedQty != null ? Math.min(100, Math.round((o.producedQty / Math.max(o.qty, 1)) * 100)) : null

  const tabs = [
    ['progress', '节点进度'],
    ['spec', '生产单与物料'],
    ['logs', o.kind === 'bulk' ? '生产日报' : '改样轮次'],
    ['records', '提醒与记录'],
  ].filter(([tab]) => {
    if (tab === 'logs') return o.kind === 'bulk'
      ? Array.isArray(o.productionLogs) && (!s.readOnly || o.productionLogs.length > 0)
      : Array.isArray(o.revisions) && (!s.readOnly || o.revisions.length > 0)
    if (tab === 'records') return !!(o.history?.length || o.reminders?.length)
    return true
  })
  if (!tabs.some(([key]) => key === activeTab)) activeTab = 'progress'

  const progressPane = `<div class="stack">
    ${now ? note('当前节点：' + h(now) + '<br>下一环节：' + h(next ? next.label + ' · ' + next.owner : data.currentRecords ? '待核对' : o.buyer ? '完成交付' : '拆料分派采购'), 'notice info') : note('当前状态：' + h(o.stage))}
    ${o.issue ? '<div class="notice error">' + h(o.issue) + '</div>' : ''}
    <dl class="kv-grid">
      ${kv('客户交期', o.delivery)}${kv('最晚发货', o.shipDue)}
      ${kv('业务员', o.sales)}${kv('拆料排期', o.planner)}
      ${kv('整单采购', o.buyer)}${kv('第三方验货', o.tasks.some((t) => t.id === 'inspect') ? '需要' : data.currentRecords || !o.buyer ? '待核对' : '跳过')}
    </dl>
    ${
      o.kind === 'bulk' && o.producedQty != null
        ? `<div class="task-card">
            <div class="task-head"><span class="task-label">车间累计产量</span><span class="mono">${h(o.producedQty)} 件${prodPct == null ? '' : ' / ' + h(o.qty) + ' 件 (' + prodPct + '%)'}</span></div>
            ${prodPct == null ? '' : '<div class="track" style="width:100%;height:6px"><i style="width:' + prodPct + '%"></i></div>'}
            ${canLogProd ? '<div class="task-actions">' + btn('daily-log', icon('plus', 14) + '登记今日产量', 'btn sm', attr(o.id)) + '</div>' : ''}
          </div>`
        : ''
    }
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      ${edit && o.status === 'draft' ? btn('draft', icon('edit', 14) + '修改草稿', 'btn sm', attr(o.id)) + btn('review', '人工复核', 'btn accent sm') : ''}
      ${edit && o.status === 'reviewed' ? btn('return', '退回修改', 'btn sm') + btn('publish', '正式发布', 'btn accent sm') : ''}
      ${edit && o.stage === '已寄样' ? converted + btn('revise', icon('repeat', 14) + '发起新一轮改样', 'btn sm', attr(o.id)) : ''}
    </div>
    ${batchSummary(o, data.today)}
    ${
      o.tasks.length
        ? `<div class="inspector-section">
            <div class="card-title">排期节点（${o.tasks.filter((t) => t.doneAt).length}/${o.tasks.length}）</div>
            <div class="stack" style="gap:8px">${o.tasks.map((t) => taskCard(t, o, s, data.today, failed)).join('')}</div>
          </div>`
        : ''
    }
  </div>`

  const copyAttr = attr(o.id) + (failed ? ' disabled' : '')
  const fileActions = `<div class="access-buttons">
      ${btn('print-order', icon('printer', 15) + '打印生产单', 'btn sm', copyAttr)}
      ${materials.length ? btn('print-materials', icon('printer', 15) + '打印拆料物料单', 'btn sm', copyAttr) : ''}
      ${materials.length ? btn('export-order-csv', icon('download', 15) + '导出料单 CSV', 'btn sm', copyAttr) : ''}
    </div>`
  const specPane = `<div class="stack">
    ${s.readOnly ? '' : fileActions}
    <div class="inspector-section">
      <div class="card-title">业务生产单</div>
      <dl class="kv-grid">
        ${kv('客户款号', o.style || '—')}${kv('包袋品类', o.category)}
        ${kv('拆料截止', o.splitDue)}${kv('订单数量', o.qty == null ? '待补' : o.qty + ' 件')}
        ${kv('颜色', o.color)}${kv('尺寸', o.size)}
        ${kv('材料要求', o.material)}${kv('Logo 工艺', o.logoRequest)}
        ${o.kind === 'bulk' ? (o.payment !== undefined ? kv('尾款方式', o.payment) : '') + kv('分批交期', o.split === false ? '不分批' : o.batches?.join('、')) : ''}
      </dl>
      ${
        !s.readOnly && o.batchDetails?.length
          ? `<div style="margin-top:6px"><div class="muted" style="font-size:12px;margin-bottom:6px">分批出货与尾款明细</div>
              ${o.batchDetails
                .map(
                  (b, idx) =>
                    `<div class="log-row"><span class="mono">第 ${idx + 1} 批 · ${h(b.date)}</span><span class="muted">${b.qty ? b.qty + ' 件 · ' : ''}${h(b.paymentStatus || '未标注尾款状态')}</span></div>`,
                )
                .join('')}
            </div>`
          : ''
      }
      ${o.note ? '<p class="notice" style="margin-top:6px">' + h(o.note) + '</p>' : ''}
      ${sample ? '<p class="muted" style="font-size:12.5px">已确认客户认可并下单 · 来源样品 <span class="mono">' + h(sample.no) + '</span></p>' : ''}
    </div>
    <div class="inspector-section">
      <div class="card-title">拆料物料单（${materials.length} 种）</div>
      ${
        materials.length
          ? materials
              .map(
                (t) => `<div class="log-row">
                  <div style="display:flex;justify-content:space-between;gap:8px">
                    <strong>${h(t.label)}</strong>
                    <span class="mono muted">${t.due ? h(t.due) + " 截止" : "截止待核对"}</span>
                  </div>
                  <div class="spec-chips">${t.specs.map((r) => '<span class="spec-chip">' + h(r) + '</span>').join('')}</div>
                  <small class="muted">${h(t.procuredName || t.owner)}${t.self ? '（排期人自办）' : ''} · ${t.arrivedAt ? '到料 ' + clock(t.arrivedAt) : '未到料'} · ${t.doneAt ? '已交接' : '待交接'}</small>
                </div>`,
              )
              .join('')
          : '<p class="muted">尚未拆料排期</p>'
      }
    </div>
  </div>`

  const logsPane =
    o.kind === 'bulk'
      ? `<div class="stack">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <span class="muted">累计产出 <strong class="mono">${o.producedQty ?? 0}</strong> / ${o.qty} 件</span>
            ${canLogProd ? btn('daily-log', icon('plus', 14) + '登记生产日报', 'btn accent sm', attr(o.id)) : ''}
          </div>
          ${
            o.productionLogs?.length
              ? o.productionLogs
                  .map(
                    (entry) => `<div class="log-row">
                      <div style="display:flex;justify-content:space-between"><strong class="mono">${h(entry.date)} · +${entry.qty} 件</strong><span class="muted">${h(entry.by)}</span></div>
                      ${entry.note ? '<span class="muted">' + h(entry.note) + '</span>' : ''}
                    </div>`,
                  )
                  .join('')
              : empty('暂无生产日报记录', canLogProd ? '点击上方按钮登记当日车间产量' : '由车间负责人登记每日实际产出')
          }
        </div>`
      : `<div class="stack">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <span class="muted">当前轮次：<strong class="mono">第 ${o.round || 1} 轮</strong></span>
            ${edit && o.stage === '已寄样' ? btn('revise', icon('repeat', 14) + '发起新一轮改样', 'btn accent sm', attr(o.id)) : ''}
          </div>
          ${
            o.revisions?.length
              ? o.revisions
                  .map(
                    (rev) => `<div class="log-row">
                      <div style="display:flex;justify-content:space-between"><strong>第 ${rev.round} 轮打样记录</strong><span class="mono muted">原交期 ${h(rev.delivery)}</span></div>
                      <p>${h(rev.reason)}</p>
                      <small class="muted">${clock(rev.at)} · ${h(rev.by)} 发起改样</small>
                    </div>`,
                  )
                  .join('')
              : empty('当前为首轮打样', '样品寄出后若客户提出修改意见，可在此发起新一轮改样并保留历次意见')
          }
        </div>`

  const recordsPane = `<div class="stack">
    ${
      o.reminders
        ? `<div class="inspector-section" style="padding-top:0;border-top:0">
            <div class="card-title">提醒记录（${o.reminders.length}）</div>
            ${
              o.reminders.length
                ? o.reminders
                    .map(
                      (r, i) => `<div class="log-row">
                        <small class="muted">${clock(r.at)} · ${h(r.by)} → ${h(r.to)}</small>
                        <p>${h(r.message)}</p>
                        <div style="display:flex;align-items:center;gap:10px;margin-top:3px">
                          <span class="chip warn">${h(r.result)}</span>
                          ${btn('copy', icon('copy', 13) + '复制文案', 'link-btn', 'data-n="' + i + '"')}
                        </div>
                      </div>`,
                    )
                    .join('')
                : '<p class="muted">暂无提醒记录</p>'
            }
          </div>`
        : ''
    }
    ${
      o.history
        ? `<div class="inspector-section">
            <div class="card-title">操作流水（${o.history.length}）</div>
            ${o.history.map((e) => `<div class="log-row"><small class="mono muted">${clock(e.at)}</small><span><strong>${h(e.by)}</strong> · ${h(e.text)}</span></div>`).join('')}
          </div>`
        : '<p class="muted">当前岗位不展示完整操作流水</p>'
    }
  </div>`

  const paneMap = { progress: progressPane, spec: specPane, logs: logsPane, records: recordsPane }
  return `<div class="stack">
    ${orderHeader(o)}
    ${s.readOnly ? `<div class="order-tools">
      ${o.no ? btn('copy-no',icon('copy',14)+'复制单号','btn sm',copyAttr) : ''}
      ${o.sourceUrl && !failed ? '<a target="_blank" rel="noopener noreferrer" class="btn sm" href="' + h(o.sourceUrl) + '">在飞书查看原单 ↗</a>' : ''}
      <details class="order-more"><summary class="btn sm">更多 ▾</summary>${fileActions}</details>
    </div>` : ''}
    <div class="tabbar" role="tablist" aria-label="订单详情分组" style="margin:0 -20px;padding:0 16px">
      ${tabs
        .map(
          ([id, label]) =>
            `<button type="button" role="tab" class="tab ${activeTab === id ? 'selected' : ''}" aria-selected="${activeTab === id}" data-go="detail-tab" data-id="${id}">${label}</button>`,
        )
        .join('')}
    </div>
    ${paneMap[activeTab] || progressPane}
  </div>`
}

export function reminder(o, taskId) {
  const active = o.tasks.filter((t) => t.active)
  return `<form id="remind">${orderHeader(o)}
    ${select(
      '提醒节点',
      'taskId',
      active.map((t) => [t.id, t.label + ' · ' + t.owner]),
      taskId,
    )}
    <div id="recipient"></div>
    <label>提醒内容<textarea name="message" rows="4" required maxlength="300"></textarea></label>
    ${note('通知渠道尚未接通。确认后仅保存可复制文案，状态标注为未发送。同一节点、同一负责人每天仅生成一次。', 'notice warn')}
    ${submit('确认并生成文案')}
  </form>`
}

export function updateReminder(form, o) {
  const t = pick(o.tasks, form.elements.taskId.value)
  form.querySelector('#recipient').innerHTML = `<dl class="kv-grid">${kv('接收人', t.owner)}${kv('截止日期', t.due)}</dl>`
  form.elements.message.value = `${t.owner}，请跟进 ${o.no}（${o.title}）的${t.label}，截止日期为 ${t.due}。请反馈当前进度及需要协助的事项。`
}

export function confirmPanel(o, action, t) {
  const text = {
    review: '我已人工核对生产单、客户、数量、日期和负责人。',
    publish: '确认正式发布，订单将进入正式统计并交由 ' + o.planner + ' 拆料排期。',
    advance:
      t?.id === 'inspect'
        ? '确认第三方验货合格。若不合格，请返回登记返工异常。'
        : t?.id === 'ship'
          ? '确认货物已实际寄出，本操作仅登记进度事实。'
          : '确认已完成「' + t?.label + '」的当前操作。',
  }[action]
  return `<form id="confirm">${orderHeader(o)}${note(h(text), 'notice info')}
   <label class="inline"><input type="checkbox" required>我已核实上述信息</label>
   ${submit({ review: '复核通过', publish: '确认发布', advance: '确认登记' }[action])}</form>`
}

export function dailyLogForm(o, today) {
  return `<form id="daily-log">${orderHeader(o)}
    <div class="pair">
      ${input('生产日期', 'date', today, 'required', 'date')}
      ${input('当日产量（件）', 'qty', '', 'required min="1" max="1000000000" placeholder="输入整数"', 'number')}
    </div>
    ${input('车间进度备注', 'note', '', 'maxlength="160" placeholder="如 车缝前片完工、待装配拉链"')}
    ${submit('提交生产日报')}
  </form>`
}

export function reviseForm(o, today) {
  return `<form id="revise">${orderHeader(o)}
    ${note('发起第 ' + ((o.round || 1) + 1) + ' 轮打样后，本轮记录将归档至改样历史，并重新进入拆料排期节点。', 'notice info')}
    <label>客户改样要求<textarea name="reason" rows="3" required maxlength="200" placeholder="如 底部尺寸由 9.5cm 改为 7.5cm，内里白改黄"></textarea></label>
    <div class="pair">
      ${input('新一轮客户交期', 'delivery', '', `min="${today}" required`, 'date')}
      ${input('新一轮拆料截止', 'splitDue', today, `min="${today}" required`, 'date')}
    </div>
    ${submit('确认发起新一轮改样')}
  </form>`
}

export function inspectFailForm(o, t) {
  return `<form id="inspect-fail">${orderHeader(o)}
    ${note('登记验货不合格后，系统会记录返工原因与次数，最晚发货日保持不变，需整改合格后再放行。', 'notice warn')}
    <label>不合格原因与返工要求<textarea name="message" rows="4" required maxlength="120" placeholder="说明验货不合格具体位置与返工事项"></textarea></label>
    ${submit('登记不合格返工')}
  </form>`
}

export function suggestDecideForm(item) {
  return `<form id="suggest-decide">
    ${note(`提交人：${h(item.by)} · 分类：${h(item.category)}<br>${h(item.content)}`, 'notice info')}
    ${select('审批结论', 'status', [['approved', '确认采纳'], ['rejected', '暂不采纳']], 'approved', 'required')}
    <label>负责人说明<textarea name="decisionNote" rows="3" maxlength="200" placeholder="填写生效范围或说明（选填）"></textarea></label>
    ${submit('确认审批')}
  </form>`
}

export function buildPrintSheet(o, mode = 'order') {
  const materials = o.tasks.filter((t) => t.specs)
  const title = mode === 'materials' ? '拆料物料与到料排期单' : '业务生产单'
  return `
    <h1>序单 · ${title}</h1>
    <div class="print-meta">
      <div><strong>单号：</strong>${h(o.no)}　<strong>类型：</strong>${o.kind === 'bulk' ? '大货' : '样品'}${o.round > 1 ? '（第 ' + o.round + ' 轮）' : ''}　<strong>客户：</strong>${h(o.customer)}</div>
      <div><strong>客户交期：</strong>${h(o.delivery)}　<strong>最晚发货：</strong>${h(o.shipDue || '未定')}</div>
    </div>
    <table>
      <tbody>
        <tr><th>自编名</th><td>${h(o.title)}</td><th>客户款号</th><td>${h(o.style || '—')}</td><th>订单数量</th><td>${o.qty == null ? '待补' : h(o.qty) + ' 件'}</td></tr>
        <tr><th>颜色</th><td>${h(o.color || '—')}</td><th>材料要求</th><td>${h(o.material || '—')}</td><th>尺寸</th><td>${h(o.size || '—')}</td></tr>
        <tr><th>Logo 工艺</th><td>${h(o.logoRequest || '—')}</td><th>业务 / 排期</th><td>${h(o.sales)} / ${h(o.planner)}</td><th>整单采购</th><td>${h(o.buyer || '待分派')}</td></tr>
        ${o.note && mode !== 'materials' ? `<tr><th>订单备注</th><td colspan="5">${h(o.note)}</td></tr>` : ''}
      </tbody>
    </table>
    ${
      materials.length
        ? `<h3>实际用料与到料截止表（同料多规格共用截止日）</h3>
          <table>
            <thead><tr><th>序号</th><th>材料名称</th><th>规格明细</th><th>经办方式</th><th>经办人</th><th>到料截止</th><th>当前状态</th></tr></thead>
            <tbody>
              ${materials
                .map(
                  (t, i) => `<tr>
                    <td>${String(i + 1).padStart(2, '0')}</td>
                    <td><strong>${h(t.label)}</strong></td>
                    <td>${t.specs.map((s) => h(s)).join('<br>')}</td>
                    <td>${t.self ? '排期人自办' : '整单采购'}</td>
                    <td>${h(t.owner)}${t.procuredName && t.procuredName !== t.owner ? '<br>采购经办 ' + h(t.procuredName) : ''}</td>
                    <td>${h(t.due)}</td>
                    <td>${materialLabel(t)}</td>
                  </tr>`,
                )
                .join('')}
            </tbody>
          </table>`
        : ''
    }
    ${
      mode !== 'materials' && o.tasks.some(t => !t.specs)
        ? `<h3>关键排期节点</h3>
          <table>
            <thead><tr><th>节点</th><th>负责人</th><th>截止日期</th><th>状态</th><th>备注 / 异常</th></tr></thead>
            <tbody>
              ${o.tasks
                .filter((t) => !t.specs)
                .map(
                  (t) => `<tr>
                    <td>${h(t.label)}</td>
                    <td>${h(t.owner)}${t.vendor ? '（外协：' + h(t.vendor) + '）' : ''}</td>
                    <td>${h(t.due)}</td>
                    <td>${t.doneAt ? '已完成' : t.active ? '进行中' : '待开始'}</td>
                    <td>${h(t.problem || '—')}</td>
                  </tr>`,
                )
                .join('')}
            </tbody>
          </table>`
        : ''
    }
  `
}

export function buildBriefText(data, scope = 'all') {
  const pub = data.orders.filter((o) => o.status === 'published')
  const filtered =
    scope === 'sample'
      ? pub.filter((o) => o.kind === 'sample')
      : scope === 'bulk'
        ? pub.filter((o) => o.kind === 'bulk')
        : scope === 'risk'
          ? pub.filter((o) => o.issue || o.batchRisk)
          : pub
  const samples = filtered.filter((o) => o.kind === 'sample')
  const bulks = filtered.filter((o) => o.kind === 'bulk')
  const risks = filtered.filter((o) => o.issue || o.batchRisk)
  const added = list => list.every(o => o.publishedDay) ? '（今日 +' + list.filter(o => o.publishedDay === data.today).length + '）' : ''
  const lines = [
    `【序单 · 每日订单简报｜${data.today}】`,
    scopeLine(data, scope),
    `样品 ${samples.length} 单${added(samples)}｜大货 ${bulks.length} 单${added(bulks)}｜需关注 ${risks.length} 单`,
    '',
  ]
  if (risks.length) {
    lines.push('【优先关注异常】')
    risks.forEach((o) => lines.push(`- ${o.no} ${o.title}（${o.stage} / ${o.owner || '待核对'}）：${[o.issue, o.batchRisk].filter(Boolean).join('；')}`))
    lines.push('')
  }
  const dump = (label, list) => {
    if (!list.length) return
    lines.push(`【${label}】`)
    list.forEach((o) => lines.push(`- ${o.no} ${o.title}｜${o.stage}｜${o.owner || '—'}｜截止 ${o.due || '—'}`))
    lines.push('')
  }
  dump('样品进度', samples)
  dump('大货进度', bulks)
  lines.push('（由工作台手动生成复制，未自动推送）')
  return lines.join('\n')
}
