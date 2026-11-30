// 影评洞察杂志页回归：封面跨页 / KPI / 6 小图 / 翻页 / 文章 / 控制台错误
// 用本机 Chrome（playwright chromium 在 CDN 会卡死），puppeteer-core 从 frontend/node_modules 取。
const puppeteer = require('puppeteer-core')

const BASE = process.env.BASE || 'http://127.0.0.1:4173'
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const OUT = process.env.OUT || 'C:/Users/16280/Desktop/movie-recommendation-system-main/.workbuddy/refshots'

let pass = 0
let fail = 0
function check(name, ok, extra = '') {
  if (ok) { pass++; console.log(`  ✓ ${name}${extra ? ' — ' + extra : ''}`) }
  else { fail++; console.log(`  ✗ ${name}${extra ? ' — ' + extra : ''}`) }
}

;(async () => {
  const fs = require('fs')
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--window-size=1600,1000'],
    defaultViewport: { width: 1600, height: 1000 },
  })
  const page = await browser.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message))

  // 后端未起时 /api 会 404/失败——这些不算页面错误，过滤掉
  const isApiNoise = (t) => /Failed to load resource|net::ERR_CONNECTION_REFUSED|\/api\/v1\//i.test(t)

  console.log('\n=== 1. 封面跨页 ===')
  await page.goto(`${BASE}/screen`, { waitUntil: 'networkidle2', timeout: 60000 })
  await new Promise((r) => setTimeout(r, 1200))
  await page.screenshot({ path: `${OUT}/magazine-cover.png` })

  const cover = await page.evaluate(() => {
    const q = (s) => document.querySelector(s)
    const n = (s) => document.querySelectorAll(s).length
    return {
      spread: !!q('.mag-spread'),
      left: !!q('.mag-page-left'),
      right: !!q('.mag-page-right'),
      title: q('.cover-title')?.textContent?.trim() || '',
      explore: n('.explore-cell'),
      kpis: n('.kpi'),
      cards: n('.glance-card'),
      filmstrip: n('.filmstrip__frame'),
      miniSvgs: n('.mini-bar svg, .mini-line svg'),
      stream: n('.mag__chip') > 0,
    }
  })
  check('双页跨页存在', cover.spread && cover.left && cover.right)
  check('封面标题 Cinema Data Review', /Cinema/.test(cover.title) && /Review/.test(cover.title))
  check('8 宫格分析入口', cover.explore === 8, `实测 ${cover.explore}`)
  check('4 个 KPI 数字条', cover.kpis === 4, `实测 ${cover.kpis}`)
  check('6 张小图表卡', cover.cards === 6, `实测 ${cover.cards}`)
  check('胶片条已渲染', cover.filmstrip >= 4, `实测 ${cover.filmstrip}`)
  check('迷你 SVG 图表挂载', cover.miniSvgs >= 3, `实测 ${cover.miniSvgs}`)

  console.log('\n=== 2. 翻页交互 ===')
  const cells = await page.$$('.explore-cell')
  await cells[0].click()
  await new Promise((r) => setTimeout(r, 900))
  const page1 = await page.evaluate(() => ({
    article: !!document.querySelector('.mag-article'),
    box: !!document.querySelector('.box-stage'),
    nav: !!document.querySelector('.mag-article__nav'),
  }))
  check('点入口翻进文章', page1.article && page1.box, JSON.stringify(page1))
  check('文章导航存在', page1.nav)
  await page.screenshot({ path: `${OUT}/magazine-article-box.png` })

  // 回目录
  const back = await page.$('.mag-navlink')
  await back.click()
  await new Promise((r) => setTimeout(r, 700))
  const backOk = await page.evaluate(() => !!document.querySelector('.mag-spread'))
  check('返回目录成功', backOk)

  console.log('\n=== 3. 深链直达 ===')
  await page.goto(`${BASE}/screen?article=diverge`, { waitUntil: 'networkidle2', timeout: 60000 })
  await new Promise((r) => setTimeout(r, 900))
  const deep = await page.evaluate(() => ({
    article: !!document.querySelector('.mag-article'),
    diverge: !!document.querySelector('.diverge-room'),
  }))
  check('?article=diverge 直达', deep.article && deep.diverge, JSON.stringify(deep))
  await page.screenshot({ path: `${OUT}/magazine-article-diverge.png` })

  console.log('\n=== 4. 控制台错误 ===')
  const realErrors = errors.filter((e) => !isApiNoise(e))
  check('无页面级错误', realErrors.length === 0, realErrors.slice(0, 3).join(' | ') || '0 条')

  console.log(`\n=== 结果：${pass} 通过 / ${fail} 失败 ===`)
  await browser.close()
  process.exit(fail ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(2) })
