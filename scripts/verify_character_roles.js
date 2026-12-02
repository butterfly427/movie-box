/* 片中人物对话回归：TMDB 真实角色卡 / 流式对话 / 溯源 / 多轮记忆 / 书页不受影响 / 0 错误 */
const puppeteer = require('puppeteer-core')
const path = require('path')
const fs = require('fs')

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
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

  // 深链直接进年鉴（跳过封面开合）
  await page.goto('http://localhost:8080/screen?article=box', { waitUntil: 'networkidle2', timeout: 90000 })
  await sleep(2500)
  await page.click('.book__talk-entry')
  await sleep(1200)

  const note = await page.$eval('.chat__note', (e) => e.textContent)
  check('大模型在线', note.includes('AI 扮演片中人物'), note)

  // 角色列表：等真实 TMDB 角色卡加载
  await page.waitForFunction(() => document.querySelectorAll('.chat__role').length >= 3,
    { timeout: 30000 }).catch(() => {})
  const rolesState = await page.evaluate(() => ({
    count: document.querySelectorAll('.chat__role').length,
    names: [...document.querySelectorAll('.chat__role b')].map((b) => b.textContent),
    actors: [...document.querySelectorAll('.chat__role span')].map((b) => b.textContent),
    selected: document.querySelector('.chat__role.is-on b')?.textContent || null,
    label: [...document.querySelectorAll('.chat__label')]
      .map((e) => e.textContent).find((t) => t.includes('TMDB')) || '',
  }))
  check('片中人物列表真实', rolesState.count >= 3 && rolesState.names.length >= 3,
    `${rolesState.count} 位：${rolesState.names.slice(0, 3).join(' / ')}`)
  check('显示演员名（配对）', rolesState.actors.some((a) => a.includes('饰')),
    rolesState.actors.slice(0, 2).join(' / '))
  check('默认选中首位角色', !!rolesState.selected, rolesState.selected || '')
  check('标明 TMDB 来源', rolesState.label.includes('TMDB'), rolesState.label)

  // 换一位角色：清空对谈，验证角色隔离
  const secondName = rolesState.names[1]
  await page.click('.chat__role:nth-child(2)')
  await sleep(400)
  const afterSwitch = await page.evaluate(() => ({
    selected: document.querySelector('.chat__role.is-on b')?.textContent || null,
    msgs: document.querySelectorAll('.chat__msg--user').length,
    sys: document.querySelector('.chat__msg--system p')?.textContent || '',
  }))
  check('切换角色', afterSwitch.selected === secondName, `${afterSwitch.selected}`)
  check('换角色清空对谈', afterSwitch.msgs === 0, `msgs=${afterSwitch.msgs}`)
  check('系统消息显示当前角色', afterSwitch.sys.includes(secondName), afterSwitch.sys.slice(0, 50))

  // 第一轮：流式对话
  await page.waitForFunction(() => {
    const t = document.querySelector('.chat__loading')?.textContent || ''
    return !t.includes('正在翻找')
  }, { timeout: 30000 }).catch(() => {})
  await page.click('.chat__quick button')
  await page.waitForFunction(() => {
    const b = document.querySelector('.chat__msg--role .chat__bubble')
    return b && b.textContent.length > 8
  }, { timeout: 60000 }).catch(() => {})
  const r1 = await page.evaluate(() => ({
    text: document.querySelector('.chat__msg--role .chat__bubble')?.textContent || '',
    source: document.querySelector('.chat__msg--role .chat__source')?.textContent || '',
  }))
  check('流式生成回复', r1.text.length > 8, r1.text.slice(0, 60))
  check('标注 AI 扮演', r1.source.includes('AI 扮演'), r1.source)

  await page.waitForFunction(() => !document.querySelector('.chat__caret'),
    { timeout: 90000 }).catch(() => {})
  await sleep(600)

  // 溯源：真实短评引用
  const quotes = await page.evaluate(() =>
    [...document.querySelectorAll('.chat__quote')].map((q) => q.textContent.slice(0, 80)))
  check('真实影评溯源', quotes.length >= 1, quotes[0] || '')

  // 第二轮：多轮记忆（模型记得上一轮）
  await page.type('.chat__form input', '还记得我刚才问的是什么吗？')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => {
    const bs = document.querySelectorAll('.chat__msg--role .chat__bubble')
    return bs.length >= 2 && bs[1].textContent.length > 8 && !document.querySelector('.chat__caret')
  }, { timeout: 90000 }).catch(() => {})
  const rounds = await page.evaluate(() =>
    [...document.querySelectorAll('.chat__msg--role .chat__bubble')].map((x) => x.textContent))
  check('多轮对话接得住', rounds.length >= 2 && rounds[1].length > 8,
    rounds[1]?.slice(0, 60) || '')

  await page.screenshot({ path: path.join(OUT, 'film-role-chat.png') })

  // 书页未受影响
  await page.keyboard.press('Escape')
  await sleep(400)
  const book = await page.evaluate(() => ({
    pages: document.querySelectorAll('.stf__item').length,
    spine: document.querySelectorAll('.book__spine').length,
    entry: document.querySelectorAll('.book__talk-entry').length,
  }))
  check('单一入口 + 书页未受影响',
    book.pages === 20 && book.spine === 1 && book.entry === 1,
    `pages=${book.pages} spine=${book.spine} entry=${book.entry}`)
  check('0 控制台错误', errors.length === 0, errors.slice(0, 2).join(' | '))

  await browser.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  process.exit(failed.length ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
