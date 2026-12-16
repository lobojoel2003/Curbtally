import { describe, expect, it } from 'vitest';
import { hashKey, keyMatches, keyMatchesHash, newKey, slugSuffix, slugify } from './keys';

describe('keys', () => {
	it('makes long URL-safe keys', () => {
		const k = newKey();
		expect(k).toMatch(/^[A-Za-z0-9_-]{32}$/);
		expect(newKey()).not.toBe(k);
	});

	it('checks keys against hashes and plain values', () => {
		const k = newKey();
		expect(hashKey(k)).toHaveLength(64);
		expect(keyMatchesHash(k, hashKey(k))).toBe(true);
		expect(keyMatchesHash(`${k}x`, hashKey(k))).toBe(false);
		expect(keyMatches(k, k)).toBe(true);
		expect(keyMatches(k, `${k}x`)).toBe(false);
	});

	it('builds readable slugs', () => {
		expect(slugify('Downtown Ames: Parking Study 2026!')).toBe('downtown-ames-parking-study-2026');
		expect(slugify('Café Müller')).toBe('cafe-muller');
		expect(slugify('***')).toBe('study');
		expect(slugify('a'.repeat(60)).length).toBeLessThanOrEqual(40);
		expect(slugSuffix(6)).toMatch(/^[a-z2-9]{6}$/);
	});
});
