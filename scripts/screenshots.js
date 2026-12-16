#!/usr/bin/env node
// @ts-nocheck: plain Node script, run without a build step.
// Captures the README screenshots from a running instance with the demo
// study seeded. Reseeds the demo at the end so the data it changes is restored.
//
//   DATABASE_URL=... BASE_URL=http://localhost:3000 node scripts/screenshots.js [outDir] [scale]
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import postgres from 'postgres';
import { DEMO_SLUG, seedDemo } from './seed-demo.js';

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const OUT = path.resolve(process.argv[2] ?? 'docs/images');
const SCALE = Number(process.argv[3] ?? 2);

async function settle(page, ms = 1500) {
	await page.waitForLoadState('networkidle').catch(() => {});
	await page.waitForTimeout(ms);
}

async function main() {
	const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
	const { organizerKey, volunteerKey } = await seedDemo(sql, { log: () => {} });
	await mkdir(OUT, { recursive: true });
	const browser = await chromium.launch(
		process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}
	);
	const shot = (page, name, opts = {}) =>
		page.screenshot({ path: path.join(OUT, `${name}.png`), ...opts });

	try {
		// Desktop, organizer.
		const desktop = await browser.newContext({
			viewport: { width: 1440, height: 900 },
			deviceScaleFactor: SCALE,
			serviceWorkers: 'block'
		});
		const page = await desktop.newPage();
		await page.goto(`${BASE}/`);
		await settle(page, 500);
		await shot(page, 'landing');

		await page.goto(`${BASE}/s/${DEMO_SLUG}/k/${organizerKey}`);
		await page.waitForURL(`${BASE}/s/${DEMO_SLUG}`);
		await settle(page, 2500);
		await shot(page, 'dashboard');
		await shot(page, 'dashboard-full', { fullPage: true });

		await page.goto(`${BASE}/s/${DEMO_SLUG}/inventory`);
		await settle(page, 2500);
		await page
			.getByRole('button', { name: /^Main St, north side, Kellogg Ave to Douglas Ave/ })
			.click();
		await settle(page, 1500);
		await shot(page, 'inventory');

		await page.goto(`${BASE}/s/${DEMO_SLUG}/sweeps`);
		await settle(page, 800);
		await shot(page, 'sweeps');

		// Before/after view on the dashboard.
		await page.goto(`${BASE}/s/${DEMO_SLUG}`);
		await settle(page, 2000);
		const compare = page.getByLabel('Compare with');
		const value = await compare.locator('option').nth(1).getAttribute('value');
		await compare.selectOption(value);
		await page.getByRole('button', { name: 'Change', exact: true }).click();
		await settle(page, 1500);
		await shot(page, 'before-after');
		await desktop.close();

		// Phone, volunteer: open one sweep and clear part of it to show a sweep in progress.
		const [sweep] = await sql`
			SELECT w.id FROM sweeps w JOIN studies s ON s.id = w.study_id
			WHERE s.slug = ${DEMO_SLUG} ORDER BY w.starts_at DESC LIMIT 1 OFFSET 15`;
		await sql`UPDATE sweeps SET locked = false WHERE id = ${sweep.id}`;
		await sql`
			DELETE FROM counts WHERE sweep_id = ${sweep.id} AND facility_id IN (
				SELECT id FROM facilities WHERE study_id = (SELECT id FROM studies WHERE slug = ${DEMO_SLUG})
				ORDER BY position OFFSET 3)`;
		const phone = await browser.newContext({
			viewport: { width: 390, height: 844 },
			deviceScaleFactor: SCALE,
			isMobile: true,
			hasTouch: true,
			serviceWorkers: 'block'
		});
		const mobile = await phone.newPage();
		await mobile.goto(`${BASE}/s/${DEMO_SLUG}/k/${volunteerKey}`);
		await mobile.waitForURL(`${BASE}/s/${DEMO_SLUG}/count`);
		await mobile.evaluate(
			(id) => localStorage.setItem('curbtally:sweep:downtown-ames-demo', id),
			sweep.id
		);
		await mobile.evaluate(() => localStorage.setItem('curbtally:counter', 'Ana'));
		await mobile.reload();
		await settle(mobile, 1200);
		const plus = mobile.getByRole('button', { name: /add one/ });
		await plus.nth(3).click();
		await plus.nth(3).click();
		await mobile
			.getByRole('button', { name: /none parked/ })
			.first()
			.click();
		await settle(mobile, 2500);
		await mobile.evaluate(() => window.scrollTo(0, 0));
		await settle(mobile, 300);
		await shot(mobile, 'count-phone');
		await mobile.getByRole('button', { name: 'Map', exact: true }).click();
		await settle(mobile, 2000);
		const box = await mobile.locator('.map-wrap .maplibregl-canvas').boundingBox();
		if (box) {
			// Zoom in on Main Street.
			await mobile.mouse.dblclick(box.x + box.width * 0.5, box.y + box.height * 0.58);
			await settle(mobile, 1500);
		}
		await shot(mobile, 'count-phone-map');
		await phone.close();
	} finally {
		await browser.close();
		await seedDemo(sql, { log: () => {} });
		await sql.end();
	}
	console.log(`screenshots written to ${OUT}`);
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
