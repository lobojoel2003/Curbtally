import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 4173);
const BASE = `http://localhost:${PORT}`;

export default defineConfig({
	testDir: 'tests/e2e',
	fullyParallel: false,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	workers: 1,
	reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
	timeout: 60_000,
	use: {
		baseURL: BASE,
		serviceWorkers: 'block',
		trace: 'off',
		...(process.env.CHROMIUM_PATH
			? { launchOptions: { executablePath: process.env.CHROMIUM_PATH } }
			: {})
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 900 } }
		}
	],
	webServer: {
		command: 'node build',
		url: `${BASE}/api/health`,
		reuseExistingServer: !process.env.CI,
		timeout: 60_000,
		env: {
			PORT: String(PORT),
			ORIGIN: BASE,
			DATABASE_URL: process.env.DATABASE_URL ?? '',
			PUBLIC_TILE_URL: `${BASE}/test-tiles/{z}/{x}/{y}.png`
		}
	}
});
