// The outbox: every tap on the count screen is written to IndexedDB first and
// uploaded later, so a volunteer can count a whole sweep with no signal.
// One record per study/sweep/facility; a newer tap overwrites the older one.

import { openDB, type IDBPDatabase } from 'idb';
import { chunk, outboxKey, type PendingCount } from './merge';

const DB_NAME = 'curbtally';
const STORE = 'outbox';

let dbPromise: Promise<IDBPDatabase> | null = null;

function db() {
	dbPromise ??= openDB(DB_NAME, 1, {
		upgrade(database) {
			const store = database.createObjectStore(STORE, { keyPath: 'key' });
			store.createIndex('slug', 'slug');
		}
	});
	return dbPromise;
}

export async function queueCount(c: Omit<PendingCount, 'key'>): Promise<PendingCount> {
	const record = { ...c, key: outboxKey(c.slug, c.sweepId, c.facilityId) };
	await (await db()).put(STORE, record);
	return record;
}

export async function pendingCounts(slug: string): Promise<PendingCount[]> {
	return (await db()).getAllFromIndex(STORE, 'slug', slug);
}

/** Removes records that were uploaded, unless a newer tap replaced them meanwhile. */
export async function settle(items: PendingCount[]): Promise<void> {
	const tx = (await db()).transaction(STORE, 'readwrite');
	for (const item of items) {
		const current = (await tx.store.get(item.key)) as PendingCount | undefined;
		if (current && current.countedAt === item.countedAt) await tx.store.delete(item.key);
	}
	await tx.done;
}

export interface FlushResult {
	sent: number;
	rejected: { sweepId: string; facilityId: string; reason: string }[];
}

type Uploader = (
	counts: Omit<PendingCount, 'key' | 'slug'>[]
) => Promise<{ accepted: number; rejected: FlushResult['rejected'] }>;

/**
 * Uploads everything pending for a study. Throws on network failure, leaving
 * the outbox untouched; rejected items (deleted face, locked sweep) are dropped
 * because no retry could ever succeed, and reported back.
 */
export async function flush(slug: string, upload: Uploader): Promise<FlushResult> {
	const items = await pendingCounts(slug);
	const result: FlushResult = { sent: 0, rejected: [] };
	for (const batch of chunk(items, 500)) {
		const res = await upload(
			batch.map(({ sweepId, facilityId, occupied, counter, countedAt }) => ({
				sweepId,
				facilityId,
				occupied,
				counter,
				countedAt
			}))
		);
		result.sent += res.accepted;
		result.rejected.push(...res.rejected);
		await settle(batch);
	}
	return result;
}
