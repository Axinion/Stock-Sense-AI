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

test('movers show five ranked stocks per side and company headline context', async ({ page }) => {
  page.on('pageerror', (e) => { throw e })
  await page.goto('/movers')
  await expect(page.getByRole('heading', { name:'Market movers', exact:true })).toBeVisible()
  const gainers=page.getByRole('region', { name:'Top 5 gainers' })
  const losers=page.getByRole('region', { name:'Top 5 losers' })
  await expect(gainers.getByRole('listitem')).toHaveCount(5)
  await expect(losers.getByRole('listitem')).toHaveCount(5)
  await expect(page.getByText('SIMULATED MOVERS — sample data')).toBeVisible()
  await gainers.getByRole('button', { name:'News context for AAPL' }).click()
  const context=page.getByRole('region', { name:'Company news context' })
  await expect(context).toContainText('does not establish the cause')
  await expect(context.getByRole('listitem')).toHaveCount(3)
  const regularResponse = page.waitForResponse((response) => { const url = new URL(response.url()); return url.pathname === '/api/stocks/movers' && url.searchParams.get('session') === 'regular' })
  await page.getByRole('button', { name:'Regular session', exact:true }).click()
  await expect(page.getByRole('button', { name:'Regular session', exact:true })).toHaveAttribute('aria-pressed','true')
  await expect(gainers.getByRole('listitem')).toHaveCount(5)
  expect((await (await regularResponse).json()).session).toBe('regular')
  await page.setViewportSize({ width:390, height:844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy()
  await gainers.getByRole('button', { name:'AAPL', exact:true }).click()
  await expect(page).toHaveURL('/chart')
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
})

test('responsive workspace navigation and settings access', async ({ page }, testInfo) => {
  const errors=[]
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({width:1440,height:1000})
  await page.goto('/')
  await expect(page.getByRole('heading',{name:'Market overview',exact:true})).toBeVisible()
  const desktop=page.getByRole('navigation',{name:'Main navigation'})
  await expect(desktop.getByRole('link',{name:'Market movers',exact:true})).toBeVisible()
  await page.screenshot({path:testInfo.outputPath('overview-desktop.png'),fullPage:true})
  await desktop.getByRole('link',{name:'Market movers',exact:true}).click()
  await expect(page.getByRole('region',{name:'Top 5 gainers'}).getByRole('listitem')).toHaveCount(5)
  await page.screenshot({path:testInfo.outputPath('movers-desktop.png'),fullPage:true})
  await page.setViewportSize({width:390,height:844})
  const mobile=page.getByRole('navigation',{name:'Mobile navigation'})
  await expect(mobile).toBeVisible()
  await mobile.getByRole('link',{name:'Home',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Market overview',exact:true})).toBeVisible()
  await expect(page.getByRole('textbox',{name:'Search ticker'})).toBeVisible()
  await mobile.getByRole('link',{name:'Movers',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Market movers',exact:true})).toBeVisible()
  await page.screenshot({path:testInfo.outputPath('movers-mobile.png'),fullPage:true})
  await page.getByRole('link',{name:'Settings',exact:true}).filter({visible:true}).click()
  await page.getByRole('navigation',{name:'Settings sections'}).getByRole('link',{name:'AI assistant',exact:true}).click()
  await expect(page.getByRole('radio',{name:'Groq Only'})).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy()
  for (const width of [320,768,1024]) {
    await page.setViewportSize({width,height:900})
    await page.goto('/movers')
    await expect(page.getByRole('heading',{name:'Market movers',exact:true})).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy()
  }
  expect(errors).toEqual([])
})


test('news opportunities keep synthetic evidence explicit and work on mobile', async ({ page }, testInfo) => {
  const errors=[]
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/opportunities')
  await expect(page.getByRole('heading', {name:'News opportunities', exact:true})).toBeVisible()
  await expect(page.getByText('SIMULATED OPPORTUNITIES — authored examples, not live stock news.')).toBeVisible()
  const bullish=page.getByRole('region', {name:'Bullish candidates'})
  const bearish=page.getByRole('region', {name:'Bearish candidates'})
  await expect(bullish.locator(':scope > ol > li')).toHaveCount(5)
  await expect(bearish.locator(':scope > ol > li')).toHaveCount(5)
  await expect(page.getByText('not probabilities or trade signals')).toBeVisible()
  await expect(page.getByRole('meter')).toHaveCount(10)
  await bullish.getByText('Evidence & score breakdown').first().click()
  await expect(bullish.getByText(/Synthetic fixture/).first()).toBeVisible()
  await expect(page.getByRole('button', {name:'Check price reaction'})).toHaveCount(0)
  await page.getByLabel('News window', {exact:true}).selectOption('24')
  await expect(bullish.locator(':scope > ol > li')).toHaveCount(5)
  await page.screenshot({path:testInfo.outputPath('opportunities-desktop.png'),fullPage:true})
  await page.setViewportSize({width:390,height:844})
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy()
  await page.screenshot({path:testInfo.outputPath('opportunities-mobile.png'),fullPage:true})
  expect(errors).toEqual([])
})

test('opportunity reaction checks show observed prices and preserve unavailable state', async ({ page }) => {
  await page.route('**/api/opportunities?**', async (route) => {
    const response=await route.fetch()
    const data=await response.json()
    data.simulated=false
    data.source='alphai'
    data.bullish=data.bullish.slice(0,1)
    data.bearish=[]
    await route.fulfill({json:data})
  })
  let checks=0
  await page.route('**/api/opportunities/*/reaction?**', (route) => {
    checks++
    return route.fulfill({json:checks===1 ? {status:'available',before_price:100,latest_price:103,change_pct:3,latest_as_of:'2026-12-09T15:00:00Z',note:'Observed bars, not a prediction.'} : {status:'unavailable',note:'No completed bars. Do not assume the market has not reacted.'}})
  })
  await page.goto('/opportunities')
  await page.getByRole('button', {name:'Check price reaction'}).click()
  await expect(page.getByText('Observed reaction')).toBeVisible()
  await expect(page.getByText('$100.00 → $103.00', {exact:false})).toBeVisible()
  await page.getByRole('button', {name:'Refresh price reaction'}).click()
  await expect(page.getByText('Price reaction unavailable.', {exact:true})).toBeVisible()
  await expect(page.getByText(/No completed bars/)).toBeVisible()
  await expect(page.getByText('Observed reaction')).toHaveCount(0)
})

test('missing model opens useful manager without suggesting retry', async ({page}) => {
  await page.route('**/api/predict/AAPL', (route) => route.fulfill({status:404,json:{message:'AAPL model not activated.'}}))
  await page.goto('/chart')
  const prediction=page.getByRole('region',{name:'Price prediction'})
  await expect(prediction.getByText('AAPL model not activated',{exact:true})).toBeVisible()
  await expect(prediction.getByRole('button',{name:'Retry',exact:true})).toHaveCount(0)
  await prediction.getByRole('link',{name:'Model setup & status →'}).click()
  await expect(page.getByRole('heading',{name:'Model Manager',exact:true})).toBeVisible()
  await expect(page.getByRole('region',{name:'Model setup'})).toContainText('Model not activated')
  await expect(page.getByRole('button',{name:'Enable local training'})).toBeDisabled()
  await expect(page.getByRole('region',{name:'Forward forecast tracking'})).toContainText('requires private market mode')
})

test('manager presents screening failures, explicit activation and forecast outcomes', async ({page}, testInfo) => {
  let active=null
  const ready={version:'a'.repeat(32),trained_at:'2026-12-08T10:00:00Z',compatible:true,simulated:false,status:'experimental',readiness:{eligible:true,reasons:[],calibration_error:0.05,note:'Research screening only'},source:'Test fixture',data:{},holdout:{metrics:{}},folds:[]}
  const blocked={...ready,version:'b'.repeat(32),readiness:{eligible:false,reasons:['Held-out probability loss does not beat the class-prior baseline.']}}
  await page.route('**/api/predict/management/**', (route) => {
    const path=new URL(route.request().url()).pathname
    if(path.includes('/activate/')) {active=ready.version;return route.fulfill({json:{activated:true}})}
    if(path.endsWith('/forecasts')) return route.fulfill({json:{forecasts:[],summary:{pending:0,issued_scored:0,accuracy:null,coverage:null,brier_score:null,scope:'No prospective observations yet.'}}})
    return route.fulfill({json:{ticker:'AAPL',active_version:active,management_allowed:true,training_enabled:false,note:'Training never activates models.',versions:[{...ready,active:active===ready.version},blocked]}})
  })
  await page.route('**/api/predict/train/status/AAPL', (route) => route.fulfill({json:{status:'not_started'}}))
  await page.setViewportSize({width:1440,height:1000})
  await page.goto('/models?ticker=AAPL')
  const buttons=page.getByRole('button',{name:'Activate this version'})
  await expect(buttons).toHaveCount(2)
  await expect(buttons.nth(0)).toBeEnabled()
  await expect(buttons.nth(1)).toBeDisabled()
  await expect(page.getByText('Held-out probability loss does not beat the class-prior baseline.',{exact:true})).toBeVisible()
  expect(active).toBeNull()
  await page.screenshot({path:testInfo.outputPath('model-manager-desktop.png'),fullPage:true})
  await buttons.nth(0).click()
  await expect(page.getByRole('region',{name:'Model setup'})).toContainText('Model activated')
  await expect(page.getByRole('button',{name:'Deactivate model'})).toBeVisible()
  await page.setViewportSize({width:390,height:844})
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy()
  await page.screenshot({path:testInfo.outputPath('model-manager-mobile.png'),fullPage:true})
})
