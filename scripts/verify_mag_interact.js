// 交互验证：点年份出详情、点导演出作品、目录跳页
const puppeteer = require('puppeteer-core')
const path = require('path')
const fs = require('fs')
const OUT = 'C:\\Users\\16280\\Desktop\\movie-recommendation-system-main\\.workbuddy\\screenshots\\mag3'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
fs.mkdirSync(OUT, { recursive: true })
;(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox'],
    defaultViewport: { width: 1600, height: 1000 },
  })
  const page = await browser.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })

  // 1) 票房章：点柱形年份
  await page.goto('http://localhost:8080/screen?article=box', { waitUntil: 'networkidle2', timeout: 90000 })
  await sleep(4000)
  const clicked = await page.evaluate(() => {
    const canvas = document.querySelector('.byc__chart canvas')
    const r = canvas.getBoundingClientRect()
    return { x: r.left + r.width * 0.92, y: r.top + r.height * 0.7 }
  })
  await page.mouse.click(clicked.x, clicked.y)
  await sleep(800)
  const yearDetail = await page.evaluate(() => {
    const dom = document.querySelector('.byc')
    let comp = dom?.__vueParentComponent
    while (comp && comp.type?.__name !== 'BoxYearChart') comp = comp.parent
    return {
      boxYear: comp ? comp.setupState.ui.boxYear : 'comp-not-found',
      detail: document.querySelector('.byc__detail')?.textContent?.slice(0, 80) || null,
    }
  })
  await page.screenshot({ path: path.join(OUT, 'i1-box-year-click.png') })

  // 2) 导演章：点导演榜第 2 名
  await page.goto('http://localhost:8080/screen?article=director', { waitUntil: 'networkidle2', timeout: 90000 })
  await sleep(4000)
  await page.evaluate(() => {
    const rows = document.querySelectorAll('.dr__row')
    rows[1]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await sleep(800)
  const dirTitle = await page.evaluate(() => document.querySelector('.df__head')?.textContent?.slice(0, 60) || null)
  await page.screenshot({ path: path.join(OUT, 'i2-director-click.png') })

  // 3) 目录跳页：从扉页点「投资回报」
  await page.goto('http://localhost:8080/screen', { waitUntil: 'networkidle2', timeout: 90000 })
  await sleep(2500)
  await page.click('.book-cover__scene')
  await sleep(1500)
  await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.front__toc-row')]
    rows.find((r) => r.textContent.includes('投资回报'))?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await sleep(4200) // 连续翻页 7 次 ≈ 3s+
  const activeDot = await page.evaluate(() => document.querySelector('.book__dot.is-on')?.textContent || null)
  await page.screenshot({ path: path.join(OUT, 'i3-toc-jump-roi.png') })

  console.log(JSON.stringify({ clicked, yearDetail, dirTitle, activeDot, errors: errors.slice(0, 5) }, null, 1))
  await browser.close()
})()
