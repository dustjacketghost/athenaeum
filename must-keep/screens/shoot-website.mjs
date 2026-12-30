// node shoot-website.mjs <address> <out folder> <ids.json>
// Signs in as website.py's made-up reader and takes the screens in website.json.
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'

const { chromium } = createRequire(import.meta.url)('playwright')
const [address, out, idsFile] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const ids = JSON.parse(readFileSync(idsFile))
const screens = JSON.parse(readFileSync(new URL('website.json', import.meta.url)))
const SIZES = { desktop: { width: 1440, height: 1400 }, phone: { width: 390, height: 844 } }
const LOOK = { theme: 'dark', style: 'ombre', colorTheme: 'ombre-midnight-blaze', bookDetailsLayout: 'original' }

const browser = await chromium.launch()
const context = await browser.newContext({
  colorScheme: 'dark',
  locale: 'en-US',
  timezoneId: 'America/Chicago',
  serviceWorkers: 'block',
  reducedMotion: 'reduce',
  viewport: SIZES.desktop,
})
await context.addInitScript((look) => {
  for (const [key, value] of Object.entries(look)) localStorage.setItem(key, JSON.stringify(value))
}, LOOK)

const first = await context.newPage()
await first.goto(`${address}/login`)
await first.waitForSelector('#username')
await first.waitForTimeout(1000)
await first.screenshot({ path: `${out}/sign-in.png` })
await first.fill('#username', 'reader')
await first.fill('#password', 'MadeUp-Pass-1')
await first.keyboard.press('Enter')
await first.waitForURL((url) => !String(url).includes('/login'))
await first.waitForTimeout(1000)

const failed = []
async function shoot(page, screen) {
  await page.setViewportSize(screen.phone ? SIZES.phone : SIZES.desktop)
  if (screen.storage) {
    await page.addInitScript((look) => {
      for (const [key, value] of Object.entries(look)) localStorage.setItem(key, JSON.stringify(value))
    }, screen.storage)
  }
  await page.goto(address + screen.url.replace(/\{(.+?)\}/g, (_, title) => ids[title]))
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
  await page.addStyleTag({ content: '.driver-popover,.driver-overlay{display:none!important}' })
  await page.waitForTimeout(600)
  if (screen.click) await page.locator(screen.click).first().click({ timeout: 3000 })
  if (screen.hover) {
    // The top left one: the grid doesn't keep its covers in order.
    await page.locator(screen.hover).first().waitFor({ timeout: 3000 })
    const [[y, x]] = await page.locator(screen.hover).evaluateAll((all) => all.map((one) => one.getBoundingClientRect()).map((box) => [box.y + box.height / 2, box.x + box.width / 2]).sort((a, b) => a[0] - b[0] || a[1] - b[1]))
    await page.mouse.move(x, y)
  }
  if (screen.click || screen.hover) await page.waitForTimeout(700)
  await page.waitForFunction(() => [...document.images].every((image) => image.complete || image.getBoundingClientRect().top > innerHeight), null, { timeout: 4000 }).catch(() => {})
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${out}/${screen.name}.png` })
}

async function work(page, queue) {
  for (let screen = queue.shift(); screen; screen = queue.shift()) {
    await shoot(page, screen).catch((error) => failed.push(`${screen.name}: ${String(error.message).split('\n')[0]}`))
  }
}

// Screens with their own setting go last and alone: the pages share their settings.
const queue = screens.filter((screen) => !screen.storage)
await Promise.all([first, ...(await Promise.all([1, 2, 3].map(() => context.newPage())))].map((page) => work(page, queue)))
for (const screen of screens.filter((screen) => screen.storage)) await work(await context.newPage(), [screen])
await browser.close()
console.log(`${screens.length + 1 - failed.length} screens taken`)
for (const line of failed) console.log(`Not taken: ${line}`)
