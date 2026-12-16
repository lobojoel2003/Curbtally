// Occupancy classes for maps and tables. One hue, light to dark, validated as
// an ordinal ramp (monotone lightness, every step >= 2:1 on white), so it reads
// for colour-blind viewers and in greyscale print. The legend always names the
// class, so colour never carries the meaning alone.

export interface OccupancyClass {
	min: number;
	label: string;
	color: string;
	/** Ink for text drawn on top of the colour. */
	ink: string;
}

export const OCCUPANCY_CLASSES: OccupancyClass[] = [
	{ min: 0, label: 'Under 50%', color: '#84b9f3', ink: '#0b1b2e' },
	{ min: 0.5, label: '50–69%', color: '#519ced', ink: '#0b1b2e' },
	{ min: 0.7, label: '70–84%', color: '#257de0', ink: '#ffffff' },
	{ min: 0.85, label: '85–94%', color: '#1b64be', ink: '#ffffff' },
	{ min: 0.95, label: '95% and over', color: '#0e3d7e', ink: '#ffffff' }
];

export const NOT_COUNTED = { label: 'Not counted', color: '#9aa3ad', ink: '#0b1b2e' };

export function occupancyClass(rate: number | null | undefined): OccupancyClass | null {
	if (rate == null || !Number.isFinite(rate)) return null;
	let found = OCCUPANCY_CLASSES[0];
	for (const c of OCCUPANCY_CLASSES) if (rate >= c.min - 1e-9) found = c;
	return found;
}

export function occupancyColor(rate: number | null | undefined): string {
	return occupancyClass(rate)?.color ?? NOT_COUNTED.color;
}

/** Diverging scale for before/after change in occupancy points. */
export const CHANGE_CLASSES = [
	{ max: -0.15, label: 'Down 15+ points', color: '#1b64be' },
	{ max: -0.05, label: 'Down 5–14', color: '#84b9f3' },
	{ max: 0.05, label: 'Within 5', color: '#d4d4d4' },
	{ max: 0.15, label: 'Up 5–14', color: '#f09a9a' },
	{ max: Infinity, label: 'Up 15+ points', color: '#c62f30' }
];

export function changeColor(delta: number | null | undefined): string {
	if (delta == null || !Number.isFinite(delta)) return NOT_COUNTED.color;
	for (const c of CHANGE_CLASSES) if (delta < c.max) return c.color;
	return CHANGE_CLASSES[CHANGE_CLASSES.length - 1].color;
}

/** Categorical colours for comparing periods on one chart, in fixed order. */
export const SERIES_COLORS = ['#257de0', '#f47230', '#00b894'];
