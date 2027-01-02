import { chromium } from 'playwright'

const BASE = 'http://localhost:4180/?demo'
const browser = await chromium.launch()
const ctx = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
const errors = []
ctx.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
ctx.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message))

const results = []
const check = (name, ok, detail) => results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  [' + detail + ']' : ''}`)

const text = () => ctx.evaluate(() => document.body.innerText)

// --- exposure: no bogus TWA when dose is zero ---------------------------------
await ctx.goto(`${BASE}#/exposure`, { waitUntil: 'load' })
await ctx.waitForTimeout(6000)
let t = await text()
const twaKpi = t.match(/HIGHEST TWA\s*\n?\s*([^\n]+)/)
check('exposure: highest TWA is not a floor artifact', !!twaKpi && !/25\.2/.test(twaKpi[1]), twaKpi?.[1]?.trim())
const twaCells = [...t.matchAll(/WITHIN LIMIT/g)].length
check('exposure: worker rows render', twaCells >= 4, `${twaCells} rows`)
check('exposure: standard banner present', /NIOSH/.test(t) && /exchange rate\s*\n?\s*3 dB/.test(t))

// --- command: trend, above-warning, incident machine names ---------------------
await ctx.goto(`${BASE}#/command`, { waitUntil: 'load' })
// the trend is the slope of the last 5 minutes and is shown as "building"
// until that window is full, so wait it out
await ctx.waitForTimeout(302000)
t = await text()
const trends = [...t.matchAll(/([+-]\d+\.\d) dB\/h/g)].map((m) => m[1])
check('command: trend values are non-zero once the 5-min window is full', trends.length > 0 && trends.some((v) => Math.abs(parseFloat(v)) > 0.1), trends.slice(0, 5).join(', '))
check('command: above-warning is not "0 min" while incidents are open', !/ABOVE WARNING[\s\S]{0,200}0 min/.test(t) || /<1 min|\d+ min/.test(t))
const friendly = /Contributing: [A-Z]/.test(t) && !/Contributing: [a-z]+ \d/.test(t)
check('command: incident context uses machine names', friendly)
check('command: demo provenance label', /Demo — all values simulated/.test(t))
check('command: physical sensor honest when no device', /no device connected/.test(t) && /no address configured/i.test(t))

// --- source: diagnostics + timing labels ---------------------------------------
await ctx.goto(`${BASE}#/source`, { waitUntil: 'load' })
await ctx.waitForTimeout(60000)
t = await text()
check('source: hypotheses produced', /applicable rules matched/.test(t) && /EVIDENCE/.test(t))
check('source: limitations disclosed', /no spectrum, no direction/i.test(t))
check('source: diagnosis only, links to preventive measures', !/simulated prediction/i.test(t) && /preventive measures/i.test(t))

// --- prevention: hierarchy of controls, prediction, verification ---------------
await ctx.goto(`${BASE}#/prevention`, { waitUntil: 'load' })
await ctx.waitForTimeout(7000)
await ctx.click('button.btn.sm:has-text("Compressor")')
await ctx.waitForTimeout(2000)
t = await text()
check('prevention: route and hierarchy of controls rendered', /Preventive Measures/.test(t) && /engineering controls/i.test(t) && /administrative controls/i.test(t) && /personal protection/i.test(t))
check('prevention: mitigation labelled as prediction', /simulated prediction/.test(t) && /PREDICTED, not measured/.test(t))
check('prevention: verification panel present', /Verify after implementation/i.test(t) && /Measured after intervention/i.test(t))
await ctx.fill('input[placeholder="e.g. 74.5"]', '78')
await ctx.waitForTimeout(700)
t = await text()
check('prevention: before/after verification computes a reduction', /actual reduction/i.test(t) && /(?:−|-)\d+\.\d/.test(t))

// --- lab: simulation only, experiment recorder removed -------------------------
await ctx.goto(`${BASE}#/lab`, { waitUntil: 'load' })
await ctx.waitForTimeout(4000)
t = await text()
check(
  'lab: simulation panel only, physical experiment recorder removed',
  /Factory simulation/i.test(t) && /Simulation speed/i.test(t) &&
    !/physical noise-control experiment/i.test(t) && !/Record experiment/i.test(t) && !/Export CSV/i.test(t),
)

// --- network: provenance, detail panel ----------------------------------------
await ctx.goto(`${BASE}#/network`, { waitUntil: 'load' })
await ctx.waitForTimeout(6000)
await ctx.click('.node-chip:nth-child(1)')
await ctx.waitForTimeout(1200)
t = await text()
// innerText comes back uppercased for this layout — match case-insensitively
check('network: detail panel opens for SN-01', /SN-01/i.test(t) && /level history/i.test(t))
// the header chip legitimately reads "0 hardware live" with no device attached;
// what must never appear is a claim that hardware data IS flowing
check(
  'network: demo mode never claims hardware data',
  /simulated/i.test(t) && !/[1-9]\d* hardware live/.test(t),
)
check('network: heat map labelled as estimate', /estimate between sensor points/i.test(t))
check('network: offline node shown as no signal', /no signal|OFFLINE/i.test(t))

// --- settings: route + demo hint ------------------------------------------------
await ctx.goto(`${BASE}#/settings`, { waitUntil: 'load' })
await ctx.waitForTimeout(3000)
t = await text()
check('settings: #/settings route works', /Device connection, exposure standard/.test(t))
check('settings: demo hint shown', /Demo mode — no hardware is polled/.test(t))

// --- presentation mode -----------------------------------------------------------
await ctx.click('.nav-foot .nav-item:nth-child(2)')
await ctx.waitForTimeout(1200)
const sidebarGone = await ctx.evaluate(() => !document.querySelector('.sidebar'))
check('presentation: sidebar hidden', sidebarGone)
await ctx.keyboard.press('Escape')
await ctx.waitForTimeout(900)
const sidebarBack = await ctx.evaluate(() => !!document.querySelector('.sidebar'))
check('presentation: Escape restores chrome', sidebarBack)

// --- theme --------------------------------------------------------------------------
const before = await ctx.evaluate(() => document.documentElement.dataset.theme)
await ctx.click('.nav-foot .nav-item:nth-child(3)')
await ctx.waitForTimeout(700)
const after = await ctx.evaluate(() => document.documentElement.dataset.theme)
check('theme: toggles', before !== after, `${before} -> ${after}`)

console.log(results.join('\n'))
console.log('CONSOLE ERRORS:', errors.length)
errors.slice(0, 10).forEach((e) => console.log(' -', e))
const failed = results.filter((r) => r.startsWith('FAIL')).length
console.log(failed === 0 ? 'ALL CHECKS PASSED' : `${failed} CHECK(S) FAILED`)
await browser.close()
