// Council-ready PDF report. Everything is drawn as vectors with the built-in
// Helvetica faces, so the report needs no network access, no fonts on disk and
// prints crisply at any size.

import PDFDocument from 'pdfkit';
import {
	GROUP_LABELS,
	LIMIT_LABELS,
	analyze,
	comparePeriods,
	pct,
	rate,
	type Analysis,
	type GroupKey,
	type LimitKey,
	type PeriodSummary,
	type SweepStat
} from '../analysis';
import { comparisonFindings, inventorySentence, periodFindings } from '../findings';
import { bboxOf, fitProjection, lineMidpoint, type BBox } from '../geo';
import {
	CHANGE_CLASSES,
	NOT_COUNTED,
	OCCUPANCY_CLASSES,
	SERIES_COLORS,
	changeColor,
	occupancyColor
} from '../scale';
import { clockLabel, durationLabel, formatDate, formatTime, localDateKey } from '../time';
import type { BuildInfo, Facility, Position, StudyBundle } from '../types';
import { DATA_LICENSE_URL } from './export';

const INK = '#10212b';
const MUTED = '#5b6670';
const RULE = '#d9dee3';
const SOFT = '#f3f5f7';
const ACCENT = '#f2b705';

const PAGE_W = 612;
const PAGE_H = 792;
const M = 54;
const CONTENT_W = PAGE_W - 2 * M;
const BOTTOM = PAGE_H - M - 18;

type Doc = PDFKit.PDFDocument;

/** Keeps text inside the WinAnsi set the standard PDF fonts can show. */
export function pdfText(s: string): string {
	return s
		.replace(/\u2212/g, '-')
		.replace(/\u2192/g, 'to')
		.replace(/\u2265/g, '>=')
		.replace(/\u2264/g, '<=')
		.replace(/\u00d7/g, 'x')
		.replace(/[\u2018\u2019]/g, "'")
		.replace(/[\u201c\u201d]/g, '"')
		.replace(/[^\x20-\x7e\u00a0-\u00ff\u2013\u2014\u2022\u2026]/g, '');
}

export interface ReportOptions {
	periodId?: string | null;
	compareId?: string | null;
	origin: string;
	build: BuildInfo;
	generatedAt?: Date;
}

interface Ctx {
	doc: Doc;
	bundle: StudyBundle;
	analysis: Analysis;
	opts: ReportOptions;
}

function text(doc: Doc, s: string, x?: number, y?: number, o?: PDFKit.Mixins.TextOptions) {
	if (x === undefined) return doc.text(pdfText(s), o);
	return doc.text(pdfText(s), x, y, o);
}

function heading(doc: Doc, title: string, kicker?: string) {
	if (kicker) {
		doc.font('Helvetica-Bold').fontSize(8).fillColor(MUTED);
		text(doc, kicker.toUpperCase(), M, doc.y, { characterSpacing: 1.2 });
		doc.moveDown(0.3);
	}
	doc.font('Helvetica-Bold').fontSize(17).fillColor(INK);
	text(doc, title, M, doc.y, { width: CONTENT_W });
	doc.moveDown(0.6);
}

function subheading(doc: Doc, title: string) {
	ensure(doc, 60);
	doc.moveDown(0.4);
	doc.font('Helvetica-Bold').fontSize(11.5).fillColor(INK);
	text(doc, title, M, doc.y, { width: CONTENT_W });
	doc.moveDown(0.35);
}

function para(doc: Doc, s: string, opts: { size?: number; color?: string } = {}) {
	doc
		.font('Helvetica')
		.fontSize(opts.size ?? 10)
		.fillColor(opts.color ?? INK);
	text(doc, s, M, doc.y, { width: CONTENT_W, lineGap: 2.5 });
	doc.moveDown(0.5);
}

function bullets(doc: Doc, items: string[]) {
	doc.font('Helvetica').fontSize(10.5).fillColor(INK);
	for (const item of items) {
		ensure(doc, 30);
		const y = doc.y;
		doc
			.save()
			.circle(M + 4, y + 6, 2.2)
			.fill(ACCENT)
			.restore();
		doc.fillColor(INK);
		text(doc, item, M + 14, y, { width: CONTENT_W - 14, lineGap: 2.5 });
		doc.moveDown(0.45);
	}
}

function ensure(doc: Doc, height: number) {
	if (doc.y + height > BOTTOM) doc.addPage();
}

function rule(doc: Doc, y = doc.y) {
	doc
		.save()
		.moveTo(M, y)
		.lineTo(PAGE_W - M, y)
		.lineWidth(0.6)
		.strokeColor(RULE)
		.stroke()
		.restore();
}

// ------------------------------------------------------------------ tables

interface Column {
	label: string;
	width: number;
	align?: 'left' | 'right';
	swatch?: boolean;
}

type CellValue = string | { text: string; swatch?: string | null };

function table(doc: Doc, columns: Column[], rows: CellValue[][], opts: { fontSize?: number } = {}) {
	const size = opts.fontSize ?? 8.5;
	const pad = 4;
	const drawHeader = () => {
		const y = doc.y;
		doc
			.font('Helvetica-Bold')
			.fontSize(size - 0.5)
			.fillColor(MUTED);
		let x = M;
		for (const c of columns) {
			text(doc, c.label, x + pad, y, {
				width: c.width - 2 * pad,
				align: c.align ?? 'left',
				lineBreak: false
			});
			x += c.width;
		}
		doc.y = y + size + 6;
		rule(doc, doc.y - 2);
	};
	drawHeader();
	doc.font('Helvetica').fontSize(size).fillColor(INK);
	for (const row of rows) {
		const heights = row.map((cell, i) => {
			const t = typeof cell === 'string' ? cell : cell.text;
			const w = columns[i].width - 2 * pad - (typeof cell !== 'string' && cell.swatch ? 12 : 0);
			return doc.heightOfString(pdfText(t), { width: w });
		});
		const h = Math.max(size + 2, ...heights) + 5;
		if (doc.y + h > BOTTOM) {
			doc.addPage();
			drawHeader();
			doc.font('Helvetica').fontSize(size).fillColor(INK);
		}
		const y = doc.y;
		let x = M;
		row.forEach((cell, i) => {
			const c = columns[i];
			const t = typeof cell === 'string' ? cell : cell.text;
			let tx = x + pad;
			let tw = c.width - 2 * pad;
			if (typeof cell !== 'string' && cell.swatch) {
				doc
					.save()
					.roundedRect(tx, y + 1, 8, 8, 1.5)
					.fill(cell.swatch)
					.restore();
				tx += 12;
				tw -= 12;
			}
			doc.fillColor(INK);
			text(doc, t, tx, y + 1, { width: tw, align: c.align ?? 'left' });
			x += c.width;
		});
		doc.y = y + h;
		doc
			.save()
			.moveTo(M, doc.y - 2)
			.lineTo(M + columns.reduce((s, c) => s + c.width, 0), doc.y - 2)
			.lineWidth(0.3)
			.strokeColor(RULE)
			.stroke()
			.restore();
	}
	doc.moveDown(0.6);
}

// -------------------------------------------------------------- stat tiles

function tiles(doc: Doc, items: { value: string; label: string; note?: string }[]) {
	const gap = 10;
	const w = (CONTENT_W - gap * (items.length - 1)) / items.length;
	const h = 84;
	const y = doc.y;
	items.forEach((it, i) => {
		const x = M + i * (w + gap);
		doc.save().roundedRect(x, y, w, h, 6).fill(SOFT).restore();
		doc.font('Helvetica-Bold').fontSize(21).fillColor(INK);
		text(doc, it.value, x + 10, y + 11, { width: w - 20, lineBreak: false });
		doc.font('Helvetica').fontSize(8.5).fillColor(INK);
		text(doc, it.label, x + 10, y + 38, { width: w - 20 });
		const below = doc.y + 2;
		if (it.note) {
			doc.fontSize(7.5).fillColor(MUTED);
			text(doc, it.note, x + 10, below, { width: w - 20 });
		}
	});
	doc.y = y + h + 16;
}

// --------------------------------------------------------------------- map

interface MapStyle {
	colorFor: (f: Facility) => string;
	counted: (f: Facility) => boolean;
}

function niceScale(metresPerPt: number, targetPt = 90): number {
	const raw = metresPerPt * targetPt;
	const steps = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
	return steps.reduce((best, s) => (Math.abs(s - raw) < Math.abs(best - raw) ? s : best), steps[0]);
}

function drawMap(ctx: Ctx, x: number, y: number, w: number, h: number, style: MapStyle) {
	const { doc, bundle } = ctx;
	const bbox = bboxOf([bundle.study.area, ...bundle.facilities.map((f) => f.geom)]) as BBox | null;
	doc.save().rect(x, y, w, h).fill('#fbfcfd').restore();
	doc.save().rect(x, y, w, h).lineWidth(0.6).strokeColor(RULE).stroke().restore();
	if (!bbox) {
		doc.font('Helvetica').fontSize(9).fillColor(MUTED);
		text(doc, 'No inventory has been drawn yet.', x, y + h / 2 - 5, { width: w, align: 'center' });
		return;
	}
	const { project, metresPerUnit } = fitProjection(bbox, w, h, 26);
	const P = (p: Position) => {
		const [px, py] = project(p);
		return [x + px, y + py] as [number, number];
	};
	doc.save().rect(x, y, w, h).clip();

	if (bundle.study.area) {
		const ring = bundle.study.area.coordinates[0].map(P);
		doc
			.save()
			.polygon(...ring)
			.fillOpacity(1)
			.fill('#eef1f4')
			.restore();
		doc
			.save()
			.polygon(...ring)
			.lineWidth(0.8)
			.dash(3, { space: 2 })
			.strokeColor('#8a96a3')
			.stroke()
			.undash()
			.restore();
	}
	for (const f of bundle.facilities) {
		if (f.geom.type !== 'Polygon') continue;
		const ring = f.geom.coordinates[0].map(P);
		const counted = style.counted(f);
		doc
			.save()
			.polygon(...ring)
			.fillOpacity(counted ? 0.9 : 0.35)
			.fill(style.colorFor(f))
			.restore();
		doc
			.save()
			.polygon(...ring)
			.lineWidth(0.7)
			.strokeColor('#ffffff')
			.stroke()
			.restore();
	}
	for (const f of bundle.facilities) {
		if (f.geom.type !== 'LineString') continue;
		const pts = f.geom.coordinates.map(P);
		const counted = style.counted(f);
		doc.save();
		doc.moveTo(pts[0][0], pts[0][1]);
		for (const p of pts.slice(1)) doc.lineTo(p[0], p[1]);
		doc.lineCap('round').lineJoin('round');
		if (counted) doc.lineWidth(4.2).strokeColor(style.colorFor(f)).stroke();
		else doc.lineWidth(2).dash(2.5, { space: 2 }).strokeColor(NOT_COUNTED.color).stroke().undash();
		doc.restore();
	}

	// One label per street, placed on the face closest to the street's middle.
	const streets = new Map<string, Facility[]>();
	for (const f of bundle.facilities)
		if (f.kind === 'curb' && f.street && f.geom.type === 'LineString')
			streets.set(f.street, [...(streets.get(f.street) ?? []), f]);
	doc.font('Helvetica-Bold').fontSize(6.5).fillColor('#3d4a56');
	for (const [street, faces] of streets) {
		const mids = faces.map((f) =>
			lineMidpoint((f.geom as { coordinates: Position[] }).coordinates)
		);
		const cx = mids.reduce((s, m) => s + m.point[0], 0) / mids.length;
		const cy = mids.reduce((s, m) => s + m.point[1], 0) / mids.length;
		const best = mids.reduce((a, b) =>
			Math.hypot(a.point[0] - cx, a.point[1] - cy) <= Math.hypot(b.point[0] - cx, b.point[1] - cy)
				? a
				: b
		);
		const [px, py] = P(best.point);
		let angle = -best.angleDeg;
		if (angle > 90) angle -= 180;
		if (angle < -90) angle += 180;
		const label = pdfText(street.toUpperCase());
		const tw = doc.widthOfString(label);
		doc.save().translate(px, py).rotate(angle);
		doc
			.fillColor('#ffffff')
			.opacity(0.85)
			.rect(-tw / 2 - 2, -9.5, tw + 4, 8)
			.fill()
			.opacity(1);
		doc.fillColor('#3d4a56');
		doc.text(label, -tw / 2, -9, { lineBreak: false });
		doc.restore();
	}
	doc.restore();

	// North arrow.
	const nx = x + w - 20;
	const ny = y + 14;
	doc
		.save()
		.polygon([nx, ny], [nx - 5, ny + 13], [nx, ny + 10], [nx + 5, ny + 13])
		.fill(INK)
		.restore();
	doc.font('Helvetica-Bold').fontSize(7).fillColor(INK);
	doc.text('N', nx - 2.5, ny + 15, { lineBreak: false });

	// Scale bar.
	const metres = niceScale(metresPerUnit);
	const len = metres / metresPerUnit;
	const sx = x + 12;
	const sy = y + h - 16;
	doc
		.save()
		.rect(sx - 4, sy - 10, len + 40, 18)
		.fillOpacity(0.85)
		.fill('#ffffff')
		.restore();
	doc
		.save()
		.moveTo(sx, sy)
		.lineTo(sx + len, sy)
		.lineWidth(1.6)
		.strokeColor(INK)
		.stroke();
	doc
		.moveTo(sx, sy - 3)
		.lineTo(sx, sy + 3)
		.moveTo(sx + len, sy - 3)
		.lineTo(sx + len, sy + 3)
		.lineWidth(1)
		.stroke()
		.restore();
	doc.font('Helvetica').fontSize(7).fillColor(INK);
	doc.text(metres >= 1000 ? `${metres / 1000} km` : `${metres} m`, sx + len + 5, sy - 3.5, {
		lineBreak: false
	});
}

function legend(doc: Doc, items: { label: string; color: string; dashed?: boolean }[], y = doc.y) {
	let x = M;
	doc.font('Helvetica').fontSize(8).fillColor(INK);
	for (const it of items) {
		const label = pdfText(it.label);
		const w = doc.widthOfString(label) + 30;
		if (x + w > PAGE_W - M) {
			x = M;
			y += 14;
		}
		doc.save();
		if (it.dashed)
			doc
				.moveTo(x, y + 4)
				.lineTo(x + 16, y + 4)
				.lineWidth(2)
				.dash(2.5, { space: 2 })
				.strokeColor(it.color)
				.stroke()
				.undash();
		else
			doc
				.moveTo(x, y + 4)
				.lineTo(x + 16, y + 4)
				.lineWidth(4.2)
				.lineCap('round')
				.strokeColor(it.color)
				.stroke();
		doc.restore();
		doc.fillColor(INK);
		doc.text(label, x + 21, y, { lineBreak: false });
		x += w;
	}
	doc.y = y + 18;
}

// ------------------------------------------------------------------- chart

interface Series {
	label: string;
	color: string;
	points: { minutes: number; value: number }[];
}

function lineChart(doc: Doc, series: Series[], target: number, h = 190) {
	const x0 = M + 34;
	const w = CONTENT_W - 34 - 90;
	const y0 = doc.y + 6;
	const all = series.flatMap((s) => s.points);
	if (!all.length) return;
	let minM = Math.min(...all.map((p) => p.minutes));
	let maxM = Math.max(...all.map((p) => p.minutes));
	if (maxM - minM < 60) {
		minM -= 30;
		maxM += 30;
	}
	const span = maxM - minM;
	const maxV = Math.max(1, ...all.map((p) => p.value));
	const X = (m: number) => x0 + ((m - minM) / span) * w;
	const Y = (v: number) => y0 + h - (v / maxV) * h;

	doc.font('Helvetica').fontSize(7.5).fillColor(MUTED);
	for (let v = 0; v <= maxV + 1e-9; v += 0.25) {
		doc
			.save()
			.moveTo(x0, Y(v))
			.lineTo(x0 + w, Y(v))
			.lineWidth(0.4)
			.strokeColor(v === 0 ? '#c2c2c2' : '#e7e7e7')
			.stroke()
			.restore();
		doc.fillColor(MUTED).text(`${Math.round(v * 100)}%`, M, Y(v) - 3.5, {
			width: 28,
			align: 'right',
			lineBreak: false
		});
	}
	const step = span <= 6 * 60 ? 60 : span <= 12 * 60 ? 120 : 180;
	for (let m = Math.ceil(minM / step) * step; m <= maxM; m += step) {
		doc.fillColor(MUTED).text(pdfText(clockLabel(m).replace(':00', '')), X(m) - 20, y0 + h + 5, {
			width: 40,
			align: 'center',
			lineBreak: false
		});
	}
	// Target line.
	doc
		.save()
		.moveTo(x0, Y(target))
		.lineTo(x0 + w, Y(target))
		.lineWidth(0.9)
		.dash(3, { space: 2.5 })
		.strokeColor('#666666')
		.stroke()
		.undash()
		.restore();
	doc
		.fontSize(7.5)
		.fillColor('#444444')
		.text(`${pct(target)} target`, x0 + w + 4, Y(target) - 3.5, { lineBreak: false });

	const ends: { y: number; label: string }[] = [];
	for (const s of series) {
		if (!s.points.length) continue;
		doc.save().lineWidth(2).lineJoin('round').strokeColor(s.color);
		s.points.forEach((p, i) =>
			i ? doc.lineTo(X(p.minutes), Y(p.value)) : doc.moveTo(X(p.minutes), Y(p.value))
		);
		doc.stroke().restore();
		for (const p of s.points)
			doc
				.save()
				.circle(X(p.minutes), Y(p.value), 2.8)
				.lineWidth(1.2)
				.fillAndStroke(s.color, '#ffffff')
				.restore();
		const last = s.points[s.points.length - 1];
		ends.push({ y: Y(last.value), label: s.label });
	}
	// Direct labels at line ends, nudged apart so they never overlap.
	ends.sort((a, b) => a.y - b.y);
	for (let i = 1; i < ends.length; i++)
		if (ends[i].y - ends[i - 1].y < 10) ends[i].y = ends[i - 1].y + 10;
	doc.font('Helvetica').fontSize(7.5).fillColor(INK);
	if (series.length > 1)
		for (const e of ends)
			text(doc, e.label, x0 + w + 4, e.y - 3.5 + (Math.abs(e.y - Y(target)) < 8 ? 9 : 0), {
				width: 86,
				lineBreak: false
			});
	doc.y = y0 + h + 22;
	if (series.length > 1)
		legend(
			doc,
			series.map((s) => ({ label: s.label, color: s.color }))
		);
}

// ------------------------------------------------------------------- pages

function dateRange(ctx: Ctx, summary: PeriodSummary): string {
	const tz = ctx.bundle.study.timezone;
	const starts = summary.sweeps.map((s) => s.sweep.startsAt).sort();
	if (!starts.length) return 'No sweeps scheduled';
	const first = formatDate(starts[0], tz);
	const last = formatDate(starts[starts.length - 1], tz);
	return first === last ? first : `${first} to ${last}`;
}

function coverPage(ctx: Ctx, summary: PeriodSummary, compare: PeriodSummary | null) {
	const { doc, bundle, analysis } = ctx;
	const { study } = bundle;
	doc.save().rect(0, 0, PAGE_W, 8).fill(ACCENT).restore();
	doc.y = M;
	doc.font('Helvetica-Bold').fontSize(8.5).fillColor(MUTED);
	text(doc, 'PARKING OCCUPANCY STUDY', M, doc.y, { characterSpacing: 1.4 });
	doc.moveDown(0.5);
	doc.font('Helvetica-Bold').fontSize(26).fillColor(INK);
	text(doc, study.name, M, doc.y, { width: CONTENT_W });
	doc.moveDown(0.2);
	doc.font('Helvetica').fontSize(13).fillColor(INK);
	text(doc, study.place, M, doc.y, { width: CONTENT_W });
	doc.moveDown(0.4);
	doc.fontSize(9.5).fillColor(MUTED);
	const by = study.organization
		? `Prepared by ${study.organization} from volunteer counts.`
		: 'Prepared from volunteer counts.';
	text(doc, `${summary.period.name}: ${dateRange(ctx, summary)}. ${by}`, M, doc.y, {
		width: CONTENT_W
	});
	doc.moveDown(0.9);

	if (study.isDemo) {
		const y = doc.y;
		doc.save().roundedRect(M, y, CONTENT_W, 24, 4).fill('#fdecea').restore();
		doc.font('Helvetica-Bold').fontSize(9).fillColor('#9b1c1c');
		text(
			doc,
			'Demonstration data: these counts are simulated and do not describe real conditions.',
			M + 10,
			y + 8,
			{ width: CONTENT_W - 20 }
		);
		doc.y = y + 34;
	}

	const peak = summary.peak;
	tiles(doc, [
		{
			value: analysis.supply.toLocaleString('en-US'),
			label: 'parking spaces inventoried',
			note: `${analysis.facilities} block faces and lots`
		},
		{
			value: pct(peak?.occupancy),
			label: 'occupancy at the peak',
			note: peak
				? pdfText(
						`${formatTime(peak.sweep.startsAt, study.timezone)}, ${formatDate(peak.sweep.startsAt, study.timezone)}`
					)
				: 'no counts yet'
		},
		{
			value: peak ? peak.available.toLocaleString('en-US') : '–',
			label: 'empty spaces at the peak'
		},
		{
			value: peak ? `${peak.atTarget} of ${peak.counted}` : '–',
			label: `faces and lots at or over ${pct(analysis.target)}`
		}
	]);

	subheading(doc, 'Key findings');
	bullets(doc, [
		inventorySentence(analysis, bundle.facilities),
		...periodFindings(study, analysis, summary, bundle.facilities)
	]);
	if (compare) {
		subheading(
			doc,
			`Before and after: ${compare.period.name} compared with ${summary.period.name}`
		);
		bullets(doc, comparisonFindings(summary, compare, bundle.facilities, analysis.target));
	}
	if (study.description) {
		subheading(doc, 'About this study');
		para(doc, study.description, { size: 9.5 });
	}
}

function mapPage(ctx: Ctx, summary: PeriodSummary) {
	const { doc, bundle } = ctx;
	const tz = bundle.study.timezone;
	doc.addPage();
	const peak = summary.peak;
	heading(
		doc,
		peak
			? `Occupancy at the peak: ${formatTime(peak.sweep.startsAt, tz)}, ${formatDate(peak.sweep.startsAt, tz)}`
			: 'Study area and inventory',
		summary.period.name
	);
	para(
		doc,
		peak
			? `Each line is one block face, drawn along the curb it describes; shaded areas are off-street lots. Darker means fuller. Dashed grey marks a face or lot that was not counted in this sweep.`
			: `Each line is one block face; shaded areas are off-street lots.`,
		{ size: 9, color: MUTED }
	);
	const counts = peak ? ctx.analysis.counts.get(peak.sweep.id) : undefined;
	drawMap(ctx, M, doc.y, CONTENT_W, 430, {
		colorFor: (f) => occupancyColor(rate(counts?.get(f.id), f.spaces)),
		counted: (f) => counts?.get(f.id) != null && f.spaces > 0
	});
	doc.y += 440;
	legend(doc, [
		...OCCUPANCY_CLASSES.map((c) => ({ label: c.label, color: c.color })),
		{ label: NOT_COUNTED.label, color: NOT_COUNTED.color, dashed: true }
	]);
}

function sweepRows(ctx: Ctx, stats: SweepStat[]) {
	const tz = ctx.bundle.study.timezone;
	return stats.map((s) => [
		formatDate(s.sweep.startsAt, tz),
		formatTime(s.sweep.startsAt, tz),
		pct(s.coverage),
		s.supply.toLocaleString('en-US'),
		s.occupied.toLocaleString('en-US'),
		{ text: pct(s.occupancy), swatch: s.occupancy == null ? null : occupancyColor(s.occupancy) },
		s.occupancy == null ? '–' : s.available.toLocaleString('en-US'),
		s.occupancy == null ? '–' : `${s.atTarget} of ${s.counted}`
	]);
}

function timePage(ctx: Ctx, summary: PeriodSummary) {
	const { doc, analysis } = ctx;
	doc.addPage();
	heading(doc, 'Occupancy through the day', summary.period.name);
	const days = summary.days;
	let series: Series[];
	if (days.length && days.length <= SERIES_COLORS.length) {
		series = days.map((d, i) => ({
			label: formatDate(`${d.date}T12:00:00Z`, 'UTC').replace(/, \d{4}$/, ''),
			color: SERIES_COLORS[i],
			points: d.points.map((p) => ({ minutes: p.minutes, value: p.occupancy }))
		}));
		para(doc, 'Share of counted spaces occupied in each sweep, one line per count day.', {
			size: 9,
			color: MUTED
		});
	} else {
		series = [
			{
				label: 'Average',
				color: SERIES_COLORS[0],
				points: summary.hourly.map((h) => ({ minutes: h.minutes, value: h.occupancy }))
			}
		];
		para(
			doc,
			`Share of counted spaces occupied at each time of day, averaged over ${days.length} count days.`,
			{ size: 9, color: MUTED }
		);
	}
	if (series.some((s) => s.points.length)) lineChart(doc, series, analysis.target);
	else para(doc, 'No counts yet.');

	subheading(doc, 'Every sweep');
	table(
		doc,
		[
			{ label: 'Date', width: 110 },
			{ label: 'Start', width: 58 },
			{ label: 'Counted', width: 52, align: 'right' },
			{ label: 'Spaces', width: 52, align: 'right' },
			{ label: 'Parked', width: 52, align: 'right' },
			{ label: 'Occupancy', width: 66, align: 'right' },
			{ label: 'Empty', width: 50, align: 'right' },
			{ label: 'At target', width: 64, align: 'right' }
		],
		sweepRows(ctx, summary.sweeps)
	);
	para(
		doc,
		`"Counted" is the share of the inventory's spaces counted in that sweep. Sweeps below ${pct(analysis.minCoverage)} are shown but left out of the peak and the averages.`,
		{ size: 8, color: MUTED }
	);
}

function breakdownPage(ctx: Ctx, summary: PeriodSummary) {
	const { doc, analysis } = ctx;
	const peak = summary.peak;
	if (!peak) return;
	ensure(doc, 220);
	subheading(doc, 'At the peak, by type of parking');
	const groupRows = (Object.keys(GROUP_LABELS) as GroupKey[])
		.filter((k) => peak.groups[k] || analysis.groupSupply[k])
		.map((k) => {
			const t = peak.groups[k];
			return [
				GROUP_LABELS[k],
				(analysis.groupSupply[k]?.supply ?? 0).toLocaleString('en-US'),
				t ? t.occupied.toLocaleString('en-US') : '–',
				{
					text: pct(t?.occupancy),
					swatch: t?.occupancy == null ? null : occupancyColor(t.occupancy)
				},
				t ? Math.max(0, t.supply - t.occupied).toLocaleString('en-US') : '–'
			];
		});
	const cols: Column[] = [
		{ label: 'Type', width: 190 },
		{ label: 'Spaces', width: 80, align: 'right' },
		{ label: 'Parked', width: 80, align: 'right' },
		{ label: 'Occupancy', width: 84, align: 'right' },
		{ label: 'Open', width: 70, align: 'right' }
	];
	table(doc, cols, groupRows);
	subheading(doc, 'At the peak, by time limit');
	const limitRows = (Object.keys(LIMIT_LABELS) as LimitKey[])
		.filter((k) => peak.limits[k])
		.map((k) => {
			const t = peak.limits[k]!;
			return [
				LIMIT_LABELS[k],
				t.supply.toLocaleString('en-US'),
				t.occupied.toLocaleString('en-US'),
				{ text: pct(t.occupancy), swatch: occupancyColor(t.occupancy) },
				Math.max(0, t.supply - t.occupied).toLocaleString('en-US')
			];
		});
	table(
		doc,
		[{ ...cols[0], label: 'Regulation' }, { ...cols[1], label: 'Counted' }, ...cols.slice(2)],
		limitRows
	);
}

function comparePage(ctx: Ctx, before: PeriodSummary, after: PeriodSummary) {
	const { doc, bundle, analysis } = ctx;
	const cmp = comparePeriods(before, after, bundle.facilities);
	doc.addPage();
	heading(doc, `${after.period.name} compared with ${before.period.name}`, 'Before and after');
	if (cmp.hourly.length) {
		para(doc, 'Mean occupancy at each time of day that both periods counted.', {
			size: 9,
			color: MUTED
		});
		lineChart(
			doc,
			[
				{
					label: before.period.name,
					color: SERIES_COLORS[0],
					points: cmp.hourly.map((h) => ({ minutes: h.minutes, value: h.before }))
				},
				{
					label: after.period.name,
					color: SERIES_COLORS[1],
					points: cmp.hourly.map((h) => ({ minutes: h.minutes, value: h.after }))
				}
			],
			analysis.target,
			150
		);
	}
	subheading(doc, "Change at each period's peak");
	para(
		doc,
		'Blue faces emptied out after the change, red faces filled up, grey stayed within 5 points.',
		{ size: 9, color: MUTED }
	);
	const deltas = new Map(cmp.facilities.map((c) => [c.facility.id, c.delta]));
	const h = Math.min(330, BOTTOM - doc.y - 40);
	drawMap(ctx, M, doc.y, CONTENT_W, h, {
		colorFor: (f) => changeColor(deltas.get(f.id)),
		counted: (f) => deltas.get(f.id) != null
	});
	doc.y += h + 10;
	legend(doc, [
		...CHANGE_CLASSES.map((c) => ({ label: c.label, color: c.color })),
		{ label: 'Not counted in both', color: NOT_COUNTED.color, dashed: true }
	]);

	const movers = cmp.facilities
		.filter((c) => c.delta != null)
		.sort((a, b) => Math.abs(b.delta!) - Math.abs(a.delta!))
		.slice(0, 12);
	if (movers.length) {
		subheading(doc, 'Largest changes');
		table(
			doc,
			[
				{ label: 'Block face or lot', width: 250 },
				{ label: 'Spaces', width: 60, align: 'right' },
				{ label: before.period.name, width: 64, align: 'right' },
				{ label: after.period.name, width: 64, align: 'right' },
				{ label: 'Change', width: 66, align: 'right' }
			],
			movers.map((m) => [
				m.facility.label,
				String(m.facility.spaces),
				pct(m.before),
				pct(m.after),
				`${m.delta! > 0 ? '+' : m.delta! < 0 ? '-' : ''}${Math.abs(Math.round(m.delta! * 100))} pts`
			])
		);
	}
}

function methodPage(ctx: Ctx, summary: PeriodSummary) {
	const { doc, bundle, analysis, opts } = ctx;
	const { study } = bundle;
	const tz = study.timezone;
	doc.addPage();
	heading(doc, 'How the counts were made', 'Method');

	const curbs = bundle.facilities.filter((f) => f.kind === 'curb');
	const lots = bundle.facilities.filter((f) => f.kind === 'lot');
	const days = new Set(summary.sweeps.map((s) => localDateKey(s.sweep.startsAt, tz)));
	const times = [...new Set(summary.sweeps.map((s) => formatTime(s.sweep.startsAt, tz)))];

	subheading(doc, 'Inventory');
	para(
		doc,
		`The study area was drawn on an OpenStreetMap basemap. Volunteers walked it once to record every block face (one side of one street between two cross streets) and every off-street lot: ${curbs.length} block faces and ${lots.length} lots holding ${analysis.supply.toLocaleString('en-US')} spaces. For each they noted the number of legal spaces, accessible spaces, the posted time limit, whether parking is free, paid or by permit, and for lots who owns them and who may park there. Where curb stalls are not marked, capacity was estimated as the curb length divided by ${study.stallLengthM.toFixed(1)} m per vehicle, rounded down, after leaving out driveways, hydrants, crosswalks and other no-parking zones.`
	);
	subheading(doc, 'Occupancy counts');
	para(
		doc,
		`A sweep is one walk of the whole study area starting at a set time. ${summary.period.name} has ${summary.sweeps.length} scheduled sweeps on ${days.size} ${days.size === 1 ? 'day' : 'days'}${times.length ? ` starting at ${times.slice(0, 8).join(', ')}${times.length > 8 ? ' and others' : ''}` : ''}. ${summary.volunteers.length ? `${summary.volunteers.length} named volunteers` : 'Volunteers'} entered ${summary.countsEntered.toLocaleString('en-US')} block face and lot counts on their phones, tapping plus and minus as they walked; the app keeps working without a signal and syncs later. Each count is the number of parked vehicles in legal spaces on that face or lot at the time the volunteer passed.`
	);
	subheading(doc, 'Definitions');
	bullets(doc, [
		'Occupancy is parked vehicles divided by legal spaces, over the faces and lots counted in that sweep.',
		`Coverage is the share of the inventory's spaces counted in a sweep. Only sweeps with at least ${pct(analysis.minCoverage)} coverage count toward the peak and averages.`,
		'The peak is the sweep with the highest overall occupancy. Empty spaces are added up face by face, so an overfull block does not hide an empty one.',
		`The target of ${pct(analysis.target)} is the common planning rule of thumb for practical capacity: above it, drivers start circling to find a space.`
	]);
	subheading(doc, 'Limitations');
	bullets(doc, [
		'Counts describe the days and hours counted. Weather, events, holidays and construction can shift demand; the sweep notes record anything unusual.',
		'A sweep takes time to walk, so faces counted at the end of a sweep are a little later than its start time.',
		'Vehicles parked illegally or in no-parking zones are not part of these figures. Faces and lots with zero legal spaces are left out.'
	]);
	subheading(doc, 'Data and licence');
	para(
		doc,
		`Inventory and counts are published under the Creative Commons Attribution 4.0 licence (${DATA_LICENSE_URL}) at ${opts.origin}/s/${study.slug} as CSV and GeoJSON. Geometry traced from the basemap derives from OpenStreetMap, (c) OpenStreetMap contributors, available under the Open Database License. Volunteer names are not published. Report generated with Curbtally ${opts.build.version} (build ${opts.build.buildNumber}), free software under the GNU AGPL.`,
		{ size: 9 }
	);
}

function appendix(ctx: Ctx, summary: PeriodSummary) {
	const { doc, bundle } = ctx;
	doc.addPage();
	heading(doc, 'Every block face and lot', 'Appendix');
	const kindLabel = (f: Facility) =>
		f.kind === 'curb'
			? 'Curb'
			: f.access === 'public'
				? 'Public lot'
				: f.access === 'customer'
					? 'Customer lot'
					: 'Private lot';
	table(
		doc,
		[
			{ label: 'Block face or lot', width: 186 },
			{ label: 'Type', width: 64 },
			{ label: 'Spaces', width: 44, align: 'right' },
			{ label: 'Limit', width: 60 },
			{ label: 'At peak', width: 58, align: 'right' },
			{ label: 'Highest', width: 52, align: 'right' },
			{ label: 'Counts', width: 40, align: 'right' }
		],
		bundle.facilities.map((f) => {
			const atPeak = summary.facilityAtPeak.get(f.id) ?? null;
			const max = summary.facilityMax.get(f.id) ?? null;
			const n = summary.sweeps.filter((s) => ctx.analysis.counts.get(s.sweep.id)?.has(f.id)).length;
			return [
				f.label,
				kindLabel(f),
				String(f.spaces),
				durationLabel(f.timeLimitMinutes),
				{ text: pct(atPeak), swatch: atPeak == null ? null : occupancyColor(atPeak) },
				pct(max),
				String(n)
			];
		}),
		{ fontSize: 8 }
	);
}

function footers(ctx: Ctx) {
	const { doc, bundle, opts } = ctx;
	const range = doc.bufferedPageRange();
	for (let i = range.start; i < range.start + range.count; i++) {
		doc.switchToPage(i);
		const y = PAGE_H - M + 8;
		doc
			.save()
			.moveTo(M, y - 6)
			.lineTo(PAGE_W - M, y - 6)
			.lineWidth(0.4)
			.strokeColor(RULE)
			.stroke()
			.restore();
		doc.font('Helvetica').fontSize(7.5).fillColor(MUTED);
		const left = `${bundle.study.name} · ${bundle.study.place}${bundle.study.isDemo ? ' · SIMULATED DEMO DATA' : ''}`;
		doc.text(pdfText(left), M, y, { width: CONTENT_W * 0.7, lineBreak: false, height: 10 });
		doc.text(`Page ${i - range.start + 1} of ${range.count}`, M, y, {
			width: CONTENT_W,
			align: 'right',
			lineBreak: false,
			height: 10
		});
	}
	void opts;
}

/** Renders the report and resolves with the PDF bytes. */
export function renderReport(bundle: StudyBundle, opts: ReportOptions): Promise<Buffer> {
	const analysis = analyze(bundle);
	const summary =
		analysis.periods.find((p) => p.period.id === opts.periodId) ??
		analysis.periods.find((p) => p.peak) ??
		analysis.periods[0];
	const compare =
		opts.compareId && opts.compareId !== summary?.period.id
			? (analysis.periods.find((p) => p.period.id === opts.compareId) ?? null)
			: null;

	const doc = new PDFDocument({
		size: 'LETTER',
		margins: { top: M, bottom: M, left: M, right: M },
		bufferPages: true,
		info: {
			Title: pdfText(`${bundle.study.name}: parking occupancy study`),
			Author: pdfText(bundle.study.organization || `${bundle.study.place} volunteers`),
			Subject: pdfText(`Parking occupancy counts for ${bundle.study.place}`),
			Creator: `Curbtally ${opts.build.version} (build ${opts.build.buildNumber})`,
			Producer: 'Curbtally',
			CreationDate: opts.generatedAt ?? new Date()
		}
	});
	const chunks: Buffer[] = [];
	const done = new Promise<Buffer>((resolve, reject) => {
		doc.on('data', (c: Buffer) => chunks.push(c));
		doc.on('end', () => resolve(Buffer.concat(chunks)));
		doc.on('error', reject);
	});
	const ctx: Ctx = { doc, bundle, analysis, opts };

	if (!summary) {
		heading(doc, bundle.study.name, 'Parking occupancy study');
		para(doc, 'This study has no count periods yet.');
	} else {
		coverPage(ctx, summary, compare);
		mapPage(ctx, summary);
		timePage(ctx, summary);
		breakdownPage(ctx, summary);
		if (compare) comparePage(ctx, summary, compare);
		methodPage(ctx, summary);
		appendix(ctx, summary);
	}
	footers(ctx);
	doc.end();
	return done;
}

export function reportFilename(bundle: StudyBundle): string {
	return `${bundle.study.slug}-parking-study.pdf`;
}
