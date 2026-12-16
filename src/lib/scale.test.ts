import { describe, expect, it } from 'vitest';
import {
	NOT_COUNTED,
	OCCUPANCY_CLASSES,
	changeColor,
	occupancyClass,
	occupancyColor
} from './scale';

describe('occupancy scale', () => {
	it('bins occupancy into named classes', () => {
		expect(occupancyClass(0.1)?.label).toBe('Under 50%');
		expect(occupancyClass(0.5)?.label).toBe('50–69%');
		expect(occupancyClass(0.85)?.label).toBe('85–94%');
		expect(occupancyClass(1.2)?.label).toBe('95% and over');
		expect(occupancyClass(null)).toBeNull();
		expect(occupancyColor(undefined)).toBe(NOT_COUNTED.color);
	});

	it('gets darker as occupancy rises', () => {
		const lum = (hex: string) =>
			parseInt(hex.slice(1, 3), 16) + parseInt(hex.slice(3, 5), 16) + parseInt(hex.slice(5, 7), 16);
		const l = OCCUPANCY_CLASSES.map((c) => lum(c.color));
		expect([...l].sort((a, b) => b - a)).toEqual(l);
	});

	it('colours change in both directions', () => {
		expect(changeColor(-0.3)).toBe('#1b64be');
		expect(changeColor(0)).toBe('#d4d4d4');
		expect(changeColor(0.3)).toBe('#c62f30');
		expect(changeColor(null)).toBe(NOT_COUNTED.color);
	});
});
