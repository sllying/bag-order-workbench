import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { readFileSync } from 'node:fs'
import { hashPassword } from '../src/auth.js'

async function password() {
  if (!process.stdin.isTTY) return readFileSync(0, 'utf8').replace(/\r?\n$/, '')
  const muted = new Writable({
    write(_data, _encoding, done) {
      done()
    },
  })
  const reader = createInterface({ input: process.stdin, output: muted, terminal: true })
  try {
    process.stderr.write('输入口令（不回显）\n')
    const first = await reader.question('')
    process.stderr.write('再次输入口令\n')
    if (first !== (await reader.question(''))) throw new Error('两次输入不同')
    return first
  } finally {
    reader.close()
  }
}

try {
  console.log(await hashPassword(await password()))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
