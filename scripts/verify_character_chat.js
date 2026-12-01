/* 角色对谈抽屉回归：唯一入口 / 打开 / 选片 / 三种角色 / 真实影评溯源 / Esc 关闭 / 0 控制台错误 */
const puppeteer = require('puppeteer-core')
const path = require('path')

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const URL = 'http://localhost:8080/screen'
const OUT = path.join(__dirname, '..', '.workbuddy', 'screenshots', 'chat')
const fs = require('fs')
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`)
}

;(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    defaultViewport: { width: 1600, height: 1000 },
  })
  const page = await browser.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))

  await page.goto(URL, { waitUntil: 'networkidle2', timeout: 90000 })
  await sleep(2500)
  await page.click('.book-cover__scene')
  await sleep(1800)

  // 1. 唯一入口
  const entries = await page.$$eval('.book__talk-entry', (els) => els.length)
  check('报头单一入口', entries === 1, `found=${entries}`)

  // 2. 打开抽屉
  await page.click('.book__talk-entry')
  await sleep(500)
  const opened = await page.$eval('.chat__panel', (el) => !!el)
  check('抽屉打开', opened)

  // 3. 选片（分歧榜第一部默认选中）+ 语料加载
  // 发送按钮在输入框为空时是禁用的（防空提交），所以等「正在翻找…」消失来判断语料就绪
  await page.waitForFunction(() => {
    const t = document.querySelector('.chat__loading')?.textContent || ''
    return !t.includes('正在翻找')
  }, { timeout: 30000 }).catch(() => {})
  const state = await page.evaluate(() => ({
    filmCount: document.querySelectorAll('.chat__film').length,
    selectedFilm: document.querySelector('.chat__film.is-on b')?.textContent || null,
    roleCount: document.querySelectorAll('.chat__role').length,
    loading: document.querySelector('.chat__loading')?.textContent || '',
  }))
  check('选片列表加载', state.filmCount >= 3, `films=${state.filmCount} first=${state.selectedFilm}`)
  check('三种角色', state.roleCount === 3, `roles=${state.roleCount}`)
  check('真实语料就绪', !state.loading.includes('正在翻找') && !state.loading.includes('暂时没有'),
    state.loading || 'no loading state')

  // 4. 快捷问题 → 真实影评溯源
  await page.click('.chat__quick button')
  await sleep(600)
  const talk = await page.evaluate(() => ({
    userMsg: document.querySelector('.chat__msg--user .chat__bubble')?.textContent || null,
    quotes: [...document.querySelectorAll('.chat__quote')].map((q) => q.textContent.trim().slice(0, 100)),
    sources: [...document.querySelectorAll('.chat__quote small')].map((q) => q.textContent.trim()),
  }))
  check('提问进入对话', !!talk.userMsg, talk.userMsg || '')
  check('引用真实影评', talk.quotes.length >= 1, talk.quotes[0] || '')
  check('逐句溯源', talk.sources.length >= 1 && /来源/.test(talk.sources[0]), talk.sources[0] || '')

  // 5. 切换角色 + 换片
  await page.click('.chat__role:nth-child(2)')
  await sleep(200)
  await page.click('.chat__film:nth-child(2)')
  await page.waitForFunction(() => {
    const t = document.querySelector('.chat__loading')?.textContent || ''
    return !t.includes('正在翻找')
  }, { timeout: 30000 }).catch(() => {})
  await page.click('.chat__quick button:nth-child(3)')
  await sleep(500)
  const afterSwitch = await page.evaluate(() => ({
    selected: document.querySelector('.chat__role.is-on b')?.textContent || null,
    film: document.querySelector('.chat__film.is-on b')?.textContent || null,
    msgs: document.querySelectorAll('.chat__msg--user').length,
  }))
  const zhQuote = await page.evaluate(() =>
    [...document.querySelectorAll('.chat__quote')].map((q) => q.textContent).join(' '))
  check('角色切换', afterSwitch.selected === '影评人', `role=${afterSwitch.selected}`)
  check('换片可继续对谈', afterSwitch.msgs >= 1, `film=${afterSwitch.film} msgs=${afterSwitch.msgs}`)
  check('有中文短评时优先中文', /[一-鿿]{10,}/.test(zhQuote), zhQuote.slice(0, 40))

  await page.screenshot({ path: path.join(OUT, 'chat-open.png') })

  // 6. Esc 关闭 + 书页未受影响
  await page.keyboard.press('Escape')
  await sleep(500)
  const closed = await page.$('.chat__panel')
  check('Esc 关闭', !closed)
  const bookIntact = await page.evaluate(() => ({
    pages: document.querySelectorAll('.stf__item').length,
    spine: document.querySelectorAll('.book__spine').length,
  }))
  check('书页未受影响', bookIntact.pages === 20 && bookIntact.spine === 1,
    `pages=${bookIntact.pages} spine=${bookIntact.spine}`)
  check('0 控制台错误', errors.length === 0, errors.slice(0, 2).join(' | '))

  await browser.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  process.exit(failed.length ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
