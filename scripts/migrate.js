#!/usr/bin/env node
// @ts-nocheck: plain Node script, run without a build step.
// Applies SQL files in db/migrations in name order, each once, inside a
// transaction. Safe to run on every deploy: an advisory lock keeps two
// instances from migrating at the same time.
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import postgres from 'postgres';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, '..', 'db', 'migrations');

export async function migrate(databaseUrl, { log = console.log } = {}) {
	const sql = postgres(databaseUrl, { max: 1, onnotice: () => {} });
	try {
		await sql`SELECT pg_advisory_lock(727274)`;
		await sql`
			CREATE TABLE IF NOT EXISTS schema_migrations (
				version text PRIMARY KEY,
				applied_at timestamptz NOT NULL DEFAULT now()
			)`;
		const applied = new Set(
			(await sql`SELECT version FROM schema_migrations`).map((r) => r.version)
		);
		const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
		let count = 0;
		for (const file of files) {
			if (applied.has(file)) continue;
			const body = await readFile(path.join(dir, file), 'utf8');
			await sql.begin(async (tx) => {
				await tx.unsafe(body);
				await tx`INSERT INTO schema_migrations (version) VALUES (${file})`;
			});
			log(`applied ${file}`);
			count++;
		}
		log(count ? `${count} migration(s) applied` : 'database is up to date');
		await sql`SELECT pg_advisory_unlock(727274)`;
	} finally {
		await sql.end();
	}
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
	const url = process.env.DATABASE_URL;
	if (!url) {
		console.error('DATABASE_URL is not set');
		process.exit(1);
	}
	migrate(url).catch((err) => {
		console.error(err);
		process.exit(1);
	});
}
