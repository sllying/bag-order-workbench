import {
  h,
  roles,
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

export const submit = (text) => `<button class="btn primary" type="submit">${text}</button>`
const note = (text) => `<div class="notice">${text}</div>`
export function loginForm(s) {
  return `<div class="login"><div>${brand}<h1>登录订单工作台</h1>
   <form id="login">${s.source === 'preview' ? note('受限预览，仅使用虚构数据。') : ''}${
     s.demo
       ? `<label>演示角色<select name="id">${options(roleOptions(s.users))}</select></label>`
       : '<label>账号<input name="id" required autocomplete="username"></label><label>口令<input type="password" name="password" autocomplete="current-password" required></label>'
   }
   <label class="inline"><input name="remember" type="checkbox">保持登录 7 天</label>
   ${submit('登录')}<div role="alert"></div></form></div></div>`
}
export function accountForm(s) {
  return `<div class="stack"><h3>${h(s.user.name)} · ${roles[s.user.role]}</h3>
    ${
      s.demo
        ? `<form id="switch">${note('演示环境使用虚构订单。切换角色可核对各岗位权限。')}
      <label>切换演示角色<select name="id">${options(roleOptions(s.users), s.user.id)}</select></label>${submit('切换角色')}</form>`
        : note(
            s.source === 'preview'
              ? '受限预览，仅使用虚构数据。'
              : s.readOnly
                ? '当前数据源只读。'
                : '当前使用独立业务库。',
          )
    }
    ${btn('logout', icon('out') + '退出登录')}</div>`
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
    ${input('备注', 'note', c?.note, 'maxlength="180"')}
    </fieldset>
    ${!s.readOnly ? submit(c ? '保存修改' : '保存客户') : ''}
    ${
      c
        ? `<h3>${h(c.sales)} · 关联订单 ${links.length}</h3>
    ${links.map((o) => btn('detail', h(o.no) + ' · ' + h(o.title) + '　' + h(o.stage), 'item-link', attr(o.id))).join('')}`
        : ''
    }
  </form>`
}

export function draftForm(o, data, source) {
  const copy = source || o || {}
  if (!data.customers.length)
    return empty('请先添加可关联的客户') + btn('customer', '添加客户', 'btn primary')
  const customers = data.customers
    .filter((c) => !(source || o?.sampleId) || copy.customerId === c.id)
    .map((c) => [c.id, c.name + ' · ' + c.code])
  const text = (label, name, example = '') =>
    input(label, name, copy[name], 'maxlength="80" placeholder="' + example + '"')
  return `<form id="draft">
    ${source ? note('来源样品 ' + h(source.no) + '，客户认可并下单后可另建大货。') : ''}
    <div class="pair">
      ${select(
        '类型',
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
    ${select('关联客户', 'customerId', [['', '选择客户'], ...customers], copy.customerId, 'required')}
    <div class="pair">
      ${input('自编名', 'title', copy.title, 'maxlength="80" required placeholder="款式名称"')}
      ${input('客户款号', 'style', copy.style, 'maxlength="40" placeholder="选填"')}
      ${input('数量', 'qty', o?.qty, 'required min="1" max="1000000000"', 'number')}
      ${input('客户交期', 'delivery', o?.delivery, `min="${data.today}" required`, 'date')}
      ${select('拆料负责人', 'plannerId', personOptions(data, 'planner'), copy.plannerId, 'required')}
      ${input('拆料截止', 'splitDue', o?.splitDue, 'required', 'date')}
    </div>
    <div class="pair">
      ${text('颜色', 'color')}${text('材料要求', 'material')}
      ${text('尺寸', 'size')}${text('Logo 工艺', 'logoRequest', '不需要请填“无”')}
    </div>
    <div id="bulk-section" class="stack">
      ${note('大货复核前请填齐颜色、材料、尺寸、Logo、尾款方式和分批信息。')}
      <div class="pair">
        ${select('尾款方式', 'payment', [['', '请选择'], ...['先付后发', '先发后付', '待定'].map((v) => [v, v])], o?.payment)}
        ${select(
          '是否分批',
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
        <p>按顺序填写交期，最后一批须与客户交期相同。</p>
        <div class="batch-list"></div>${btn('add-batch', '＋ 添加批次', 'link')}
      </div>
    </div>
    ${input('订单要求', 'note', copy.note, 'maxlength="180" placeholder="选填"')}
    ${source ? '<label class="inline"><input type="checkbox" name="approved" required>客户已认可样品</label><label class="inline"><input type="checkbox" name="ordered" required>客户已下单</label>' : ''}
    ${submit('保存草稿')}
  </form>`
}

export function wireDraft(form, o) {
  if (!form) return
  const list = form.querySelector('.batch-list')
  const add = (value = '') => {
    if (list.children.length >= 30) return
    list.insertAdjacentHTML(
      'beforeend',
      `<div class="batch"><input type="date" name="batch" aria-label="批次交期" value="${h(value)}">${btn('remove-batch', '移除', 'link')}</div>`,
    )
  }
  ;(o?.batches?.length ? o.batches : ['', '']).forEach(add)
  const update = () => {
    const bulk = form.elements.kind.value === 'bulk'
    form.querySelector('#bulk-section').hidden = !bulk
    form.querySelector('#batches').hidden = !bulk || form.elements.split.value !== 'yes'
  }
  form.addEventListener('change', update)
  form.addEventListener('click', (e) => {
    if (e.target.dataset.go === 'add-batch') add()
    if (e.target.dataset.go === 'remove-batch') e.target.parentElement.remove()
  })
  update()
}
export function readDraft(form, o, source) {
  const values = new FormData(form)
  const a = Object.fromEntries(values)
  a.qty = Number(a.qty)
  a.split = a.split === '' ? null : a.split === 'yes'
  a.batches = a.split ? values.getAll('batch') : []
  if (a.kind === 'sample') Object.assign(a, { payment: '', split: null, batches: [] })
  delete a.batch
  return {
    ...a,
    approved: source ? !!a.approved : undefined,
    ordered: source ? !!a.ordered : undefined,
    sampleId: source?.id || o?.sampleId || '',
  }
}

const kv = (label, value) => `<div><dt>${label}</dt><dd>${h(value || '未定')}</dd></div>`
const info = (o) =>
  `<div class="order-title">${bag(o.title)}<div><h2>${h(o.title)} ${badge(o.kind)}</h2><p>${h(o.no)} · ${h(o.customer)} · ${o.qty} 件</p></div></div>`
const tid = (t) => 'data-task="' + h(t.id) + '"'
function taskCard(t, o, s, today) {
  const own = t.mine && !s.readOnly
  const action =
    t.id === 'split'
      ? btn('plan', '拆料排期', 'btn primary')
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
          'btn primary',
          tid(t),
        )
  const state = t.specs
    ? t.doneAt
      ? '已交接'
      : t.arrivedAt
        ? '待接收'
        : t.boughtAt
          ? '已采购'
          : '待采购'
    : ''
  return `<div class="task ${t.active ? 'current' : ''} ${t.doneAt ? 'finished' : ''}">
    <div class="task-head"><span>${icon(t.doneAt ? 'ok' : 'dot', 16)}${h(t.label)}</span>
    <small class="${t.due < today && !t.doneAt ? 'danger' : ''}">${status(t, today)}</small></div>
    <p>${h(t.owner)} · ${t.due} 截止 ${t.self ? ' · 排期人自办' : ''}${h(t.vendor ? ' · 外协 ' + t.vendor : '')}</p>
    ${t.specs ? `<p>${state} ${t.procuredName ? ' · 经办 ' + h(t.procuredName) : ''}</p>${t.specs.map((r) => '<div class="spec">' + h(r) + '</div>').join('')}` : ''}
    ${t.problem ? '<p class="danger">' + h(t.problem) + '</p>' : ''}
    ${
      t.active && !s.readOnly
        ? `<div class="actions">
      ${own ? action + btn('issue', t.problem ? '更新异常' : '上报异常', 'btn', tid(t)) : ''}
      ${canManage(s.user.role) ? btn('remind', icon('bell', 15) + '提醒', 'btn', attr(o.id) + ' ' + tid(t)) : ''}
    </div>`
        : ''
    }
  </div>`
}

export function detail(o, data, s) {
  const edit = canEdit(s.user.role) && !s.readOnly
  const active = o.tasks.filter((t) => t.active)
  const next = o.tasks.find((t) => !t.doneAt && !t.active)
  const materials = o.tasks.filter((t) => t.specs)
  const sample = pick(data.orders, o.sampleId)
  const bulk = data.orders.find((b) => b.sampleId === o.id)
  const converted = bulk
    ? btn('detail', '查看关联大货 ' + h(bulk.no), 'btn', attr(bulk.id))
    : btn('convert', '客户认可并下单 · 转大货', 'btn primary')
  const now = active.map((t) => t.label + ' · ' + t.owner).join('、')
  return `<div class="stack">${info(o)}
    ${now ? note('当前　' + h(now) + '<br>下一步　' + h(next ? next.label + ' · ' + next.owner : o.buyer ? '完成交付' : '分派采购')) : note(o.stage)}
    ${o.issue ? '<div class="notice error">' + h(o.issue) + '</div>' : ''}
    <dl>${kv('客户交期', o.delivery)}${kv('最晚发货', o.shipDue)}${kv('业务员', o.sales)}${kv('拆料排期', o.planner)}
      ${kv('整单采购', o.buyer)}${kv('第三方验货', o.buyer ? (o.tasks.some((t) => t.id === 'inspect') ? '需要' : '跳过') : '')}</dl>
    <details ${o.status !== 'published' ? 'open' : ''}><summary>业务生产单</summary>
      <dl>${kv('客户款号', o.style || '—')}${kv('拆料截止', o.splitDue)}${kv('颜色', o.color)}${kv('尺寸', o.size)}
      ${kv('材料要求', o.material)}${kv('Logo 工艺', o.logoRequest)}
      ${o.kind === 'bulk' ? (o.payment !== undefined ? kv('尾款方式', o.payment) : '') + kv('分批交期', o.split === false ? '不分批' : o.batches?.join('、')) : ''}</dl>
      ${o.note ? '<p>' + h(o.note) + '</p>' : ''}${sample ? '<p>已认可并下单 · 来源样品 ' + h(sample.no) + '</p>' : ''}
    </details>
    ${edit && o.status === 'draft' ? '<div class="actions">' + btn('draft', '修改草稿', 'btn', attr(o.id)) + btn('review', '人工复核', 'btn primary') + '</div>' : ''}
    ${edit && o.status === 'reviewed' ? '<div class="actions">' + btn('return', '退回修改') + btn('publish', '正式发布', 'btn primary') + '</div>' : ''}
    ${edit && o.stage === '已寄样' ? converted : ''}
    ${o.tasks.length ? '<h3>节点排期</h3>' + o.tasks.map((t) => taskCard(t, o, s, data.today)).join('') : ''}
    ${materials.length ? `<details open><summary>物料单 · ${materials.length} 种</summary>${materials.map((t) => `<div class="log"><strong>${h(t.label)} · ${t.due}</strong><p>${h(t.specs.join(' / '))}</p><small>${h(t.procuredName || t.owner)} · ${t.arrivedAt ? '到料 ' + clock(t.arrivedAt) : '未到料'} · ${t.doneAt ? '已交接' : '待交接'}</small></div>`).join('')}</details>` : ''}
    ${o.reminders?.length ? `<details open><summary>提醒记录</summary>${o.reminders.map((r, i) => `<div class="log"><small>${clock(r.at)} · ${h(r.by)} → ${h(r.to)}</small><p>${h(r.message)}</p><span class="soon">${r.result}</span> ${btn('copy', '复制', 'link', 'data-n="' + i + '"')}</div>`).join('')}</details>` : ''}
    ${o.history ? `<details><summary>操作记录</summary>${o.history.map((e) => `<div class="log">${clock(e.at)}　${h(e.by)} · ${h(e.text)}</div>`).join('')}</details>` : ''}
  </div>`
}
export function reminder(o, taskId) {
  const active = o.tasks.filter((t) => t.active)
  return `<form id="remind">${info(o)}
    ${select(
      '提醒节点',
      'taskId',
      active.map((t) => [t.id, t.label + ' · ' + t.owner]),
      taskId,
    )}
    <div id="recipient"></div>
    <label>提醒内容<textarea name="message" rows="4" required maxlength="300"></textarea></label>
    ${note('通知渠道未接通。确认后仅保存可复制文案，状态为未发送。同一节点、同一负责人每天仅生成一次。')}
    ${submit('确认并生成文案')}
  </form>`
}
export function updateReminder(form, o) {
  const t = pick(o.tasks, form.elements.taskId.value)
  form.querySelector('#recipient').innerHTML = `<dl>${kv('接收人', t.owner)}${kv('截止日期', t.due)}</dl>`
  form.elements.message.value = `${t.owner}，请跟进 ${o.no}（${o.title}）的${t.label}，截止日期为 ${t.due}。请反馈当前进度及需要协助的事项。`
}

export function confirmPanel(o, action, t) {
  const text = {
    review: '我已人工核对生产单、客户、数量、日期和负责人。',
    publish: '确认正式发布，订单将进入统计并交由 ' + o.planner + ' 拆料排期。',
    advance:
      t?.id === 'inspect'
        ? '确认第三方验货合格。若不合格，请返回上报异常。'
        : t?.id === 'ship'
          ? '确认货物已实际寄出，本操作仅登记进度。'
          : '确认已完成「' + t?.label + '」的当前操作。',
  }[action]
  return `<form id="confirm">${info(o)}${note(h(text))}
   <label class="inline"><input type="checkbox" required>我已核实上述信息</label>
   ${submit({ review: '复核通过', publish: '确认发布', advance: '确认登记' }[action])}</form>`
}
