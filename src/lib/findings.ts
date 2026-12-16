// Plain-language findings for the dashboard and the council report. Each
// sentence is built only from numbers the analysis already computed, so the
// prose can never claim more than the counts support.

import {
	GROUP_LABELS,
	LIMIT_LABELS,
	comparePeriods,
	pct,
	plural,
	points,
	pointsBetween,
	rate,
	type Analysis,
	type GroupKey,
	type LimitKey,
	type PeriodSummary
} from './analysis';
import { formatDate, formatTime } from './time';
import type { Facility, Study } from './types';

export function inventorySentence(analysis: Analysis, facilities: Facility[]): string {
	const curbs = facilities.filter((f) => f.kind === 'curb' && f.spaces > 0);
	const lots = facilities.filter((f) => f.kind === 'lot' && f.spaces > 0);
	const curbSpaces = curbs.reduce((s, f) => s + f.spaces, 0);
	const lotSpaces = lots.reduce((s, f) => s + f.spaces, 0);
	const accessible = facilities.reduce((s, f) => s + f.accessibleSpaces, 0);
	const parts: string[] = [];
	if (curbs.length)
		parts.push(
			`${curbSpaces.toLocaleString('en-US')} on-street on ${plural(curbs.length, 'block face')}`
		);
	if (lots.length)
		parts.push(`${lotSpaces.toLocaleString('en-US')} in ${plural(lots.length, 'off-street lot')}`);
	let s = `The study area has ${plural(analysis.supply, 'parking space')}`;
	if (parts.length) s += `: ${parts.join(' and ')}`;
	s += '.';
	if (accessible) s += ` ${plural(accessible, 'space is', 'spaces are')} marked accessible.`;
	return s;
}

function streetWithMostFull(
	summary: PeriodSummary,
	facilities: Facility[],
	target: number
): { street: string; count: number } | null {
	const tally = new Map<string, number>();
	for (const f of facilities) {
		const r = summary.facilityAtPeak.get(f.id);
		if (r == null || r < target - 1e-9 || !f.street) continue;
		tally.set(f.street, (tally.get(f.street) ?? 0) + 1);
	}
	let best: { street: string; count: number } | null = null;
	for (const [street, count] of tally) if (!best || count > best.count) best = { street, count };
	return best;
}

export function periodFindings(
	study: Pick<Study, 'timezone' | 'targetOccupancy'>,
	analysis: Analysis,
	summary: PeriodSummary,
	facilities: Facility[]
): string[] {
	const out: string[] = [];
	const tz = study.timezone;
	const target = analysis.target;
	const peak = summary.peak;
	if (!peak || peak.occupancy == null) {
		out.push(`No counts have been entered for ${summary.period.name} yet.`);
		return out;
	}

	const when = `${formatTime(peak.sweep.startsAt, tz)} on ${formatDate(peak.sweep.startsAt, tz)}`;
	out.push(
		`Occupancy peaked at ${pct(peak.occupancy)} at ${when}, when ${plural(
			peak.available,
			'space was',
			'spaces were'
		)} still empty.`
	);
	if (summary.peakPartial)
		out.push(
			`No sweep counted at least ${pct(analysis.minCoverage)} of the inventory, so this peak rests on partial counts (${pct(peak.coverage)} of spaces).`
		);

	const counted = peak.counted;
	if (peak.atTarget > 0) {
		const hot = streetWithMostFull(summary, facilities, target);
		let s = `At the peak, ${peak.atTarget} of ${counted} counted block faces and lots were at or above the ${pct(target)} target`;
		if (hot && hot.count >= 2) s += `, ${hot.count} of them on ${hot.street}`;
		out.push(`${s}.`);
	} else {
		out.push(
			`At the peak, none of the ${counted} counted block faces and lots reached the ${pct(target)} target.`
		);
	}

	const groups = Object.entries(peak.groups) as [
		GroupKey,
		NonNullable<(typeof peak.groups)[GroupKey]>
	][];
	const withRates = groups.filter(([, t]) => t.occupancy != null && t.supply >= 10);
	if (withRates.length >= 2) {
		const sortedGroups = [...withRates].sort(
			(a, b) => (b[1].occupancy ?? 0) - (a[1].occupancy ?? 0)
		);
		const [hiKey, hi] = sortedGroups[0];
		const [loKey, lo] = sortedGroups[sortedGroups.length - 1];
		if ((hi.occupancy ?? 0) - (lo.occupancy ?? 0) >= 0.15)
			out.push(
				`${GROUP_LABELS[hiKey]} spaces were ${pct(hi.occupancy)} full at the peak while ${GROUP_LABELS[
					loKey
				].toLowerCase()} were ${pct(lo.occupancy)} full, leaving ${plural(
					Math.max(0, lo.supply - lo.occupied),
					'space'
				)} open there.`
			);
	}

	const limits = Object.entries(peak.limits) as [
		LimitKey,
		NonNullable<(typeof peak.limits)[LimitKey]>
	][];
	const short = limits.find(([k]) => k === 'short')?.[1];
	const none = limits.find(([k]) => k === 'none')?.[1];
	if (
		short?.occupancy != null &&
		none?.occupancy != null &&
		short.supply >= 10 &&
		none.supply >= 10
	) {
		if (Math.abs(short.occupancy - none.occupancy) >= 0.1)
			out.push(
				`Spaces with a ${LIMIT_LABELS.short.replace('Limit of ', 'limit of ')} were ${pct(
					short.occupancy
				)} full at the peak, compared with ${pct(none.occupancy)} for spaces with no time limit.`
			);
	}

	const pool = summary.complete.length
		? summary.complete
		: summary.sweeps.filter((s) => s.occupancy != null);
	if (pool.length > 1) {
		if (summary.sweepsOverTarget === 0)
			out.push(
				`Across all ${pool.length} sweeps, the area as a whole never reached the ${pct(target)} target.`
			);
		else
			out.push(
				`The area as a whole was at or above the ${pct(target)} target in ${summary.sweepsOverTarget} of ${pool.length} sweeps.`
			);
	}
	if (summary.average != null && pool.length > 1)
		out.push(`Average occupancy across those sweeps was ${pct(summary.average)}.`);
	return out;
}

export function comparisonFindings(
	before: PeriodSummary,
	after: PeriodSummary,
	facilities: Facility[],
	target: number
): string[] {
	const cmp = comparePeriods(before, after, facilities);
	const out: string[] = [];
	if (cmp.peakDelta == null) {
		out.push(`${after.period.name} has no counts yet to compare with ${before.period.name}.`);
		return out;
	}
	const peakPoints = pointsBetween(before.peak?.occupancy ?? 0, after.peak?.occupancy ?? 0);
	const dir = peakPoints > 0 ? 'rose' : peakPoints < 0 ? 'fell' : 'held steady';
	out.push(
		`Peak occupancy ${dir} from ${pct(before.peak?.occupancy)} (${before.period.name}) to ${pct(
			after.peak?.occupancy
		)} (${after.period.name}), ${points(peakPoints)}.`
	);
	if (cmp.averageDelta != null)
		out.push(
			`Average occupancy moved from ${pct(before.average)} to ${pct(after.average)} (${points(pointsBetween(before.average ?? 0, after.average ?? 0))}).`
		);
	const fullBefore = cmp.facilities.filter((c) => (c.before ?? -1) >= target - 1e-9).length;
	const fullAfter = cmp.facilities.filter((c) => (c.after ?? -1) >= target - 1e-9).length;
	if (fullBefore !== fullAfter)
		out.push(
			`Block faces and lots at or above the ${pct(target)} target at the peak went from ${fullBefore} to ${fullAfter}.`
		);
	const movers = cmp.facilities
		.filter((c) => c.delta != null)
		.sort((a, b) => Math.abs(b.delta as number) - Math.abs(a.delta as number))
		.slice(0, 1);
	for (const m of movers)
		if (Math.abs(m.delta as number) >= 0.2)
			out.push(
				`The largest change was ${m.facility.label}: ${pct(m.before)} to ${pct(m.after)} at the peak.`
			);
	return out;
}

/** Share of a facility's spaces filled in a given sweep, for maps and tables. */
export function facilityRateIn(analysis: Analysis, sweepId: string | null, f: Facility) {
	if (!sweepId) return null;
	return rate(analysis.counts.get(sweepId)?.get(f.id), f.spaces);
}
