// All counts and rows come from the same server-authorized list of published orders.
const width = 360,
  scale = 3,
  top = 170,
  bottom = 52,
  maxHeight = 730
const navy = '#172942',
  blue = '#315ae8',
  teal = '#007b73',
  orange = '#b8470d'
const muted = '#55667e',
  line = '#e6ecf5'
const types = [
  { kind: 'sample', label: '样品', color: blue },
  { kind: 'bulk', label: '大货', color: teal },
]
const family = 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif'
const font = (size, weight = 500) => `${weight} ${size}px ${family}`
const clean = (value) =>
  typeof value === 'string'
    ? value
        .replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
        .replace(/\s+/gu, ' ')
        .trim()
    : ''

function lines(text, fits, limit = Infinity) {
  const result = []
  let part = ''
  for (const char of text) {
    if (part && !fits(part + char)) {
      if (result.length + 1 === limit) {
        while (part && !fits(part + '…')) part = Array.from(part).slice(0, -1).join('')
        result.push(part + '…')
        return result
      }
      result.push(part)
      part = ''
    }
    part += char
  }
  if (part) result.push(part)
  return result
}

// Measure before pagination so an order number stays intact with its status.
export function layoutBrief({ today, orders }, measure) {
  const fit = (space, size, weight) => (value) => measure(value, size, weight) <= space
  const short = (value, space, size, weight) => lines(clean(value), fit(space, size, weight), 1)[0] || ''
  const groups = types.map((type) => {
    const records = orders.filter((o) => o.kind === type.kind && clean(o.publishedDay))
    const rows = records.map((o) => {
      const no = lines(clean(o.no) || '—', fit(218, 15, 700))
      const issue = lines(clean(o.issue), fit(280, 12, 600), 2)
      return {
        no,
        issue,
        due: /^\d{4}-\d{2}-\d{2}$/.test(o.due) ? o.due.slice(5).replace('-', '/') + ' 截止' : '',
        stage: short(o.stage, 104, 13, 700) || '待确认',
        owner: short(o.owner, 82, 12, 500) || '—',
        title: short(o.title, 105, 12, 500),
        height: 60 + (no.length - 1) * 20 + (issue.length ? 10 + issue.length * 17 : 0),
      }
    })
    rows.sort((a, b) => Number(!!b.issue.length) - Number(!!a.issue.length))
    return {
      ...type,
      rows,
      count: rows.length,
      added: records.filter((o) => o.publishedDay === today).length,
    }
  })
  const abnormal = groups.reduce((n, group) => n + group.rows.filter((r) => r.issue.length).length, 0)
  const pages = []
  let page
  for (const { rows, ...group } of groups) {
    let section
    for (const row of rows.length ? rows : [null]) {
      const height = row?.height ?? 47
      if (!page || page.height + height + (section ? 0 : 38) > maxHeight) {
        page = { sections: [], height: top + bottom }
        pages.push(page)
        section = undefined
      }
      if (!section) {
        section = { ...group, rows: [] }
        page.sections.push(section)
        page.height += 38
      }
      if (row) section.rows.push(row)
      page.height += height
    }
  }
  return { today, groups, abnormal, pages }
}

function draw(canvas, report, page, index) {
  canvas.width = width * scale
  canvas.height = page.height * scale
  canvas.setAttribute('role', 'img')
  canvas.setAttribute(
    'aria-label',
    `每日简报 ${report.today}，第 ${index + 1} 页，共 ${report.pages.length} 页`,
  )
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  ctx.textBaseline = 'middle'
  const text = (value, x, y, size, color, weight = 500, align = 'left', max = width) => {
    ctx.fillStyle = color
    ctx.font = font(size, weight)
    ctx.textAlign = align
    ctx.fillText(String(value), x, y, max)
  }
  const box = (x, y, w, h, color, radius = 0) => {
    ctx.fillStyle = color
    ctx.beginPath()
    if (radius && ctx.roundRect) ctx.roundRect(x, y, w, h, radius)
    else ctx.rect(x, y, w, h)
    ctx.fill()
  }
  box(0, 0, width, page.height, '#f1f5fb')
  box(0, 0, width, 107, navy)
  for (let i = 0; i < 3; i++) box(19, 20 + i * 7, 18 - 4 * i, 4, '#93b4ff', 2)
  text('序单', 44, 29, 15, '#fff', 700)
  box(87, 22, 1, 14, '#6d7f9b')
  text('每日简报', 100, 29, 17, '#fff', 700)
  text(report.today.replaceAll('-', '.'), 341, 29, 13, '#d4e0ff', 600, 'right')
  box(14, 58, 332, 100, '#fff', 12)
  report.groups.forEach(({ label, count, added, color }, i) => {
    const x = 30 + i * 111
    text(label + '单量', x, 78, 12, muted)
    text(count, x, 107, 27, color, 750, 'left', 90)
    text('今日 +' + added, x, 136, 12, color, 600, 'left', 90)
    box(x + 94, 76, 1, 64, line)
  })
  text('异常订单', 252, 78, 12, muted)
  text(report.abnormal, 252, 107, 27, report.abnormal ? orange : navy, 750, 'left', 80)
  text(report.abnormal ? '优先跟进' : '暂无异常', 252, 136, 12, muted)

  let y = top
  for (const section of page.sections) {
    box(18, y + 10, 4, 17, section.color, 2)
    text(section.label, 31, y + 19, 15, navy, 700)
    text('共 ' + section.count + ' 单', 340, y + 19, 12, muted, 500, 'right')
    y += 38
    if (!section.rows.length) {
      box(14, y, 332, 47, '#fff', 10)
      text('暂无已发布订单', 180, y + 23, 13, muted, 500, 'center')
      y += 47
    }
    for (const row of section.rows) {
      box(14, y, 332, row.height - 4, '#fff', 10)
      row.no.forEach((value, i) => text(value, 28, y + 18 + i * 20, 15, navy, 700))
      text(row.due, 332, y + 18, 12, muted, 500, 'right')
      const status = y + 20 * row.no.length + 19
      text(row.stage, 28, status, 13, section.color, 700)
      text(row.owner, 139, status, 12, navy)
      text(row.title, 332, status, 12, muted, 500, 'right')
      if (row.issue.length) {
        box(25, status + 13, 310, row.issue.length * 17 + 7, '#fff1e5', 6)
        box(33, status + 22, 6, 6, orange, 3)
        row.issue.forEach((value, i) => text(value, 46, status + 25 + i * 17, 12, orange, 600))
      }
      y += row.height
    }
  }
  text('可见已发布订单 · 增量为当日新发布', 18, y + 24, 11, muted)
  text(`${index + 1} / ${report.pages.length}`, 342, y + 24, 12, muted, 600, 'right')
  return canvas
}

export function makeBrief(input) {
  const ctx = document.createElement('canvas').getContext('2d')
  const report = layoutBrief(input, (value, size, weight) => {
    ctx.font = font(size, weight)
    return ctx.measureText(value).width
  })
  return report.pages.map((page, index) => draw(document.createElement('canvas'), report, page, index))
}
