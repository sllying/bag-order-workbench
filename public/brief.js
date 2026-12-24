import { scopeLine } from './outputs.js'

// All counts and rows come from the same server-authorized list of published orders.
const width = 360,
  scale = 3,
  top = 170,
  bottom = 52,
  maxHeight = 730

const palettes = {
  light: {
    canvas: '#f6f6f3',
    header: '#21221f',
    card: '#ffffff',
    ink: '#21221f',
    muted: '#686a63',
    line: '#e6e6df',
    sample: '#2563eb',
    bulk: '#25684d',
    orange: '#b62f38',
    orangeBg: '#ffedec',
    headerMuted: '#b9bbb4',
    accentBar: '#60a5fa',
  },
  dark: {
    canvas: '#191a18',
    header: '#111210',
    card: '#242522',
    ink: '#ecece7',
    muted: '#9c9e96',
    line: '#363833',
    sample: '#60a5fa',
    bulk: '#94deb6',
    orange: '#ff9b96',
    orangeBg: '#462827',
    headerMuted: '#9c9e96',
    accentBar: '#60a5fa',
  },
}

const family = '"Inter", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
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
export function layoutBrief({ today, orders, scope, syncedAt }, measure) {
  const fit = (space, size, weight) => (value) => measure(value, size, weight) <= space
  const short = (value, space, size, weight) => lines(clean(value), fit(space, size, weight), 1)[0] || ''
  const types = [
    { kind: 'sample', label: '样品', color: palettes.light.sample },
    { kind: 'bulk', label: '大货', color: palettes.light.bulk },
  ]
  const groups = types.map((type) => {
    const records = orders.filter((o) => o.kind === type.kind &&
      (o.status === 'published' || (!o.status && clean(o.publishedDay))))
    const rows = records.map((o) => {
      const no = lines(clean(o.no) || '—', fit(218, 15, 700))
      const issue = lines([clean(o.issue), clean(o.batchRisk)].filter(Boolean).join('；'), fit(280, 12, 600), 2)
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
      added: records.every(o => o.publishedDay) ? records.filter((o) => o.publishedDay === today).length : null,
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
  return { today, groups, abnormal, pages, caption: scopeLine({ syncedAt }, scope) }
}

function draw(canvas, report, page, index, theme = 'light') {
  const pal = palettes[theme] || palettes.light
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
  box(0, 0, width, page.height, pal.canvas)
  box(0, 0, width, 107, pal.header)
  for (let i = 0; i < 3; i++) box(19, 20 + i * 7, 18 - 4 * i, 3.5, pal.accentBar, 2)
  text('序单', 44, 29, 15, '#f6f6f3', 700)
  box(87, 22, 1, 14, '#52544e')
  text('每日简报', 100, 29, 16, '#f6f6f3', 650)
  text(report.today.replaceAll('-', '.'), 341, 29, 13, pal.headerMuted, 600, 'right')
  box(14, 58, 332, 100, pal.card, 12)
  report.groups.forEach(({ kind, label, count, added }, i) => {
    const color = kind === 'sample' ? pal.sample : pal.bulk
    const x = 30 + i * 111
    text(label + '单量', x, 78, 12, pal.muted)
    text(count, x, 107, 27, color, 700, 'left', 90)
    if (added != null) text('今日 +' + added, x, 136, 12, color, 600, 'left', 90)
    box(x + 94, 76, 1, 64, pal.line)
  })
  text('需关注', 252, 78, 12, pal.muted)
  text(report.abnormal, 252, 107, 27, report.abnormal ? pal.orange : pal.ink, 700, 'left', 80)
  text(report.abnormal ? '优先跟进' : '暂无异常', 252, 136, 12, pal.muted)

  let y = top
  for (const section of page.sections) {
    const secColor = section.kind === 'sample' ? pal.sample : pal.bulk
    box(18, y + 10, 4, 17, secColor, 2)
    text(section.label, 31, y + 19, 15, pal.ink, 680)
    text('共 ' + section.count + ' 单', 340, y + 19, 12, pal.muted, 500, 'right')
    y += 38
    if (!section.rows.length) {
      box(14, y, 332, 47, pal.card, 10)
      text('暂无已发布订单', 180, y + 23, 13, pal.muted, 500, 'center')
      y += 47
    }
    for (const row of section.rows) {
      box(14, y, 332, row.height - 4, pal.card, 10)
      row.no.forEach((value, i) => text(value, 28, y + 18 + i * 20, 15, pal.ink, 680))
      text(row.due, 332, y + 18, 12, pal.muted, 500, 'right')
      const st = y + 20 * row.no.length + 19
      text(row.stage, 28, st, 13, secColor, 650)
      text(row.owner, 139, st, 12, pal.ink)
      text(row.title, 332, st, 12, pal.muted, 500, 'right')
      if (row.issue.length) {
        box(25, st + 13, 310, row.issue.length * 17 + 7, pal.orangeBg, 6)
        box(33, st + 22, 6, 6, pal.orange, 3)
        row.issue.forEach((value, i) => text(value, 46, st + 25 + i * 17, 12, pal.orange, 600))
      }
      y += row.height
    }
  }
  text(report.caption, 18, y + 24, 11, pal.muted, 500, 'left', 260)
  text(`${index + 1} / ${report.pages.length}`, 342, y + 24, 12, pal.muted, 600, 'right')
  return canvas
}

export function makeBrief(input, options = {}) {
  const ctx = document.createElement('canvas').getContext('2d')
  const report = layoutBrief(input, (value, size, weight) => {
    ctx.font = font(size, weight)
    return ctx.measureText(value).width
  })
  return report.pages.map((page, index) =>
    draw(document.createElement('canvas'), report, page, index, options.theme || 'light'),
  )
}
