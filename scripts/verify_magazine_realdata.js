// 用真实 jsonl 快照喂 API，实拍杂志封面数字（证明数字接真数据、非硬编码）
const puppeteer = require('puppeteer-core')
const fs = require('fs')
const path = require('path')

const BASE = process.env.BASE || 'http://127.0.0.1:4173'
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const SNAP = path.resolve(__dirname, '../.workbuddy/refshots/real_data.json')
const OUT = path.resolve(__dirname, '../.workbuddy/refshots')

;(async () => {
  const snapshot = JSON.parse(fs.readFileSync(SNAP, 'utf-8'))
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    args: ['--no-sandbox', '--window-size=1600,1000'],
    defaultViewport: { width: 1600, height: 1000 },
  })
  const page = await browser.newPage()
  await page.setRequestInterception(true)
  page.on('request', (req) => {
    const url = req.url()
    const key = Object.keys(snapshot).find((k) => url.includes(k))
    if (key) return req.respond({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(snapshot[key]),
    })
    if (url.includes('/api/v1/img')) return req.abort()
    req.continue()
  })

  await page.goto(`${BASE}/screen`, { waitUntil: 'networkidle2', timeout: 60000 })
  await new Promise((r) => setTimeout(r, 1800))
  await page.screenshot({ path: `${OUT}/magazine-cover-realdata.png` })

  const result = await page.evaluate(() => {
    const texts = [...document.querySelectorAll('.kpi__value')].map((e) => e.textContent.trim())
    const deltas = [...document.querySelectorAll('.kpi__delta')].map((e) => e.textContent.trim())
    const barCount = (() => {
      const r = document.querySelector('.mini-bar svg')
      return r ? r.querySelectorAll('rect').length : 0
    })()
    const rankRows = document.querySelectorAll('.mini-rank__row').length
    const coverPosters = document.querySelectorAll('.cover-visual__poster').length
    return { texts, deltas, barCount, rankRows, coverPosters }
  })
  console.log('真实数据实拍：')
  console.log('  KPI:', result.texts.join(' | '))
  console.log('  同比/说明:', result.deltas.join(' | '))
  console.log('  柱状条数:', result.barCount, '| 排行行数:', result.rankRows, '| 海报层:', result.coverPosters)

  // 断言：三个核心 KPI 必须是真数字，不是 —
  const ok = result.texts[1] === '492' && result.texts[2] === '52,223' && result.texts[0].includes('91.25')
  console.log(ok ? '  ✓ 封面 KPI = 真实数据（492 部 / 52,223 条 / $91.25B）' : '  ✗ KPI 与真实数据不符')
  await browser.close()
  process.exit(ok ? 0 : 1)
})().catch((e) => { console.error(e); process.exit(2) })
