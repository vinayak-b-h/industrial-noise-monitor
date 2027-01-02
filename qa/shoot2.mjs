import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'

const BASE = 'http://localhost:4180/?demo'
const OUT = 'D:/RVCE/3rd sem/BEST(Bajaj Engineering Skills training)/PBL/redesign_2/qa/shots2'
mkdirSync(OUT, { recursive: true })

const pages = [
  ['p1-command', '#/command'],
  ['p2-network', '#/network'],
  ['p3-source', '#/source'],
  ['p4-prevention', '#/prevention'],
  ['p5-exposure', '#/exposure'],
  ['p6-lab', '#/lab'],
  ['p7-settings', '#/settings'],
]

const browser = await chromium.launch()
const ctx = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
const errors = []
ctx.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
ctx.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message))
const log = []

// give the chart pages more than a minute so the "above warning" counters and
// charts have real values; the Command Centre waits out the full 5-minute
// trend window so its trend column shows numbers instead of "building"
const WAIT = {
  'p1-command': 302000,
  'p2-network': 15000,
  'p3-source': 62000,
  'p4-prevention': 8000,
  'p5-exposure': 62000,
  'p6-lab': 62000,
  'p7-settings': 8000,
}

for (const [name, hash] of pages) {
  // full reload each time so the hash cannot race with the previous page
  await ctx.goto(`${BASE}${hash}`, { waitUntil: 'load' }).catch((e) => log.push(`${name} goto: ${e.message}`))
  await ctx.waitForTimeout(WAIT[name] ?? 4000)
  if (name === 'p4-prevention') {
    await ctx.click('button.btn.sm:has-text("Compressor")').catch((e) => log.push(`${name} zone: ${e.message}`))
    await ctx.waitForTimeout(2000)
  }
  const h1 = await ctx.evaluate(() => document.querySelector('h1')?.textContent ?? 'NO H1')
  const url = await ctx.evaluate(() => location.hash)
  log.push(`${name} -> h1="${h1}" hash="${url}"`)
  await ctx.screenshot({ path: `${OUT}/${name}.png` })
}

// presentation mode (sidebar hidden, chrome reduced)
await ctx.goto(`${BASE}#/network`, { waitUntil: 'load' }).catch(() => {})
await ctx.waitForTimeout(4000)
await ctx.click('.nav-foot .nav-item:nth-child(2)').catch(() => {})
await ctx.waitForTimeout(1500)
await ctx.screenshot({ path: `${OUT}/p8-presentation.png` })
log.push(`p8-presentation -> sidebar=${await ctx.evaluate(() => !!document.querySelector('.sidebar'))}`)
await ctx.keyboard.press('Escape')
await ctx.waitForTimeout(800)

// light theme
await ctx.goto(`${BASE}#/command`, { waitUntil: 'load' }).catch(() => {})
await ctx.waitForTimeout(4000)
await ctx.click('.nav-foot .nav-item:nth-child(3)').catch(() => {})
await ctx.waitForTimeout(900)
await ctx.screenshot({ path: `${OUT}/p9-light.png` })
log.push(`p9-light -> theme=${await ctx.evaluate(() => document.documentElement.dataset.theme)}`)

writeFileSync(`${OUT}/log.txt`, log.join('\n') + '\nERRORS:\n' + errors.join('\n'))
console.log(log.join('\n'))
console.log('CONSOLE ERRORS:', errors.length)
errors.slice(0, 10).forEach((e) => console.log(' -', e))
await browser.close()
