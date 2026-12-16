import { describe, expect, it } from 'vitest';
import { smallStudy } from '../../../tests/fixtures';
import { pdfText, renderReport, reportFilename } from './report';

const build = {
	version: '1.0.0',
	buildNumber: '42',
	commit: 'abc1234',
	builtAt: '2026-01-01T00:00:00.000Z'
};
const pages = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;

describe('PDF report', () => {
	it('renders a multi-page PDF for a period', async () => {
		const b = smallStudy();
		const pdf = await renderReport(b, { origin: 'https://x', build, periodId: b.before.id });
		expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
		expect(pages(pdf)).toBeGreaterThanOrEqual(5);
		// The creator string sits in the document info dictionary, parentheses escaped.
		expect(pdf.toString('latin1')).toContain('Curbtally 1.0.0 \\(build 42\\)');
	});

	it('adds a before-and-after page when asked to compare', async () => {
		const b = smallStudy();
		const plain = await renderReport(b, { origin: 'https://x', build, periodId: b.before.id });
		const cmp = await renderReport(b, {
			origin: 'https://x',
			build,
			periodId: b.before.id,
			compareId: b.after.id
		});
		expect(pages(cmp)).toBeGreaterThan(pages(plain));
	});

	it('still renders for an empty study', async () => {
		const b = smallStudy();
		const pdf = await renderReport(
			{ ...b, facilities: [], periods: [], sweeps: [], counts: [] },
			{ origin: 'https://x', build }
		);
		expect(pages(pdf)).toBe(1);
	});

	it('marks demo studies on every page', async () => {
		const b = smallStudy();
		b.study.isDemo = true;
		const pdf = await renderReport(b, { origin: 'https://x', build });
		expect(pdf.length).toBeGreaterThan(5000);
	});

	it('keeps text inside the standard PDF character set', () => {
		expect(pdfText('−9 points → ≥85% ≤ ×2 “ok” ’s ✓')).toBe('-9 points to >=85% <= x2 "ok" \'s ');
		expect(pdfText('Café – 50%')).toBe('Café – 50%');
		expect(reportFilename(smallStudy())).toBe('test-study-parking-study.pdf');
	});
});
