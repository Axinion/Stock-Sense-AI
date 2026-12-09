import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (!['127.0.0.1','localhost'].includes(url.hostname)) throw new Error(`Offline demo attempted remote request: ${url.hostname}`)
    return route.continue()
  })
})

test('keyless dashboard, chart, news and evidence-grounded chat', async ({ page }) => {
  const errors=[]
  page.on('pageerror',(e) => errors.push(e.message))
  await page.goto('/')
  await expect(page.getByText(/SIMULATED DEMO/)).toBeVisible()
  await page.getByRole('textbox',{ name:'Search ticker' }).fill('AAPL')
  await page.getByRole('textbox',{ name:'Search ticker' }).press('Enter')
  await page.goto('/chart')
  await expect(page.getByRole('region',{ name:'Price prediction' })).toContainText('SIMULATED')
  await expect(page.getByRole('region',{ name:'News sentiment' })).toContainText('3/3 articles scored')
  await expect(page.getByRole('img',{ name:/USD OHLCV chart/ })).toBeVisible()
  const rsiCurve = page.getByRole('img', { name:/RSI daily series/ }).locator('.recharts-line-curve')
  await expect.poll(() => rsiCurve.evaluate((el) => el.getBBox().width)).toBeGreaterThan(400)
  await page.screenshot({ path:'../../docs/assets/offline-demo.png', fullPage:true })
  await page.goto('/chat')
  await page.getByRole('textbox',{ name:'Chat message' }).fill('price summary')
  await page.getByRole('button',{ name:'Send message' }).click()
  await expect(page.getByText(/Completed-bar price is/)).toBeVisible()
  await expect(page.getByText(/Mechanical checks only; narrative remains unverified/)).toBeVisible()
  await page.getByText('Evidence and sources').click()
  await expect(page.getByText(/\[PRICE\] current_price/)).toBeVisible()
  expect(errors).toEqual([])
})

test('watchlist persistence, journal FIFO, export and delete through UI', async ({ page, request }) => {
  await page.goto('/watchlist')
  await page.getByRole('textbox',{ name:'Add ticker' }).fill('BRK-B')
  await page.getByRole('button',{ name:'Add', exact:true }).click()
  await expect(page.getByText('BRK-B',{ exact:true }).first()).toBeVisible()
  await page.reload()
  await expect(page.getByText('BRK-B',{ exact:true }).first()).toBeVisible()
  await page.goto('/journal')
  await expect(page.getByText('No trades yet', { exact:true })).toBeVisible()
  await page.getByRole('button',{ name:/Log Trade/i }).first().click()
  const dialog=page.getByRole('dialog',{ name:'Log trade' })
  await dialog.getByRole('textbox',{ name:'Ticker', exact:true }).fill('AAPL')
  await dialog.getByLabel('Trade date').fill('2026-01-02')
  await dialog.getByRole('spinbutton',{ name:'Quantity', exact:true }).fill('2')
  await dialog.getByRole('spinbutton',{ name:'Price per share', exact:true }).fill('100')
  await dialog.getByRole('spinbutton',{ name:'Fees', exact:true }).fill('1')
  await dialog.getByRole('button',{ name:'Log BUY Trade' }).click()
  await expect(dialog).not.toBeVisible()
  const rows=(await (await request.get('http://127.0.0.1:8000/api/journal/trades')).json()).trades
  expect(rows[0].quantity).toBe(2)
  expect(rows[0].fees).toBe(1)
  const csv=await request.get('http://127.0.0.1:8000/api/journal/export')
  expect(await csv.text()).toContain('AAPL')
  await page.getByTitle('Edit trade', { exact:true }).click()
  const edit = page.getByRole('dialog', { name:'Edit trade' })
  await edit.getByRole('spinbutton', { name:'Quantity', exact:true }).fill('3')
  await edit.getByRole('button', { name:'Save changes' }).click()
  await expect(edit).not.toBeVisible()
  const updated = (await (await request.get('http://127.0.0.1:8000/api/journal/trades')).json()).trades
  expect(updated[0].quantity).toBe(3)
  const id=rows[0].id
  expect(id).toBeGreaterThan(0)
  await page.reload()
  await page.getByTitle('Delete', { exact:true }).click()
  await page.getByTitle('Click again to confirm').click()
  await expect(page.getByText('No trades yet', { exact:true })).toBeVisible()
  await page.goto('/watchlist')
  await page.getByRole('button', { name:'Remove BRK-B' }).click()
  await expect(page.getByRole('button', { name:'Remove BRK-B' })).toHaveCount(0)
})

test('stream cancellation preserves unverified state and copy shortcut', async ({ page }) => {
  await page.goto('/chat')
  await page.getByRole('textbox',{ name:'Chat message' }).fill('price summary')
  await page.getByRole('button',{ name:'Send message' }).click()
  await page.getByRole('button',{ name:'Cancel response' }).click()
  await expect(page.getByText('Unverified partial response')).toBeVisible()
  await page.keyboard.press('Control+c')
  await expect(page.getByRole('button',{ name:'Clear Chat' })).toHaveCount(1)
})

test('mobile viewport remains usable', async ({ page }) => {
  await page.setViewportSize({ width:390,height:844 })
  await page.goto('/')
  await expect(page.getByRole('textbox',{ name:'Search ticker' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy()
})


test('demo switch persists, reloads mode and keeps market failures explicit', async ({ page }) => {
  // No external providers: only stub upstream market routes, exercise real mode/config API.
  await page.route('**/api/stocks/**', (route) => route.fulfill({ status:503, contentType:'application/json', body:JSON.stringify({ message:'Market data unavailable; retry later' }) }))
  await page.route('**/api/chat/status', (route) => route.fulfill({ contentType:'application/json', body:JSON.stringify({ active_service:'none' }) }))
  await page.goto('/settings')
  const toggle = page.getByRole('switch', { name:/Demo mode/ })
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await toggle.click()
  await expect(page.getByText(/MARKET DATA — delayed/)).toBeVisible()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await page.reload()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await page.goto('/chart')
  await expect(page.getByText(/SIMULATED DEMO/)).toHaveCount(0)
  await expect(page.getByText(/Market data unavailable/).first()).toBeVisible()
  await page.goto('/settings')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByText(/SIMULATED DEMO/)).toBeVisible()
})

test('Groq selection shows configured model and survives reload without offline warning', async ({ page }) => {
  // Exercise provider selection without credentials or external API requests.
  await page.addInitScript(() => localStorage.setItem('stocksense-data-mode', 'market'))
  await page.route('http://127.0.0.1:5173/api/**', (route) => {
    const path = new URL(route.request().url()).pathname
    const data = path === '/api/config' ? { demo:false, public:false, mode_switch_allowed:true }
      : path === '/api/chat/status' ? { groq:true, ollama:false, active_service:'none', groq_model:'openai/gpt-oss-20b' }
      : path === '/api/predict/models' ? [] : {}
    return route.fulfill({ contentType:'application/json', body:JSON.stringify(data) })
  })
  await page.goto('/settings')
  await page.getByText('Groq Only', { exact:true }).click()
  await expect(page.getByRole('radio', { name:'Groq Only' })).toBeChecked()
  await expect(page.getByText('Current status:', { exact:false })).toContainText('Groq configured · openai/gpt-oss-20b')
  await expect(page.getByText(/No AI service detected/)).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('radio', { name:'Groq Only' })).toBeChecked()
  await expect(page.getByText('Current status:', { exact:false })).toContainText('Groq configured · openai/gpt-oss-20b')
  await expect(page.getByText(/No AI service detected/)).toHaveCount(0)
})
