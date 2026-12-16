// Pure merge rules for counts held on the phone versus counts on the server,
// kept apart from IndexedDB so they can be tested directly.

import type { Count } from '../types';

export interface PendingCount {
	key: string;
	slug: string;
	sweepId: string;
	facilityId: string;
	occupied: number | null;
	counter: string;
	countedAt: string;
}

export interface CellState {
	occupied: number | null;
	counter: string;
	countedAt: string;
	/** True while the value exists only on this device. */
	pending: boolean;
}

export const outboxKey = (slug: string, sweepId: string, facilityId: string) =>
	`${slug}|${sweepId}|${facilityId}`;

/**
 * Current value of every facility in one sweep: the newest of the server's
 * count and this device's unsynced count, compared by when they were counted.
 */
export function mergeSweep(
	sweepId: string,
	server: Count[],
	local: PendingCount[]
): Map<string, CellState> {
	const out = new Map<string, CellState>();
	for (const c of server) {
		if (c.sweepId !== sweepId) continue;
		out.set(c.facilityId, {
			occupied: c.occupied,
			counter: c.counter,
			countedAt: c.countedAt,
			pending: false
		});
	}
	for (const p of local) {
		if (p.sweepId !== sweepId) continue;
		const cur = out.get(p.facilityId);
		if (!cur || Date.parse(p.countedAt) >= Date.parse(cur.countedAt))
			out.set(p.facilityId, {
				occupied: p.occupied,
				counter: p.counter,
				countedAt: p.countedAt,
				pending: true
			});
	}
	return out;
}

/** A strictly increasing timestamp, so two taps in the same millisecond still order. */
export function makeClock(now: () => number = Date.now) {
	let last = 0;
	return () => {
		const t = Math.max(now(), last + 1);
		last = t;
		return new Date(t).toISOString();
	};
}

export function chunk<T>(items: T[], size: number): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
	return out;
}
