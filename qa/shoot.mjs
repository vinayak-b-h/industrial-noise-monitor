import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const BASE = 'http://localhost:4180/?demo'
const OUT = 'C:/Users/Sudhanva/AppData/Local/Temp/opencode/qa/shots'
mkdirSync(OUT, { recursive: true })

const pages = [
  ['command', '#/command'],
  ['network', '#/network'],
  ['source', '#/source'],
  ['exposure', '#/exposure'],
  ['lab', '#/lab'],
  ['settings', '#/settings'],
]

const browser = await chromium.launch()
const ctx = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 })
const errors = []
ctx.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
ctx.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message))

for (const [name, hash] of pages) {
  await ctx.goto(`${BASE}${hash}`, { waitUntil: 'networkidle' }).catch(() => {})
  await ctx.waitForTimeout(3500)
  await ctx.screenshot({ path: `${OUT}/${name}.png` })
  console.log('shot', name)
}

// interaction: open a sensor detail in the network workspace
await ctx.goto(`${BASE}#/network`, { waitUntil: 'networkidle' }).catch(() => {})
await ctx.waitForTimeout(2500)
await ctx.click('.node-chip:nth-child(2)').catch((e) => console.log('click fail', e.message))
await ctx.waitForTimeout(1500)
await ctx.screenshot({ path: `${OUT}/network-detail.png` })
console.log('shot network-detail')

// light theme (click the sidebar theme toggle)
await ctx.goto(`${BASE}#/command`, { waitUntil: 'networkidle' }).catch(() => {})
await ctx.waitForTimeout(2500)
await ctx.click('.nav-foot .nav-item:nth-child(3)').catch((e) => console.log('theme fail', e.message))
await ctx.waitForTimeout(900)
await ctx.screenshot({ path: `${OUT}/command-light.png` })
console.log('shot command-light')

console.log('CONSOLE ERRORS:', errors.length)
errors.slice(0, 20).forEach((e) => console.log(' -', e))
await browser.close()
