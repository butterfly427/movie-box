// 翻页书实拍：封面 → 翻开 → 目录 → 逐章翻页，检查渲染与控制台错误
const puppeteer = require('puppeteer-core')
const path = require('path')
const fs = require('fs')
const OUT = 'C:\\Users\\16280\\Desktop\\movie-recommendation-system-main\\.workbuddy\\screenshots\\mag'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

fs.mkdirSync(OUT, { recursive: true })

;(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu'],
    defaultViewport: { width: 1600, height: 1000, deviceScaleFactor: 1 },
  })
  const page = await browser.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)) })
  page.on('pageerror', (e) => errors.push('PAGEERROR: ' + String(e).slice(0, 300)))

  await page.goto('http://localhost:8080/screen', { waitUntil: 'networkidle2', timeout: 90000 })
  await sleep(2500)
  await page.screenshot({ path: path.join(OUT, '01-cover.png') })

  // 翻开
  await page.click('.book-cover__scene')
  await sleep(1800)
  await page.screenshot({ path: path.join(OUT, '02-front-toc.png') })

  // 等数据到位
  await sleep(3500)

  // 逐章翻页实拍；第一次额外抓一张动画中途的纸页折角
  for (let k = 1; k <= 8; k++) {
    await page.keyboard.press('ArrowRight')
    if (k === 1) {
      await sleep(260)
      await page.screenshot({ path: path.join(OUT, '01b-mid-flip.png') })
      await sleep(900)
    } else {
      await sleep(1300)
    }
    await page.screenshot({ path: path.join(OUT, `1${k}-chapter.png`) })
  }

  // 版权页
  await page.keyboard.press('ArrowRight')
  await sleep(1300)
  await page.screenshot({ path: path.join(OUT, '20-colophon.png') })

  // 回翻一页验证回翻
  await page.keyboard.press('ArrowLeft')
  await sleep(1300)
  await page.screenshot({ path: path.join(OUT, '21-back-flip.png') })

  // 深链直达
  await page.goto('http://localhost:8080/screen?article=roi', { waitUntil: 'networkidle2', timeout: 90000 })
  await sleep(3500)
  await page.screenshot({ path: path.join(OUT, '22-deeplink-roi.png') })

  const state = await page.evaluate(() => {
    const host = document.querySelector('.flip-host')?.getBoundingClientRect()
    return {
      pages: document.querySelectorAll('.stf__item').length,
      dots: document.querySelectorAll('.book__dot').length,
      spines: document.querySelectorAll('.book__spine').length,
      hostBottom: host ? Math.round(host.bottom) : null,
      viewportHeight: window.innerHeight,
      title: document.title,
    }
  })
  console.log('STATE', JSON.stringify(state))
  console.log('ERRORS', JSON.stringify(errors.slice(0, 20), null, 1))
  await browser.close()
})()
