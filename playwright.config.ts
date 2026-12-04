import { defineConfig, devices } from '@playwright/test'
const base = process.env.VITE_BASE_PATH || '/'
const origin = 'http://127.0.0.1:4173'
const localChromium = process.env.EL_CHROMIUM
const chromiumLaunch = localChromium ? {
  launchOptions: { executablePath: localChromium, args: ['--no-sandbox','--disable-dev-shm-usage'] },
} : {}
export default defineConfig({
  testDir: './tests/desktop',
  timeout: 25_000,
  workers: 2,
  use: { baseURL: origin+base },
  webServer: { command: 'npx vite preview --host 127.0.0.1 --port 4173 --strictPort', url: origin+base, reuseExistingServer: !process.env.CI },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], ...chromiumLaunch } },
    { name: 'mobile-chromium', use: { ...devices['iPhone 15'], browserName: 'chromium', ...chromiumLaunch } },
    { name: 'mobile-webkit', use: { ...devices['iPhone 15'] } },
  ],
})
