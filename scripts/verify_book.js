/**
 * 验证「一本书」效果：封面翻开动画 + 目录跨页 + 8 篇文章全部可打开。
 * 用本机 Chrome（puppeteer-core），走 8080 dev + 8000 离线桥接。
 */
const puppeteer = require('puppeteer-core')
const fs = require('fs')

const BASE = 'http://127.0.0.1:8080'
const OUT = 'C:/Users/16280/Desktop/movie-recommendation-system-main/.workbuddy/refshots'
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'

const pass = []
const fail = []
function check(name, ok, detail = '') {
  (ok ? pass : fail).push(name + (detail ? ' :: ' + detail : ''))
}

;(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--window-size=1600,1000'],
    defaultViewport: { width: 1600, height: 1000 },
  })
  const page = await browser.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 140)) })
  page.on('pageerror', (e) => errors.push('PAGE:' + e.message.slice(0, 140)))
  page.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url().slice(0, 100)) })

  // ---------- 1. 书封面（合上状态）----------
  await page.goto(BASE + '/screen', { waitUntil: 'networkidle2', timeout: 60000 })
  await new Promise((r) => setTimeout(r, 800))
  const cover = await page.evaluate(() => {
    const el = document.querySelector('.book-cover')
    const title = document.querySelector('.book-cover__title')
    return { visible: !!el, title: title?.innerText || '' }
  })
  check('书封面可见', cover.visible)
  check('书名烫金标题', cover.title.includes('电影盒子') && cover.title.includes('数据年鉴'), cover.title.replace(/\n/g, ' '))
  await page.screenshot({ path: OUT + '/book-01-cover.png' })

  // ---------- 2. 点击翻开 ----------
  await page.click('.book-cover__scene')
  // 翻开 0.8s + leave 延迟 0.35s + 淡出 0.4s ≈ 1.55s，留足余量
  await new Promise((r) => setTimeout(r, 2200))
  const afterOpen = await page.evaluate(() => ({
    coverGone: !document.querySelector('.book-cover'),
    spread: !!document.querySelector('.mag-spread'),
    footers: document.querySelectorAll('.mag-page-footer').length,
    kpis: [...document.querySelectorAll('.kpi__value')].map((e) => e.textContent.trim()),
  }))
  check('封面点击后消失', afterOpen.coverGone)
  check('目录跨页出现', afterOpen.spread)
  check('左右页页码', afterOpen.footers === 2, 'got ' + afterOpen.footers)
  check('KPI 真数字', afterOpen.kpis.length === 4 && afterOpen.kpis[2] === '52,223', afterOpen.kpis.join('/'))
  await page.screenshot({ path: OUT + '/book-02-directory.png' })

  // ---------- 3. 8 宫格入口 ----------
  const cells = await page.$$eval('.explore-cell', (els) => els.map((e) => e.innerText.replace(/\n/g, ' ')))
  check('8 宫格入口', cells.length === 8, 'got ' + cells.length)

  // ---------- 4. 逐篇打开 ----------
  const articles = [
    ['box', '票房分析', 'box-stage'],
    ['rank', '口碑排名', 'rank-room'],
    ['flow', '年代流向', 'flow-room'],
    ['diverge', '口碑分歧', 'diverge-room'],
    ['director', '导演口碑', 'director-room'],
    ['regions', '地区市场', 'regions-room'],
    ['roi', '投资回报', 'roi-room'],
    ['nowplaying', '豆瓣热映', 'nowplaying-room'],
  ]
  for (const [key, zh, rootCls] of articles) {
    await page.goto(`${BASE}/screen?article=${key}`, { waitUntil: 'networkidle2', timeout: 60000 })
    await new Promise((r) => setTimeout(r, 1100))
    const d = await page.evaluate((cls) => {
      const art = document.querySelector('.mag-article')
      return {
        h: art?.scrollHeight || 0,
        root: !!document.querySelector('.' + cls),
        loading: [...document.querySelectorAll('*')].filter((x) => x.children.length === 0 && x.textContent.includes('加载中')).length,
        crumb: document.querySelector('.mag-article__crumb')?.innerText || '',
      }
    }, rootCls)
    check(`${zh} 文章渲染`, d.root && d.h > 800, `h=${d.h} root=${d.root}`)
    check(`${zh} 无加载中`, d.loading === 0, 'loading=' + d.loading)
    if (key === 'director' || key === 'roi' || key === 'nowplaying') {
      await page.screenshot({ path: OUT + `/book-article-${key}.png` })
    }
  }

  // ---------- 5. 翻页：文章内「下一篇」 ----------
  await page.goto(BASE + '/screen?article=box', { waitUntil: 'networkidle2', timeout: 60000 })
  await new Promise((r) => setTimeout(r, 1000))
  const nextBtns = await page.$$('.mag-navlink')
  if (nextBtns.length >= 2) {
    await nextBtns[1].click()
    await new Promise((r) => setTimeout(r, 900))
    const crumb = await page.$eval('.mag-article__crumb', (e) => e.innerText)
    check('下一篇翻页', crumb.includes('口碑排名'), crumb)
  } else {
    check('下一篇翻页', false, 'navlink count=' + nextBtns.length)
  }

  // ---------- 6. 控制台/网络错误 ----------
  const uniq = [...new Set(errors)]
  check('0 错误请求', uniq.length === 0, uniq.slice(0, 4).join(' | '))

  console.log('\n===== PASS (' + pass.length + ') =====')
  pass.forEach((p) => console.log('  ✓ ' + p))
  console.log('\n===== FAIL (' + fail.length + ') =====')
  fail.forEach((f) => console.log('  ✗ ' + f))
  console.log('\nRESULT ' + pass.length + '/' + (pass.length + fail.length))

  await browser.close()
  process.exit(fail.length ? 1 : 0)
})().catch((e) => { console.error('FATAL', e); process.exit(2) })
