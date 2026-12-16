import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { flush, pendingCounts, queueCount, settle } from './outbox';

const base = { slug: 'demo', sweepId: 's1', counter: 'Ana' };

describe('IndexedDB outbox', () => {
	it('keeps one record per face, newest tap wins', async () => {
		await queueCount({
			...base,
			facilityId: 'a',
			occupied: 1,
			countedAt: '2026-06-06T15:00:00.001Z'
		});
		await queueCount({
			...base,
			facilityId: 'a',
			occupied: 2,
			countedAt: '2026-06-06T15:00:00.002Z'
		});
		await queueCount({
			...base,
			slug: 'other',
			facilityId: 'a',
			occupied: 9,
			countedAt: '2026-06-06T15:00:00.003Z'
		});
		const mine = await pendingCounts('demo');
		expect(mine).toHaveLength(1);
		expect(mine[0].occupied).toBe(2);
	});

	it('does not drop a newer tap that arrived during an upload', async () => {
		const [sent] = await pendingCounts('demo');
		await queueCount({
			...base,
			facilityId: 'a',
			occupied: 3,
			countedAt: '2026-06-06T15:00:00.009Z'
		});
		await settle([sent]);
		expect((await pendingCounts('demo'))[0].occupied).toBe(3);
	});

	it('keeps everything queued when the network fails', async () => {
		await expect(
			flush('demo', async () => Promise.reject(new TypeError('offline')))
		).rejects.toThrow('offline');
		expect(await pendingCounts('demo')).toHaveLength(1);
	});

	it('uploads, clears and reports refusals', async () => {
		await queueCount({
			...base,
			facilityId: 'b',
			occupied: 0,
			countedAt: '2026-06-06T15:01:00.000Z'
		});
		const uploads: unknown[][] = [];
		const res = await flush('demo', async (counts) => {
			uploads.push(counts);
			return { accepted: 1, rejected: [{ sweepId: 's1', facilityId: 'b', reason: 'locked' }] };
		});
		expect(uploads[0]).toHaveLength(2);
		expect(uploads[0][0]).not.toHaveProperty('slug');
		expect(res).toEqual({
			sent: 1,
			rejected: [{ sweepId: 's1', facilityId: 'b', reason: 'locked' }]
		});
		expect(await pendingCounts('demo')).toEqual([]);
		expect(await pendingCounts('other')).toHaveLength(1);
	});
});
