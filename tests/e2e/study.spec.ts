import { expect, test, type Page } from '@playwright/test';

// A 1×1 transparent PNG keeps maps working without any tile server.
const PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
	'base64'
);

async function offlineMaps(page: Page) {
	await page.route('**/test-tiles/**', (route) =>
		route.fulfill({ body: PNG, contentType: 'image/png' })
	);
	await page.route('**/tile.openstreetmap.org/**', (route) =>
		route.fulfill({ body: PNG, contentType: 'image/png' })
	);
	await page.route('**/nominatim.openstreetmap.org/**', (route) =>
		route.fulfill({
			json: [
				{ display_name: 'Ames, Iowa', boundingbox: ['42.0215', '42.0295', '-93.6215', '-93.6045'] }
			]
		})
	);
}

async function mapCentre(page: Page) {
	const box = await page.locator('.maplibregl-canvas').boundingBox();
	if (!box) throw new Error('map not rendered');
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('organizer sets up a study and a volunteer counts through a dead zone', async ({
	page,
	browser
}) => {
	test.setTimeout(120_000);
	await offlineMaps(page);

	// 1. Create the study.
	await page.goto('/new');
	await page.getByLabel('Study name').fill('E2E downtown study');
	await page.getByLabel('Town or district').fill('Ames, Iowa');
	await page.getByLabel('Time zone').selectOption('America/Chicago');
	await page.getByRole('button', { name: 'Create study' }).click();
	await expect(page.getByRole('heading', { name: 'Save these two links' })).toBeVisible();
	const volunteerLink = await page.getByLabel('Volunteer link').inputValue();
	expect(volunteerLink).toMatch(/\/s\/e2e-downtown-study-[a-z2-9]{4}\/k\/[\w-]{32}$/);
	const slug = volunteerLink.split('/s/')[1].split('/')[0];
	await page.getByLabel('I have saved the organizer link somewhere safe').check();
	await page.getByRole('link', { name: 'Continue to the inventory' }).click();

	// 2. Draw one block face along a curb.
	const addFace = page.getByRole('button', { name: 'Add block face' });
	await expect(addFace).toBeEnabled();
	await page.waitForTimeout(500);
	await addFace.click();
	const c = await mapCentre(page);
	await page.mouse.click(c.x - 160, c.y);
	await page.mouse.click(c.x + 160, c.y);
	await page.mouse.click(c.x + 160, c.y);
	await expect(page.getByRole('heading', { name: 'New block face' })).toBeVisible();
	await expect(page.getByText(/m \(\d+ ft\) of curb/)).toBeVisible();
	await page.getByLabel('Street', { exact: true }).fill('Main St');
	await page.getByLabel('Side of street').selectOption('N');
	await page.getByLabel('From cross street').fill('1st Ave');
	await page.getByLabel('To cross street').fill('2nd Ave');
	await expect(page.getByLabel('Label', { exact: true })).toHaveValue(
		'Main St, north side, 1st Ave to 2nd Ave'
	);
	await page.getByLabel('Legal spaces').fill('12');
	await page.getByRole('button', { name: 'Save and add another' }).click();
	await expect(page.getByText('Added Main St, north side, 1st Ave to 2nd Ave.')).toBeVisible();
	await page.getByRole('button', { name: 'Cancel' }).click();

	// 3. Draw a lot and close it on its first corner.
	await page.getByRole('button', { name: 'Add lot' }).click();
	await page.mouse.click(c.x - 80, c.y + 60);
	await page.mouse.click(c.x + 80, c.y + 60);
	await page.mouse.click(c.x + 80, c.y + 140);
	await page.mouse.click(c.x - 80, c.y + 140);
	await page.mouse.click(c.x - 80, c.y + 60);
	await expect(page.getByRole('heading', { name: 'New lot' })).toBeVisible();
	await page.getByLabel('Owner', { exact: true }).fill('City');
	await page.getByLabel('Legal spaces').fill('30');
	await page.getByRole('button', { name: 'Save and add another' }).click();
	await expect(page.getByText('Added City lot.')).toBeVisible();
	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect(page.locator('.fac-list li')).toHaveCount(2);

	// 4. Schedule two sweeps.
	await page.getByRole('link', { name: 'Sweeps' }).click();
	await page.getByLabel('Date', { exact: true }).fill('2026-06-06');
	await page.getByLabel('Or list times').fill('10:00, 12:00');
	await page.getByRole('button', { name: 'Add 2 sweeps' }).click();
	await expect(page.getByText(/Scheduled 2 sweeps/)).toBeVisible();
	await expect(page.locator('td', { hasText: '12:00 PM' })).toBeVisible();

	// 5. A volunteer opens the link on a phone and counts.
	const phone = await browser.newContext({
		viewport: { width: 390, height: 844 },
		serviceWorkers: 'block'
	});
	const vp = await phone.newPage();
	await offlineMaps(vp);
	await vp.goto(volunteerLink);
	await expect(vp).toHaveURL(new RegExp(`/s/${slug}/count$`));
	await vp.getByLabel('Your name').fill('Rosa');
	const sweepSelect = vp.getByLabel('Sweep', { exact: true });
	const noon = await sweepSelect.locator('option', { hasText: '12:00 PM' }).getAttribute('value');
	await sweepSelect.selectOption(noon!);
	const faceRow = vp.locator('.row-card', { hasText: 'Main St, north side' });
	for (let i = 0; i < 3; i++) await faceRow.getByRole('button', { name: /add one/ }).click();
	await expect(faceRow.locator('.value')).toContainText('3');
	await expect(vp.getByText('All counts synced')).toBeVisible({ timeout: 10_000 });

	// 6. Signal drops: the tap is kept on the phone, then syncs when it returns.
	await phone.setOffline(true);
	await faceRow.getByRole('button', { name: /add one/ }).click();
	await expect(vp.getByText('Offline · 1 saved on this phone')).toBeVisible();
	await expect(faceRow.getByText('Saved on this phone')).toBeVisible();
	await phone.setOffline(false);
	await expect(vp.getByText('All counts synced')).toBeVisible({ timeout: 15_000 });
	await phone.close();

	const counts = await (await page.request.get(`/api/s/${slug}/counts`)).json();
	expect(counts).toHaveLength(1);
	expect(counts[0]).toMatchObject({ occupied: 4, counter: 'Rosa' });

	// 7. Results, report and open data.
	await page.goto(`/s/${slug}`);
	await expect(page.locator('.tile').nth(1)).toContainText('33%');
	await expect(page.getByText('Occupancy peaked at 33%')).toBeVisible();
	const pdf = await page.request.get(`/s/${slug}/report.pdf`);
	expect(pdf.status()).toBe(200);
	expect(pdf.headers()['content-type']).toBe('application/pdf');
	const csv = await (await page.request.get(`/s/${slug}/data/counts.csv`)).text();
	expect(csv).toContain('Main St, north side, 1st Ave to 2nd Ave');
	expect(csv).not.toContain('Rosa');

	// 8. The study stays private until published.
	const stranger = await browser.newContext({ serviceWorkers: 'block' });
	const sp = await stranger.newPage();
	await sp.goto(`/s/${slug}`);
	await expect(sp.getByText('Private study')).toBeVisible();
	await page.goto(`/s/${slug}/settings`);
	await page.getByRole('checkbox', { name: /^Publish/ }).check();
	await page.getByRole('button', { name: 'Save settings' }).click();
	await expect(page.getByText('Settings saved.')).toBeVisible();
	await sp.reload();
	await expect(sp.getByRole('heading', { name: 'E2E downtown study' })).toBeVisible();
	await expect(sp.getByRole('link', { name: 'Count', exact: true })).toHaveCount(0);
	await stranger.close();
});

test('public pages render and the API refuses strangers', async ({ page, request }) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { name: /Count the curb/ })).toBeVisible();
	await page.getByRole('link', { name: 'Method' }).first().click();
	await expect(
		page.getByRole('heading', { name: /How a Curbtally parking study works/ })
	).toBeVisible();

	const health = await (await request.get('/api/health')).json();
	expect(health).toMatchObject({ status: 'ok', database: 'ok' });
	expect(health.version).toMatch(/^\d+\.\d+\.\d+/);

	const created = await request.post('/api/studies', {
		data: { name: 'Locked', place: 'Nowhere', timezone: 'UTC' }
	});
	expect(created.status()).toBe(201);
	const { study } = await created.json();
	// The creating request kept the organizer cookie; a fresh browser has none.
	const res = await page.request.post(`/api/s/${study.slug}/counts`, {
		data: {
			counts: [
				{
					sweepId: '3f2c1b44-6a43-4c8f-9e64-6a5d7c1a1b2c',
					facilityId: '9a9c3e1d-2f4b-4a43-8c7e-1d2e3f4a5b6c',
					occupied: 1,
					countedAt: '2026-06-06T15:00:00Z'
				}
			]
		}
	});
	expect(res.status()).toBe(403);
	expect((await page.request.get(`/api/s/${study.slug}`)).status()).toBe(403);
	const cross = await request.post('/api/studies', {
		data: { name: 'x', place: 'y', timezone: 'UTC' },
		headers: { origin: 'https://evil.example' }
	});
	expect(cross.status()).toBe(403);
	expect((await request.get('/s/does-not-exist')).status()).toBe(404);
	expect((await request.get(`/s/${study.slug}/k/not-a-valid-key-at-all`)).status()).toBe(403);
});
