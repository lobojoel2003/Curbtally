import { describe, expect, it } from 'vitest';
import { chunk, makeClock, mergeSweep, outboxKey, type PendingCount } from './merge';
import type { Count } from '../types';

const server: Count[] = [
	{
		sweepId: 's1',
		facilityId: 'a',
		occupied: 4,
		counter: 'Ana',
		countedAt: '2026-06-06T15:05:00.000Z'
	},
	{
		sweepId: 's1',
		facilityId: 'b',
		occupied: 7,
		counter: 'Ben',
		countedAt: '2026-06-06T15:20:00.000Z'
	},
	{
		sweepId: 's2',
		facilityId: 'a',
		occupied: 9,
		counter: 'Ana',
		countedAt: '2026-06-06T17:05:00.000Z'
	}
];
const pending = (facilityId: string, occupied: number | null, countedAt: string): PendingCount => ({
	key: outboxKey('demo', 's1', facilityId),
	slug: 'demo',
	sweepId: 's1',
	facilityId,
	occupied,
	counter: 'Me',
	countedAt
});

describe('offline merge', () => {
	it('prefers whichever count was made last', () => {
		const cells = mergeSweep('s1', server, [
			pending('a', 6, '2026-06-06T15:10:00.000Z'),
			pending('b', 1, '2026-06-06T15:00:00.000Z'),
			pending('c', null, '2026-06-06T15:30:00.000Z')
		]);
		expect(cells.get('a')).toMatchObject({ occupied: 6, pending: true });
		expect(cells.get('b')).toMatchObject({ occupied: 7, pending: false, counter: 'Ben' });
		expect(cells.get('c')).toMatchObject({ occupied: null, pending: true });
		expect(cells.size).toBe(3);
	});

	it('only looks at the requested sweep', () => {
		expect(
			mergeSweep('s2', server, [pending('a', 1, '2030-01-01T00:00:00.000Z')]).get('a')?.occupied
		).toBe(9);
	});

	it('hands out strictly increasing timestamps', () => {
		const clock = makeClock(() => 1_000);
		const a = clock();
		const b = clock();
		expect(Date.parse(b) - Date.parse(a)).toBe(1);
	});

	it('splits batches', () => {
		expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
		expect(chunk([], 2)).toEqual([]);
	});
});
