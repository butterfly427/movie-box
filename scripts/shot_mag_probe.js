// 逐章实拍（深链方式，每章独立截图）
const puppeteer = require('puppeteer-core')
const path = require('path')
const fs = require('fs')
const OUT = 'C:\\Users\\16280\\Desktop\\movie-recommendation-system-main\\.workbuddy\\screenshots\\mag2'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
fs.mkdirSync(OUT, { recursive: true })

;(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu'],
    defaultViewport: { width: 1600, height: 1000 },
  })
  const page = await browser.newPage()
  for (const key of ['box', 'rank', 'flow', 'diverge', 'director', 'regions', 'roi', 'voices']) {
    await page.goto(`http://localhost:8080/screen?article=${key}`, { waitUntil: 'networkidle2', timeout: 90000 })
    await sleep(3800)
    await page.screenshot({ path: path.join(OUT, `${key}.png`) })
  }
  await browser.close()
})()
