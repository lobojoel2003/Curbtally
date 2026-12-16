import { describe, expect, it } from 'vitest';
import { cookieName, keyFrom, resolveRole, roleAtLeast, roleForKey } from './access';
import { hashKey } from './keys';
import type { StudyRecord } from './repo';
import { study } from '../../../tests/fixtures';

const record = (published = false): StudyRecord => ({
	...study({ published }),
	organizerKeyHash: hashKey('organizer-key-0123456789'),
	volunteerKey: 'volunteer-key-0123456789'
});

describe('access', () => {
	it('maps keys to roles', () => {
		expect(roleForKey(record(), 'organizer-key-0123456789')).toBe('organizer');
		expect(roleForKey(record(), 'volunteer-key-0123456789')).toBe('volunteer');
		expect(roleForKey(record(), 'nope')).toBeNull();
		expect(roleForKey(record(), null)).toBeNull();
	});

	it('lets anyone read a published study', () => {
		expect(resolveRole(record(false), null)).toBeNull();
		expect(resolveRole(record(true), null)).toBe('viewer');
		expect(resolveRole(record(true), 'volunteer-key-0123456789')).toBe('volunteer');
	});

	it('ranks roles', () => {
		expect(roleAtLeast('organizer', 'volunteer')).toBe(true);
		expect(roleAtLeast('volunteer', 'organizer')).toBe(false);
		expect(roleAtLeast('viewer', 'viewer')).toBe(true);
		expect(roleAtLeast(null, 'viewer')).toBe(false);
	});

	it('reads keys from a Bearer header before the cookie', () => {
		const cookies = {
			get: (name: string) => (name === cookieName('s') ? 'from-cookie' : undefined)
		};
		const withHeader = {
			request: new Request('http://x', { headers: { authorization: 'Bearer from-header' } }),
			cookies
		};
		const withoutHeader = { request: new Request('http://x'), cookies };
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		expect(keyFrom(withHeader as any, 's')).toBe('from-header');
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		expect(keyFrom(withoutHeader as any, 's')).toBe('from-cookie');
	});
});
