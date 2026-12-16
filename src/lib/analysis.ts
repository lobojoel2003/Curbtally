// The analysis engine: turns an inventory plus raw counts into the numbers a
// parking study reports. Pure functions, shared by the dashboard (browser) and
// the PDF report (server), so both always agree.

import type { Count, Facility, Period, Study, Sweep } from './types';
import { localDateKey, minutesOfDay } from './time';

export type GroupKey = 'curb' | 'lot-public' | 'lot-customer' | 'lot-private';
export type LimitKey = 'short' | 'long' | 'none';

export const GROUP_LABELS: Record<GroupKey, string> = {
	curb: 'On-street',
	'lot-public': 'Public lots',
	'lot-customer': 'Customer lots',
	'lot-private': 'Private lots'
};

export const LIMIT_LABELS: Record<LimitKey, string> = {
	short: 'Limit of 2 hr or less',
	long: 'Limit over 2 hr',
	none: 'No time limit'
};

export function groupOf(f: Pick<Facility, 'kind' | 'access'>): GroupKey {
	return f.kind === 'curb' ? 'curb' : (`lot-${f.access}` as GroupKey);
}

export function limitOf(f: Pick<Facility, 'timeLimitMinutes'>): LimitKey {
	if (f.timeLimitMinutes == null) return 'none';
	return f.timeLimitMinutes <= 120 ? 'short' : 'long';
}

export interface Tally {
	facilities: number;
	supply: number;
	occupied: number;
	occupancy: number | null;
}

export interface SweepStat {
	sweep: Sweep;
	/** Facilities with spaces > 0 that have a count in this sweep. */
	counted: number;
	/** Facilities with spaces > 0 in the inventory. */
	facilities: number;
	/** Spaces in the whole inventory. */
	supplyTotal: number;
	/** Spaces in the facilities that were counted. */
	supply: number;
	occupied: number;
	/** occupied / supply over counted facilities; null when nothing was counted. */
	occupancy: number | null;
	/** Share of the inventory's spaces that were counted, 0..1. */
	coverage: number;
	/** Empty spaces, summed per facility so an overfull block cannot hide an empty one. */
	available: number;
	/** Counted facilities at or above the target occupancy. */
	atTarget: number;
	groups: Partial<Record<GroupKey, Tally>>;
	limits: Partial<Record<LimitKey, Tally>>;
	counters: string[];
}

export interface TimePoint {
	minutes: number;
	occupancy: number;
	sweepId: string;
}

export interface DaySeries {
	key: string;
	periodId: string;
	date: string;
	points: TimePoint[];
}

export interface HourPoint {
	minutes: number;
	occupancy: number;
	sweeps: number;
}

export interface PeriodSummary {
	period: Period;
	sweeps: SweepStat[];
	/** Sweeps whose coverage meets the threshold; these drive peak and averages. */
	complete: SweepStat[];
	peak: SweepStat | null;
	/** True when no sweep met the coverage threshold and the peak comes from partial counts. */
	peakPartial: boolean;
	average: number | null;
	days: DaySeries[];
	hourly: HourPoint[];
	/** Facility occupancy at this period's peak sweep. */
	facilityAtPeak: Map<string, number | null>;
	/** Highest occupancy each facility reached in any sweep of the period. */
	facilityMax: Map<string, number | null>;
	/** Sweeps in which the area as a whole reached the target. */
	sweepsOverTarget: number;
	volunteers: string[];
	countsEntered: number;
}

export interface Analysis {
	target: number;
	minCoverage: number;
	supply: number;
	facilities: number;
	groupSupply: Partial<Record<GroupKey, Tally>>;
	sweeps: SweepStat[];
	periods: PeriodSummary[];
	counts: CountIndex;
}

export type CountIndex = Map<string, Map<string, number>>;

export function indexCounts(counts: Count[]): CountIndex {
	const idx: CountIndex = new Map();
	for (const c of counts) {
		if (c.occupied == null) continue;
		let bySweep = idx.get(c.sweepId);
		if (!bySweep) idx.set(c.sweepId, (bySweep = new Map()));
		bySweep.set(c.facilityId, c.occupied);
	}
	return idx;
}

export function rate(occupied: number | null | undefined, spaces: number): number | null {
	if (occupied == null || !(spaces > 0)) return null;
	return occupied / spaces;
}

function emptyTally(): Tally {
	return { facilities: 0, supply: 0, occupied: 0, occupancy: null };
}

function addTo(t: Tally, supply: number, occupied: number) {
	t.facilities += 1;
	t.supply += supply;
	t.occupied += occupied;
	t.occupancy = t.supply > 0 ? t.occupied / t.supply : null;
}

export function sweepStat(
	sweep: Sweep,
	facilities: Facility[],
	counts: CountIndex,
	counters: Map<string, Set<string>>,
	target: number
): SweepStat {
	const active = facilities.filter((f) => f.spaces > 0);
	const supplyTotal = active.reduce((s, f) => s + f.spaces, 0);
	const bySweep = counts.get(sweep.id);
	let counted = 0,
		supply = 0,
		occupied = 0,
		available = 0,
		atTarget = 0;
	const groups: Partial<Record<GroupKey, Tally>> = {};
	const limits: Partial<Record<LimitKey, Tally>> = {};
	for (const f of active) {
		const occ = bySweep?.get(f.id);
		if (occ == null) continue;
		counted++;
		supply += f.spaces;
		occupied += occ;
		available += Math.max(0, f.spaces - occ);
		if (occ / f.spaces >= target - 1e-9) atTarget++;
		addTo((groups[groupOf(f)] ??= emptyTally()), f.spaces, occ);
		addTo((limits[limitOf(f)] ??= emptyTally()), f.spaces, occ);
	}
	return {
		sweep,
		counted,
		facilities: active.length,
		supplyTotal,
		supply,
		occupied,
		occupancy: supply > 0 ? occupied / supply : null,
		coverage: supplyTotal > 0 ? supply / supplyTotal : 0,
		available,
		atTarget,
		groups,
		limits,
		counters: [...(counters.get(sweep.id) ?? [])].sort()
	};
}

export interface AnalyzeInput {
	study: Pick<Study, 'timezone' | 'targetOccupancy'>;
	facilities: Facility[];
	periods: Period[];
	sweeps: Sweep[];
	counts: Count[];
}

export function analyze(input: AnalyzeInput, minCoverage = 0.8): Analysis {
	const { study, facilities, periods, sweeps, counts } = input;
	const target = study.targetOccupancy;
	const tz = study.timezone;
	const idx = indexCounts(counts);
	const counterSets = new Map<string, Set<string>>();
	for (const c of counts) {
		if (c.occupied == null || !c.counter.trim()) continue;
		let s = counterSets.get(c.sweepId);
		if (!s) counterSets.set(c.sweepId, (s = new Set()));
		s.add(c.counter.trim());
	}

	const sorted = [...sweeps].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
	const stats = sorted.map((s) => sweepStat(s, facilities, idx, counterSets, target));
	const active = facilities.filter((f) => f.spaces > 0);
	const groupSupply: Partial<Record<GroupKey, Tally>> = {};
	for (const f of active) addTo((groupSupply[groupOf(f)] ??= emptyTally()), f.spaces, 0);
	for (const t of Object.values(groupSupply)) t.occupancy = null;

	const orderedPeriods = [...periods].sort(
		(a, b) => a.position - b.position || a.name.localeCompare(b.name)
	);
	const summaries = orderedPeriods.map((period) => {
		const ps = stats.filter((s) => s.sweep.periodId === period.id);
		const withData = ps.filter((s) => s.occupancy != null);
		const complete = withData.filter((s) => s.coverage >= minCoverage - 1e-9);
		const pool = complete.length ? complete : withData;
		const peak = pool.reduce<SweepStat | null>(
			(best, s) => (best == null || (s.occupancy ?? -1) > (best.occupancy ?? -1) ? s : best),
			null
		);
		const avgSupply = complete.reduce((a, s) => a + s.supply, 0);
		const average = avgSupply > 0 ? complete.reduce((a, s) => a + s.occupied, 0) / avgSupply : null;

		const dayMap = new Map<string, DaySeries>();
		for (const s of withData) {
			const date = localDateKey(s.sweep.startsAt, tz);
			let d = dayMap.get(date);
			if (!d)
				dayMap.set(
					date,
					(d = { key: `${period.id}:${date}`, periodId: period.id, date, points: [] })
				);
			d.points.push({
				minutes: minutesOfDay(s.sweep.startsAt, tz),
				occupancy: s.occupancy as number,
				sweepId: s.sweep.id
			});
		}
		const days = [...dayMap.values()].sort((a, b) => a.date.localeCompare(b.date));
		for (const d of days) d.points.sort((a, b) => a.minutes - b.minutes);

		const hourMap = new Map<number, { supply: number; occupied: number; sweeps: number }>();
		for (const s of pool) {
			const m = minutesOfDay(s.sweep.startsAt, tz);
			const h = hourMap.get(m) ?? { supply: 0, occupied: 0, sweeps: 0 };
			h.supply += s.supply;
			h.occupied += s.occupied;
			h.sweeps += 1;
			hourMap.set(m, h);
		}
		const hourly = [...hourMap.entries()]
			.filter(([, h]) => h.supply > 0)
			.map(([minutes, h]) => ({ minutes, occupancy: h.occupied / h.supply, sweeps: h.sweeps }))
			.sort((a, b) => a.minutes - b.minutes);

		const facilityAtPeak = new Map<string, number | null>();
		const facilityMax = new Map<string, number | null>();
		for (const f of facilities) {
			facilityAtPeak.set(f.id, peak ? rate(idx.get(peak.sweep.id)?.get(f.id), f.spaces) : null);
			let max: number | null = null;
			for (const s of ps) {
				const r = rate(idx.get(s.sweep.id)?.get(f.id), f.spaces);
				if (r != null && (max == null || r > max)) max = r;
			}
			facilityMax.set(f.id, max);
		}

		const volunteers = new Set<string>();
		for (const s of ps) for (const c of s.counters) volunteers.add(c);
		let countsEntered = 0;
		for (const s of ps) countsEntered += idx.get(s.sweep.id)?.size ?? 0;

		return {
			period,
			sweeps: ps,
			complete,
			peak,
			peakPartial: peak != null && complete.length === 0,
			average,
			days,
			hourly,
			facilityAtPeak,
			facilityMax,
			sweepsOverTarget: pool.filter((s) => (s.occupancy ?? 0) >= target - 1e-9).length,
			volunteers: [...volunteers].sort(),
			countsEntered
		} satisfies PeriodSummary;
	});

	return {
		target,
		minCoverage,
		supply: active.reduce((s, f) => s + f.spaces, 0),
		facilities: active.length,
		groupSupply,
		sweeps: stats,
		periods: summaries,
		counts: idx
	};
}

export interface FacilityChange {
	facility: Facility;
	before: number | null;
	after: number | null;
	delta: number | null;
}

export interface Comparison {
	before: PeriodSummary;
	after: PeriodSummary;
	peakDelta: number | null;
	averageDelta: number | null;
	/** Times of day both periods counted, with the mean occupancy in each. */
	hourly: { minutes: number; before: number; after: number; delta: number }[];
	facilities: FacilityChange[];
}

export function comparePeriods(
	before: PeriodSummary,
	after: PeriodSummary,
	facilities: Facility[]
): Comparison {
	const diff = (a: number | null | undefined, b: number | null | undefined) =>
		a == null || b == null ? null : b - a;
	const afterHours = new Map(after.hourly.map((h) => [h.minutes, h.occupancy]));
	const hourly = before.hourly
		.filter((h) => afterHours.has(h.minutes))
		.map((h) => {
			const a = afterHours.get(h.minutes) as number;
			return { minutes: h.minutes, before: h.occupancy, after: a, delta: a - h.occupancy };
		});
	const changes = facilities
		.filter((f) => f.spaces > 0)
		.map((f) => {
			const b = before.facilityAtPeak.get(f.id) ?? null;
			const a = after.facilityAtPeak.get(f.id) ?? null;
			return { facility: f, before: b, after: a, delta: diff(b, a) };
		});
	return {
		before,
		after,
		peakDelta: diff(before.peak?.occupancy, after.peak?.occupancy),
		averageDelta: diff(before.average, after.average),
		hourly,
		facilities: changes
	};
}

export const pct = (v: number | null | undefined, digits = 0) =>
	v == null || !Number.isFinite(v) ? '–' : `${(v * 100).toFixed(digits)}%`;

/**
 * Change in percentage points between two shares, computed from the rounded
 * percentages people read, so "63% to 70%" always reads "+7 points".
 */
export const pointsBetween = (before: number, after: number) =>
	(Math.round(after * 100) - Math.round(before * 100)) / 100;

export const points = (delta: number) => {
	const p = Math.round(delta * 100);
	return `${p > 0 ? '+' : p < 0 ? '−' : '±'}${Math.abs(p)} point${Math.abs(p) === 1 ? '' : 's'}`;
};

export const plural = (n: number, one: string, many = `${one}s`) =>
	`${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
