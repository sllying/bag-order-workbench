// Match by style, then use a fixed palette. Order text never enters the SVG.
const styles = [
  [/机能|户外/, 'trail', '#e4efed', '#4c9490', '#266466', '#12383d'],
  [/双肩|背包/, 'pack', '#e7edf5', '#49648c', '#243e66', '#0d1d39'],
  [/云朵|褶皱/, 'cloud', '#efe8df', '#fffdf3', '#f1dec0', '#b08d69'],
  [/旅行|健身袋/, 'duffel', '#eeefe6', '#99a17a', '#67714d', '#373d2e'],
  [/半月|腋下/, 'crescent', '#f7e9ef', '#e7a5aa', '#bb6c7d', '#763849'],
  [/水桶/, 'bucket', '#f5ebe1', '#e6bb85', '#bc7849', '#753e27'],
  [/购物|折叠/, 'shop', '#fff2d6', '#ffd777', '#edaa32', '#b1611d'],
  [/信使|邮差/, 'satchel', '#f2e7e3', '#b06f59', '#874334', '#50271e'],
  [/挎包|运动|腰包/, 'sport', '#e5eafa', '#7897ff', '#4163d2', '#1d3276'],
  [/抽绳|收纳/, 'pouch', '#efecf9', '#c4b8ec', '#8e81b7', '#574f86'],
  [/帆布/, 'canvas', '#e5eeee', '#fffced', '#e9d9b8', '#b2a183'],
  [/托特|通勤/, 'tote', '#f4e9de', '#cf8c5c', '#a85b32', '#64321d'],
  [/.*/, 'tote', '#eaeef0', '#8ca1ab', '#4e6a78', '#233846'],
]

let count = 0
export function bag(title) {
  const [, style, paper, light, tone, dark] = styles.find(([pattern]) => pattern.test(String(title)))
  const id = 'bag-surface-' + ++count
  const face = 'url(#' + id + ')'
  const gold = '#e6b365',
    white = '#fff',
    ink = '#27374a'
  const paths = []
  const fill = (d, color = face, opacity = 1) =>
    paths.push(`<path d="${d}" fill="${color}" opacity="${opacity}"/>`)
  const line = (d, color = dark, width = 1, opacity = 1, dash = 'none') =>
    paths.push(
      `<path d="${d}" stroke="${color}" stroke-width="${width}" opacity="${opacity}" stroke-dasharray="${dash}"/>`,
    )
  const seam = (d) => line(d, white, 0.65, 0.56, '1.2 1.7')
  const rivet = (x, y) => paths.push(`<circle cx="${x}" cy="${y}" r="1.25" fill="${gold}"/>`)
  function strap(d, width = 3.5, color = tone, trim = dark) {
    line(d, trim, width + 1)
    line(d, color, width)
    line(d, white, 0.8, 0.36)
  }
  function zip(d, x, y) {
    line(d, dark, 2.7)
    line(d, '#f4dfb7', 1, 0.9, '.5 1.2')
    line(`M${x} ${y}l-1 5`, dark, 2.5)
    line(`M${x} ${y}l-1 4`, gold, 1.5)
  }

  switch (style) {
    case 'pack':
    case 'trail': {
      const trail = style === 'trail'
      strap('M26 14Q26 4 33 7Q38 7 38 14', 2)
      fill('M15 28Q10 19 18 14L24 13H43Q54 13 52 27L50 49L13 47Z', dark)
      fill('M13 44L14 27Q14 11 31 10Q49 9 50 26L52 47Q54 57 43 57H21Q11 57 13 44Z')
      fill('M35 11Q46 18 44 31L45 51Q45 57 40 57H47Q54 57 52 46L50 26Q49 13 35 11', dark, 0.52)
      line('M17 33Q14 13 31 13Q45 13 45 32', dark, 1.7)
      seam('M19 30Q17 15 31 15Q43 15 43 32')
      fill('M12 35L18 37V53Q11 55 11 50ZM46 37L53 35L54 50Q54 54 46 53Z', tone)
      line('M12 36L17 37M47 37L53 36', dark, 2)
      fill('M17 40Q17 34 24 34H39Q47 34 47 41V52Q46 56 41 56H21Q16 56 17 51Z', dark)
      fill('M17 39Q17 33 23 33H38Q45 33 45 39V50Q45 54 40 54H22Q17 54 17 50Z')
      zip('M19 39Q30 37 43 39', 39, 39)
      seam('M19 43V49Q19 52 23 52H39Q43 52 43 49V43')
      if (trail) {
        fill('M14 19Q15 11 21 11H43Q49 12 50 20L47 26L17 26Z')
        line('M17 25H47', dark, 2)
        line('M22 18V32M41 18V32', ink, 4)
        line('M21 27H23M40 27H42', gold, 2.6)
        line('M22 41L39 49H22L39 41', '#c9e564', 1.5)
      } else {
        fill('M26 22H36V27H26Z', '#d99956')
        line('M28 24.5H34', dark, 1.2)
        line('M44 23L45 27', gold, 1.4)
      }
      break
    }
    case 'cloud':
      strap('M17 32C17 6 46 4 47 32', 6)
      line('M16 27C18 6 44 6 47 27', white, 2, 0.86)
      fill('M9 35Q8 24 18 24H46Q55 24 55 35L55 45H9Z', dark)
      fill(
        'M8 36Q8 29 15 27Q18 22 23 25Q29 22 33 25Q39 22 44 25Q51 23 54 31C62 38 58 51 51 52Q47 56 39 54Q31 57 24 54Q17 56 13 52Q4 49 8 36Z',
      )
      fill(
        'M19 26Q14 32 17 44Q18 33 24 25M31 25L33 41L35 25M45 25Q52 32 47 44Q48 33 41 25M21 54L23 43L25 54M38 54L40 42L43 54',
        dark,
        0.38,
      )
      line('M12 39Q11 31 17 29M24 33L27 27M38 27L40 35M50 30Q56 37 53 44', white, 2.2, 0.8)
      line('M10 44Q14 53 26 51Q35 55 46 51Q54 51 56 44', dark, 1, 0.5)
      line('M28 30H36', gold, 2.7)
      break
    case 'duffel':
      strap('M24 29C24 10 42 10 42 29', 3)
      fill('M8 33Q9 23 18 23H46Q55 23 56 33L59 47Q60 54 52 54H12Q5 54 6 47Z')
      fill('M44 24Q52 26 51 41L51 53H55Q61 52 59 45L56 32Q55 24 44 24Z', dark, 0.7)
      fill('M7 47Q24 50 58 47L59 51Q57 54 52 54H12Q6 54 7 47Z', dark)
      seam('M9 50Q30 52 57 50')
      zip('M16 26H47', 44, 26)
      strap('M20 50V26C20 8 39 8 39 26V50', 3, dark)
      fill('M23 35H36V47H23Z', tone)
      line('M23 35H36', dark, 1.6)
      fill('M26 38H33V42H26Z', '#c7ae79')
      line('M8 34V30M55 32V28', gold, 2)
      break
    case 'crescent':
      strap('M10 34C17 -4 48 -1 54 33', 3)
      fill('M8 26Q31 39 56 26Q58 54 32 55Q7 54 8 26', dark)
      fill('M7 25Q32 37 56 25Q53 51 31 52Q10 52 7 25')
      zip('M10 27Q32 38 53 27', 45, 30)
      seam('M11 33Q15 49 31 49Q46 49 51 34')
      fill('M28 40L32 37L36 40L32 43Z', gold)
      rivet(9, 26)
      rivet(55, 26)
      break
    case 'bucket':
      strap('M16 33C16 1 49 0 49 33', 3)
      fill('M12 24Q31 18 52 24L48 52Q30 61 16 52Z', dark)
      fill('M12 24Q17 29 24 25Q31 29 39 25Q44 29 52 24L48 52Q32 58 16 52Z')
      fill('M14 25Q23 33 21 53L16 52ZM47 27L43 54L48 52L52 24Z', dark, 0.4)
      line('M16 31Q31 36 48 31', dark, 2)
      for (const x of [17, 26, 38, 47]) rivet(x, x === 17 || x === 47 ? 31 : 33)
      strap('M24 46L32 33L38 44', 1.4)
      line('M30 35H34', gold, 3.5)
      seam('M17 50Q32 55 47 50')
      break
    case 'satchel':
      strap('M10 35Q11 11 28 11Q46 10 54 32', 3)
      strap('M23 23Q23 17 27 17H37Q41 17 41 23', 3)
      fill('M9 25Q9 21 14 21H51Q56 21 56 26V51Q56 55 51 55H13Q9 55 9 51Z', dark)
      fill('M10 27H52V51Q52 53 49 53H13Q10 53 10 50Z')
      fill('M8 25Q8 21 13 21H50Q54 21 54 25V37Q30 48 8 37Z', dark)
      fill('M8 24Q8 20 13 20H50Q54 20 54 24V35Q31 45 8 35Z')
      seam('M10 24V34Q31 42 52 34V24')
      for (const x of [18, 44]) {
        line(`M${x} 31V45`, dark, 4.5)
        line(`M${x - 2} 38h4v4h-4Z`, gold, 1.4)
      }
      break
    case 'sport':
      strap('M9 42Q3 16 28 9Q48 4 54 25', 3, ink)
      fill('M9 33Q24 21 49 19Q57 18 57 26L55 40Q54 49 30 54L19 55Q12 56 10 48L7 40Z', dark)
      fill('M8 33Q24 20 48 18Q54 17 54 23L51 40Q49 48 28 52Q13 56 10 46L7 39Z')
      zip('M10 34Q30 23 51 22', 46, 23)
      line('M11 40L32 34L38 39L52 32', dark, 1.5)
      line('M18 45L29 42', '#ddfa77', 2.2)
      seam('M15 48Q24 54 47 42')
      break
    case 'pouch':
      line('M16 18C1 22 12 46 16 50M48 18C64 20 52 46 49 52', dark, 1.7)
      fill('M13 10Q20 7 25 10Q35 7 41 10L50 9L46 20Q55 35 52 51Q51 57 41 56H20Q10 56 11 49Q10 34 18 20Z')
      fill('M16 12L25 18L17 43L18 25ZM42 10L38 20L47 37L44 20L48 11M32 17L30 36L37 19', dark, 0.46)
      line('M16 18Q32 22 48 18', dark, 2.5)
      line('M15 18Q32 21 49 18', white, 0.9)
      seam('M15 51Q32 55 49 51')
      fill('M25 35H39V44H25Z', '#f6f1e4')
      line('M29 39H35', dark, 1.5)
      break
    case 'shop':
      fill('M10 9H22V19Q22 25 32 25Q42 25 42 19V9H54L51 24L55 51Q55 56 50 56H14Q9 56 9 51L13 24Z')
      fill('M12 21L19 29L15 51L25 54H11ZM52 18L44 32L49 53L39 56H52L55 51Z', dark, 0.47)
      seam('M20 11V19Q20 27 32 27Q44 27 44 19V11M15 53H49')
      line('M24 38Q32 47 40 38', white, 2.2, 0.88)
      break
    default: {
      const canvas = style === 'canvas'
      const trim = canvas ? ink : dark
      strap('M25 29C24 2 43 2 43 29', 2.7, trim, trim)
      fill('M9 23L18 20H56L51 54L46 56H14Z', dark)
      fill('M8 22H53L48 56H13Z')
      fill('M8 22L17 35L13 56ZM53 22L44 36L48 56Z', dark, 0.37)
      line('M9 23H52', trim, 1.6)
      seam('M10 26H51M15 53H46')
      if (canvas) {
        fill('M12 46H50L48 56H13Z', ink)
        line('M20 28L22 48M41 28L39 48', ink, 4)
      }
      strap('M20 32C18 0 43 0 41 32', 2.6, canvas ? ink : tone, trim)
      rivet(20, 31)
      rivet(41, 31)
      line('M27 37H34', canvas ? ink : gold, 2)
    }
  }
  return `<svg class="bag-art" viewBox="0 0 64 64" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="none" stroke-linecap="round" stroke-linejoin="round">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="95%" y2="65%">
      <stop stop-color="${light}"/><stop offset=".69" stop-color="${tone}"/><stop offset="1" stop-color="${dark}"/>
    </linearGradient></defs>
    <rect width="64" height="64" rx="12" fill="${paper}"/>
    <ellipse cx="33" cy="55" rx="24" ry="3.5" fill="${dark}" opacity=".12"/>
    <ellipse cx="32" cy="55" rx="18" ry="2" fill="${dark}" opacity=".16"/>
    ${paths.join('')}
  </svg>`
}
