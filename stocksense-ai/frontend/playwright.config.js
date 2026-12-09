import { defineConfig } from '@playwright/test'
import process from 'node:process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

export default defineConfig({
  testDir:'./e2e', timeout:30000, workers:1, reporter:[['list'],['json',{ outputFile:'test-results/results.json' }]],
  use:{ baseURL:'http://127.0.0.1:5173', headless:true, screenshot:'only-on-failure', trace:'retain-on-failure' },
  webServer:[
    { command:'../../.venv/bin/uvicorn main:app --app-dir ../backend --host 127.0.0.1 --port 8000', url:'http://127.0.0.1:8000/health/ready', reuseExistingServer:false,
      env:{ ...process.env, STOCKSENSE_DEMO:'true', STOCKSENSE_DATA_DIR:process.env.STOCKSENSE_E2E_DATA_DIR || join(tmpdir(), `stocksense-e2e-${randomUUID()}`), STOCKSENSE_LOG_LEVEL:'WARNING' } },
    { command:'npm run dev -- --host 127.0.0.1', url:'http://127.0.0.1:5173', reuseExistingServer:false },
  ],
})
