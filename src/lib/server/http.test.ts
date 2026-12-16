import { isHttpError } from '@sveltejs/kit';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { db, noContent, parseJson } from './http';
import { requirePageRole } from './guard';
import { NotFoundError } from './repo';
import { smallStudy } from '../../../tests/fixtures';

async function status(p: Promise<unknown>) {
	try {
		await p;
		return 0;
	} catch (e) {
		if (isHttpError(e)) return e.status;
		throw e;
	}
}

const pgError = (code: string, constraint_name?: string, message = '') =>
	Object.assign(new Error(message), { code, constraint_name });

describe('http helpers', () => {
	it('parses JSON bodies and explains schema failures', async () => {
		const schema = z.object({ n: z.number() });
		const ok = new Request('http://x', { method: 'POST', body: '{"n":1}' });
		expect(await parseJson(ok, schema)).toEqual({ n: 1 });
		expect(
			await status(parseJson(new Request('http://x', { method: 'POST', body: 'nope' }), schema))
		).toBe(400);
		try {
			await parseJson(new Request('http://x', { method: 'POST', body: '{"n":"1"}' }), schema);
		} catch (e) {
			expect(isHttpError(e) && e.body.message).toMatch(/^n: /);
		}
	});

	it('turns database errors people can cause into 4xx responses', async () => {
		expect(await db(async () => 5)).toBe(5);
		expect(await status(db(() => Promise.reject(new NotFoundError('gone'))))).toBe(404);
		expect(await status(db(() => Promise.reject(pgError('23514', 'facilities_geom_valid'))))).toBe(
			400
		);
		expect(await status(db(() => Promise.reject(pgError('23505'))))).toBe(409);
		expect(await status(db(() => Promise.reject(pgError('22P02'))))).toBe(400);
		expect(
			await status(db(() => Promise.reject(pgError('XX000', undefined, 'invalid GeoJSON'))))
		).toBe(400);
		await expect(db(() => Promise.reject(pgError('08006')))).rejects.toThrow();
		expect(noContent().status).toBe(204);
	});
});

describe('page guard', () => {
	it('sends locked visitors to the unlock page and refuses low roles', () => {
		const bundle = smallStudy();
		expect(requirePageRole({ locked: false, bundle }, 's', 'organizer')).toBe(bundle);
		expect(() => requirePageRole({ locked: true, slug: 's' }, 's', 'viewer')).toThrow(
			expect.objectContaining({ status: 303, location: '/s/s' })
		);
		expect(() =>
			requirePageRole({ locked: false, bundle: { ...bundle, role: 'viewer' } }, 's', 'volunteer')
		).toThrow(expect.objectContaining({ status: 403 }));
	});
});
