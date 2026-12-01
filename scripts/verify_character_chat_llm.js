/* 大模型角色对谈回归：配置探活 / 流式逐字 / 真实影评 grounding / 多轮上下文 / 引用溯源 / 0 错误 */
const puppeteer = require('puppeteer-core')
const path = require('path')
const fs = require('fs')

const CHROME = 'C://Program Files\\Google\\Chrome\\Application\\chrome.exe'
const OUT = path.join(__dirname, '..', '.workbuddy', 'screenshots', 'chat')
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`)
}

;(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    defaultViewport: { width: 1600, height: 1000 },
  })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })

  await page.goto('http://localhost:8080/screen', { waitUntil: 'networkidle2', timeout: 90000 })
  await sleep(2500)
  await page.click('.book-cover__scene')
  await sleep(1600)
  await page.click('.book__talk-entry')
  await sleep(1200)

  const note = await page.$eval('.chat__note', (e) => e.textContent)
  const badge = await page.$('.chat__mode')
  check('大模型已接入', note.includes('已接入大模型') && !!badge, note)

  await page.waitForFunction(() => {
    const t = document.querySelector('.chat__loading')?.textContent || ''
    return !t.includes('正在翻找')
  }, { timeout: 30000 }).catch(() => {})

  // 第一轮：逐字出现
  await page.click('.chat__quick button')
  await page.waitForFunction(() => {
    const b = document.querySelector('.chat__msg--role .chat__bubble')
    return b && b.textContent.length > 10
  }, { timeout: 60000 }).catch(() => {})
  await page.waitForFunction(() => document.querySelectorAll('.chat__quote').length >= 1,
    { timeout: 15000 }).catch(() => {}) // 溯源在流结束后的 finally 里挂，稍晚一帧
  const r1 = await page.evaluate(() => ({
    text: document.querySelector('.chat__msg--role .chat__bubble')?.textContent || '',
    quotes: [...document.querySelectorAll('.chat__quote')].map((q) => q.textContent.slice(0, 60)),
  }))
  check('首轮生成回复', r1.text.length > 10, r1.text.slice(0, 60))
  check('真实影评引用溯源', r1.quotes.length >= 1, r1.quotes[0] || '')

  await page.waitForFunction(() => !document.querySelector('.chat__caret'), { timeout: 90000 }).catch(() => {})

  // 第二轮：多轮上下文
  await page.type('.chat__form input', '为什么观众吵起来了？')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => {
    const bs = document.querySelectorAll('.chat__msg--role .chat__bubble')
    return bs.length >= 2 && bs[1].textContent.length > 10 && !document.querySelector('.chat__caret')
  }, { timeout: 90000 }).catch(() => {})
  const rounds = await page.evaluate(() =>
    [...document.querySelectorAll('.chat__msg--role .chat__bubble')].map((x) => x.textContent))
  check('多轮对话接得住', rounds.length >= 2 && rounds[1].length > 10,
    rounds[1]?.slice(0, 60) || '')

  await page.screenshot({ path: path.join(OUT, 'llm-chat.png') })

  await page.keyboard.press('Escape')
  await sleep(400)
  const book = await page.evaluate(() => ({
    pages: document.querySelectorAll('.stf__item').length,
    spine: document.querySelectorAll('.book__spine').length,
  }))
  check('书页未受影响', book.pages === 20 && book.spine === 1,
    `pages=${book.pages} spine=${book.spine}`)
  check('0 控制台错误', errors.length === 0, errors.slice(0, 2).join(' | '))

  await browser.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  process.exit(failed.length ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
