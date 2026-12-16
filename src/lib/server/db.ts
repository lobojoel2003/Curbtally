import postgres from 'postgres';

export type Sql = postgres.Sql;

let client: Sql | null = null;

/** Creates a client with the conventions the repositories rely on. */
export function createSql(url: string, max = 10): Sql {
	return postgres(url, {
		max,
		idle_timeout: 30,
		connect_timeout: 10,
		onnotice: () => {},
		transform: postgres.camel
	});
}

/** The process-wide pool, created on first use from DATABASE_URL. */
export function getSql(): Sql {
	if (!client) {
		const url = process.env.DATABASE_URL;
		if (!url) throw new Error('DATABASE_URL is not set');
		client = createSql(url, Number(process.env.DATABASE_POOL_MAX ?? 10));
	}
	return client;
}
