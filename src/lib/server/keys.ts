import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** 192 bits of randomness, URL-safe, 32 characters. */
export function newKey(): string {
	return randomBytes(24).toString('base64url');
}

export function hashKey(key: string): string {
	return createHash('sha256').update(key, 'utf8').digest('hex');
}

function safeEqual(a: Buffer, b: Buffer): boolean {
	return a.length === b.length && timingSafeEqual(a, b);
}

export function keyMatchesHash(key: string, hash: string): boolean {
	return safeEqual(Buffer.from(hashKey(key), 'hex'), Buffer.from(hash, 'hex'));
}

export function keyMatches(key: string, expected: string): boolean {
	// Compare digests so differing lengths do not leak through timing.
	return safeEqual(
		createHash('sha256').update(key).digest(),
		createHash('sha256').update(expected).digest()
	);
}

const SLUG_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export function slugify(text: string, maxLength = 40): string {
	const base = text
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, maxLength)
		.replace(/-+$/g, '');
	return base || 'study';
}

export function slugSuffix(length = 4): string {
	const bytes = randomBytes(length);
	let out = '';
	for (const b of bytes) out += SLUG_ALPHABET[b % SLUG_ALPHABET.length];
	return out;
}
