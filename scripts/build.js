import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'

const files = ['package.json', 'package-lock.json', 'LICENSE']
for (const dir of ['public', 'src', 'scripts', 'test']) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (name.endsWith('.js')) execFileSync(process.execPath, ['--check', path])
    if ((dir === 'src' && name.endsWith('.js')) || (dir === 'public' && /\.(?:css|js|html|svg)$/.test(name)))
      files.push(path)
  }
}
for (const required of ['public/index.html', 'src/server.js', 'public/app.js', 'public/style.css']) {
  if (!readFileSync(required, 'utf8').trim()) throw new Error(required)
}
for (const path of files) {
  const target = join('dist', path)
  mkdirSync(dirname(target), { recursive: true })
  copyFileSync(path, target)
}
writeFileSync('dist/manifest.json', JSON.stringify(files, null, 2))
console.log('构建完成 · dist · ' + files.length + ' 个运行文件')
