// Time helpers that always work in the study's own time zone, so a 10:00
// sweep reads 10:00 for the organizer, the volunteers and the report alike,
// wherever the server or the phone happens to be.

const LOCALE = 'en-US';
const partsCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
	let f = partsCache.get(timeZone);
	if (!f) {
		f = new Intl.DateTimeFormat(LOCALE, {
			timeZone,
			hourCycle: 'h23',
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit',
			weekday: 'short'
		});
		partsCache.set(timeZone, f);
	}
	return f;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface ZonedParts {
	year: number;
	month: number;
	day: number;
	hour: number;
	minute: number;
	second: number;
	/** 0 = Sunday */
	weekday: number;
}

export function zonedParts(when: Date | string, timeZone: string): ZonedParts {
	const date = typeof when === 'string' ? new Date(when) : when;
	const out: Record<string, string> = {};
	for (const p of partsFormatter(timeZone).formatToParts(date)) out[p.type] = p.value;
	return {
		year: Number(out.year),
		month: Number(out.month),
		day: Number(out.day),
		hour: Number(out.hour) % 24,
		minute: Number(out.minute),
		second: Number(out.second),
		weekday: WEEKDAYS.indexOf(out.weekday)
	};
}

/** Offset of the zone from UTC at the given instant, in milliseconds. */
export function zoneOffsetMs(when: Date, timeZone: string): number {
	const p = zonedParts(when, timeZone);
	const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
	return asUtc - Math.floor(when.getTime() / 1000) * 1000;
}

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;
const HM = /^(\d{1,2}):(\d{2})$/;

/**
 * Converts a wall-clock date and time in `timeZone` to the UTC instant.
 * For times skipped by a DST jump it returns the instant just after the gap;
 * for repeated times it returns the earlier one.
 */
export function zonedToUtc(ymd: string, hm: string, timeZone: string): Date {
	const d = YMD.exec(ymd);
	const t = HM.exec(hm);
	if (!d || !t) throw new Error(`Invalid local date/time: ${ymd} ${hm}`);
	const guess = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]));
	const first = zoneOffsetMs(new Date(guess), timeZone);
	let result = guess - first;
	const second = zoneOffsetMs(new Date(result), timeZone);
	if (second !== first) {
		const alt = guess - second;
		// Prefer an instant that maps back onto the requested wall time.
		result = zoneOffsetMs(new Date(alt), timeZone) === second ? alt : Math.max(result, alt);
	}
	return new Date(result);
}

const pad = (n: number) => String(n).padStart(2, '0');

export function localDateKey(when: Date | string, timeZone: string): string {
	const p = zonedParts(when, timeZone);
	return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function localTimeKey(when: Date | string, timeZone: string): string {
	const p = zonedParts(when, timeZone);
	return `${pad(p.hour)}:${pad(p.minute)}`;
}

export function minutesOfDay(when: Date | string, timeZone: string): number {
	const p = zonedParts(when, timeZone);
	return p.hour * 60 + p.minute;
}

function fmt(when: Date | string, timeZone: string, opts: Intl.DateTimeFormatOptions): string {
	const date = typeof when === 'string' ? new Date(when) : when;
	return new Intl.DateTimeFormat(LOCALE, { timeZone, ...opts }).format(date);
}

export const formatTime = (when: Date | string, tz: string) =>
	fmt(when, tz, { hour: 'numeric', minute: '2-digit' });

export const formatDate = (when: Date | string, tz: string) =>
	fmt(when, tz, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

export const formatDateShort = (when: Date | string, tz: string) =>
	fmt(when, tz, { weekday: 'short', month: 'short', day: 'numeric' });

export const formatDateTime = (when: Date | string, tz: string) =>
	`${formatDateShort(when, tz)}, ${formatTime(when, tz)}`;

/** "10:00 AM" style label for minutes since local midnight. */
export function clockLabel(minutes: number): string {
	const h = Math.floor(minutes / 60) % 24;
	const m = minutes % 60;
	const h12 = h % 12 === 0 ? 12 : h % 12;
	return `${h12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
}

export function isValidTimeZone(tz: string): boolean {
	if (!tz) return false;
	try {
		new Intl.DateTimeFormat(LOCALE, { timeZone: tz });
		return true;
	} catch {
		return false;
	}
}

export function timeZones(): string[] {
	const intl = Intl as typeof Intl & { supportedValuesOf?: (k: string) => string[] };
	const zones = intl.supportedValuesOf?.('timeZone') ?? [];
	return zones.includes('UTC') ? zones : ['UTC', ...zones];
}

/** "2 hr", "30 min", "1 hr 30 min"; null means no limit. */
export function durationLabel(minutes: number | null | undefined): string {
	if (minutes == null) return 'No limit';
	const h = Math.floor(minutes / 60);
	const m = minutes % 60;
	if (h && m) return `${h} hr ${m} min`;
	if (h) return `${h} hr`;
	return `${m} min`;
}
